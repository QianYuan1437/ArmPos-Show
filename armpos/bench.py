"""Run reproducible experiments: python -m armpos.bench --out results."""

import argparse
import csv
import json
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation

from . import CART, JOINT, ROBOTS, Config, Controller, Robot, servo, trajectory
from .tasks import CART_TASKS, JOINT_TASKS, initial


def simulate(robot, task, method, cfg=Config()):
    if method not in (JOINT if task in JOINT_TASKS else CART):
        raise ValueError("Method and task must use the same space")
    q = initial(robot, task)
    ctrl = Controller(robot, method, cfg, q)
    refs = trajectory(robot, task, cfg.dt)
    trace = []
    for k, ref in enumerate(refs):
        t = k * cfg.dt
        p, R, _ = robot.fk(q)
        e = ref.target - (q if method in JOINT else p)
        angle = 0
        if ref.orientation is not None:
            angle = np.linalg.norm(Rotation.from_matrix(ref.orientation @ R.T).as_rotvec())
        trace.append((t, *q, *ctrl.cmd, *p, np.linalg.norm(e), angle, ctrl.limited))
        if k < len(refs) - 1:
            cmd = ctrl.step(q, ref)
            bias = 0.04 * np.cos(np.arange(robot.n)) if task == "bias" and 1.5 <= t < 3.5 else 0
            q = servo(robot, cfg, q, cmd, bias)
    return np.array(trace)


def metrics(robot, task, method, trace):
    n = robot.n
    errors = trace[:, -3] * 1000
    dt = trace[1, 0]
    cmd = trace[:, 1 + n : 1 + 2 * n]
    v = np.diff(cmd, axis=0) / dt
    a = np.diff(v, axis=0, prepend=np.zeros((1, n))) / dt
    return dict(
        robot=robot.name,
        task=task,
        method=method,
        unit="mrad" if method in JOINT else "mm",
        rms=float(np.sqrt(np.mean(errors**2))),
        peak=float(errors.max()),
        final=float(errors[-1]),
        rotation_deg=float(np.rad2deg(np.sqrt(np.mean(trace[:, -2] ** 2)))),
        vmax=float(np.max(np.abs(v))),
        amax=float(np.max(np.abs(a))),
        limited_pct=float(100 * np.mean(trace[1:, -1])),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("results"))
    parser.add_argument("--robot", choices=ROBOTS)
    parser.add_argument("--task", choices=JOINT_TASKS + CART_TASKS)
    parser.add_argument("--traces", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    rows = []
    for name in [args.robot] if args.robot else ROBOTS:
        robot = Robot(name)
        for task in [args.task] if args.task else JOINT_TASKS + CART_TASKS:
            for method in JOINT if task in JOINT_TASKS else CART:
                trace = simulate(robot, task, method)
                rows.append(metrics(robot, task, method, trace))
                if args.traces:
                    joints = [f"{prefix}{j + 1}" for prefix in ("q", "cmd") for j in range(robot.n)]
                    header = ",".join(
                        ["t", *joints, "x", "y", "z", "error", "angle_rad", "limited"]
                    )
                    np.savetxt(
                        args.out / f"{name}-{task}-{method}.csv",
                        trace,
                        delimiter=",",
                        header=header,
                        comments="",
                    )
    with (args.out / "benchmark.csv").open("w", newline="", encoding="utf8") as file:
        writer = csv.DictWriter(file, fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)
    (args.out / "benchmark.json").write_text(
        json.dumps(rows, indent=2, allow_nan=False) + "\n", encoding="utf8"
    )
    print(f"{len(rows)} runs written to {args.out}")


if __name__ == "__main__":
    main()
