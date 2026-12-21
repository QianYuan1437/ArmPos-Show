import json
from pathlib import Path

import numpy as np
import pytest

from armpos import CART, JOINT, ROBOTS, Config, Controller, Reference, Robot, servo
from armpos.bench import metrics, simulate
from armpos.motion import bounds
from armpos.tasks import CART_TASKS, JOINT_TASKS, initial, trajectory


@pytest.fixture(params=ROBOTS)
def robot(request):
    return Robot(request.param)


def test_fk_against_rc_show(robot):
    sample = json.loads(Path(__file__).with_name(robot.name + ".json").read_text("utf8"))
    p, R, J = robot.fk(sample["q"])
    for result, key in zip((p, R, J), ("p", "R", "J")):
        np.testing.assert_allclose(result, sample[key], atol=1e-10)


def test_differential(robot):
    q = robot.home
    p, _, J = robot.fk(q)
    numeric = np.column_stack([(robot.fk(q + d)[0] - p) * 1e7 for d in np.eye(robot.n) * 1e-7])
    np.testing.assert_allclose(J[:3], numeric, atol=1e-7)


@pytest.mark.parametrize("method", JOINT + CART)
def test_loop_limits(robot, method):
    task = "step" if method in JOINT else "singular"
    cfg = Config(dt=0.02)
    trace = simulate(robot, task, method, cfg)
    n = robot.n
    cmd = trace[:, 1 + n : 1 + 2 * n]
    assert np.isfinite(trace).all()
    assert np.all((cmd >= robot.lo) & (cmd <= robot.hi))
    assert np.all(np.abs(np.diff(cmd, axis=0)) <= cfg.dt * cfg.speed * robot.vmax + 1e-9)
    assert metrics(robot, task, method, trace)["amax"] <= cfg.accel + 1e-8


def test_stop_at_both_bounds(robot):
    cfg = Config(accel=4)
    cmd = robot.home.copy()
    v = np.zeros(robot.n)
    for direction in (1, -1):
        for _ in range(600):
            lo, hi = bounds(robot, cfg, cmd, v)
            assert np.all(lo <= hi + 1e-9)
            prev = v
            v = hi if direction == 1 else lo
            cmd = cmd + cfg.dt * v
            assert np.all(np.abs(v - prev) <= cfg.dt * cfg.accel + 1e-8)
            assert np.all((cmd >= robot.lo - 1e-9) & (cmd <= robot.hi + 1e-9))
        np.testing.assert_allclose(cmd, robot.hi if direction == 1 else robot.lo)
        np.testing.assert_allclose(v, 0, atol=1e-9)


@pytest.mark.parametrize("task", JOINT_TASKS + CART_TASKS)
def test_reference(robot, task):
    refs = trajectory(robot, task, 0.01)
    start = initial(robot, task)
    np.testing.assert_allclose(refs[0].target, start if task in JOINT_TASKS else robot.fk(start)[0])
    np.testing.assert_allclose(refs[-1].velocity, 0, atol=1e-12)
    if task != "step":
        fd = (refs[201].target - refs[199].target) / 0.02
        np.testing.assert_allclose(fd, refs[200].velocity[: len(fd)], atol=0.001)


def test_mpc_preview_and_tracking(robot):
    trace = simulate(robot, "step", "mpc")
    assert np.linalg.norm(trace[39, 1 : robot.n + 1] - robot.home) > 0.01
    assert trace[-1, -3] < 1e-4
    assert simulate(robot, "movej", "ff")[:, -3].max() < 0.005


def test_pose_tracking(robot):
    trace = simulate(robot, "pose", "dls")
    assert trace[-1, -3] < 1e-4
    assert trace[-1, -2] < 1e-3


def test_reject_bad_state(robot):
    ctrl = Controller(robot, "p")
    bad = Reference(robot.home, np.full(robot.n, np.nan))
    with pytest.raises(ValueError):
        ctrl.step(robot.home, bad)
    with pytest.raises(ValueError):
        ctrl.step(robot.hi + 1, bad)
    with pytest.raises(ValueError):
        Config(dt=0)
    np.testing.assert_allclose(servo(robot, Config(), robot.home, robot.home), robot.home)


def test_invalid_reference(robot):
    q = robot.home
    with pytest.raises(ValueError):
        robot.fk([0])
    with pytest.raises(ValueError):
        Controller(robot, "mpc").step(q, Reference(q, q, preview=np.ones((20, 1))))
    with pytest.raises(ValueError):
        Controller(robot, "dls").step(q, Reference(np.zeros(3), np.zeros(6), -np.eye(3)))
