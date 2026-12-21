"""Reference samples. A task runs for four seconds followed by a one-second hold."""

from dataclasses import dataclass

import numpy as np
from scipy.spatial.transform import Rotation

JOINT_TASKS = ("step", "movej", "wave", "bias")
CART_TASKS = ("line", "circle", "eight", "pose", "singular")


@dataclass(frozen=True)
class Reference:
    target: np.ndarray
    velocity: np.ndarray
    orientation: np.ndarray | None = None
    preview: np.ndarray | None = None


def quintic(t):
    x = np.clip(t / 4, 0, 1)
    return x**3 * (10 - 15 * x + 6 * x * x), 7.5 * x**2 * (1 - x) ** 2


def initial(robot, task):
    if task != "singular":
        return robot.home.copy()
    return np.array([0.0, 0, 0, -0.46, 0, 2.9, 0]) if robot.n == 7 else np.zeros(6)


def trajectory(robot, task, dt):
    time = np.arange(round(5 / dt) + 1) * dt
    s, ds = quintic(time)
    phase = 2 * np.pi * s
    c, h = np.cos(phase), np.sin(phase)
    if task in JOINT_TASKS:
        delta = np.array([0.62, -0.38, 0.42, -0.32, 0.44, 0.32, -0.34])[: robot.n]
        if task == "step":
            s, ds = (time >= 0.4).astype(float), np.zeros_like(ds)
        if task in ("wave", "bias"):
            s, ds = h, 2 * np.pi * c * ds
        q = robot.home + np.outer(s, delta)
        dq = np.outer(ds, delta)
        return [Reference(x, v, preview=q[i + 1 : i + 21]) for i, (x, v) in enumerate(zip(q, dq))]
    p, R, _ = robot.fk(initial(robot, task))
    zero = np.zeros_like(s)
    if task in ("line", "pose", "singular"):
        delta = [-0.12, 0.18, -0.065] if task != "singular" else [0.13, 0.09, -0.12]
        x, v = np.outer(s, delta), np.outer(ds, delta)
    elif task == "circle":
        x = np.column_stack((zero, 0.115 * h, 0.115 * (c - 1)))
        v = np.column_stack((zero, 0.115 * c, -0.115 * h)) * (2 * np.pi * ds[:, None])
    elif task == "eight":
        x = np.column_stack((0.045 * (c - 1), 0.15 * h, 0.075 * np.sin(2 * phase)))
        v = np.column_stack((-0.045 * h, 0.15 * c, 0.15 * np.cos(2 * phase))) * (
            2 * np.pi * ds[:, None]
        )
    else:
        raise ValueError(f"Unknown task {task}")
    if task == "pose":
        axis = [0.15, -0.22, 0.4]
        rotations = Rotation.from_rotvec(np.outer(s, axis)).as_matrix() @ R
        v = np.column_stack((v, np.outer(ds, axis)))
        return [Reference(p + a, b, r) for a, b, r in zip(x, v, rotations)]
    return [Reference(p + a, b) for a, b in zip(x, v)]
