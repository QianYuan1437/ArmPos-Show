"""Stateful controllers. Public output is an absolute joint position setpoint (rad)."""

from functools import lru_cache

import numpy as np
from scipy.optimize import lsq_linear
from scipy.spatial.transform import Rotation

from .motion import Config, bounds

JOINT = ("p", "pid", "ff", "lead", "sliding", "mpc")
CART = ("transpose", "pinv", "dls", "adaptive", "weighted", "null", "qp")


@lru_cache(maxsize=32)
def preview_gains(cfg, horizon=20):
    """Condense the linear servo prediction into a first-move feedback law."""
    i = np.arange(1, horizon + 1)
    decay = 1 - cfg.alpha
    powers = decay**i
    G = cfg.dt * (1 - decay ** np.maximum(0, i[:, None] - (i - 1)))
    D = np.eye(horizon) - np.eye(horizon, k=-1)
    smooth = 0.002
    H = G.T @ G + (0.002 / cfg.gain) * np.eye(horizon) + smooth * D.T @ D
    row = np.linalg.solve(H, np.eye(horizon)[0])
    return row @ G.T, smooth * row[0], powers


def cartesian(robot, method, q, ref, gain, lo, hi):
    p, R, J = robot.fk(q)
    error = ref.target - p
    if ref.orientation is None:
        J = J[:3]
    else:
        angular = Rotation.from_matrix(ref.orientation @ R.T).as_rotvec()
        error = np.r_[error, angular]
        # A radian of rotation has the same cost as 0.2 m of translation.
        J[3:] *= 0.2
    twist = gain * error + ref.velocity
    if ref.orientation is not None:
        twist[3:] *= 0.2
    if method == "transpose":
        return J.T @ twist / max(0.01, np.sum(J**2))
    if method == "pinv":
        return np.linalg.pinv(J, rcond=1e-6) @ twist

    damping = 0.025
    if method == "adaptive":
        sigma = np.linalg.svd(J, compute_uv=False)[-1]
        damping = 0.004 + 0.09 * max(0, 1 - (sigma / 0.09) ** 2)
    if method == "qp":
        A = np.vstack((J, 0.035 * np.eye(robot.n)))
        b = np.r_[twist, 0.035 * 0.35 * (robot.mid - q)]
        free = hi - lo > 1e-10
        v = lo.copy()
        if free.any():
            rhs = b - A[:, ~free] @ lo[~free]
            v[free] = lsq_linear(A[:, free], rhs, bounds=(lo[free], hi[free]), method="bvls").x
        return v
    if method == "weighted":
        ratio = 2 * (q - robot.mid) / (robot.hi - robot.lo)
        JT = J.T / (1 + 12 * ratio[:, None] ** 4)
    else:
        JT = J.T
    inv = JT @ np.linalg.inv(J @ JT + damping**2 * np.eye(len(J)))
    v = inv @ twist
    if method == "null":
        v += (np.eye(robot.n) - np.linalg.pinv(J, rcond=1e-6) @ J) @ (0.6 * (robot.mid - q))
    return v


class Controller:
    def __init__(self, robot, method, cfg=Config(), q0=None):
        if method not in JOINT + CART:
            raise ValueError(f"Unknown method {method}")
        self.robot, self.method, self.cfg = robot, method, cfg
        self.cmd = np.array(robot.home if q0 is None else q0, dtype=float)
        if not self.valid(self.cmd):
            raise ValueError("Invalid initial position")
        self.v = np.zeros(robot.n)
        self.integral = self.v.copy()
        self.derivative = self.v.copy()
        self.prev_error = None
        self.limited = False

    def valid(self, q):
        return q.shape == (self.robot.n,) and np.all((q >= self.robot.lo) & (q <= self.robot.hi))

    def joint(self, q, ref):
        cfg = self.cfg
        e = ref.target - q
        p = cfg.gain * e
        if self.method == "p":
            return p
        if self.method == "pid":
            if self.prev_error is not None:
                self.derivative += (e - self.prev_error - cfg.dt * self.derivative) / (
                    0.035 + cfg.dt
                )
            self.prev_error = e
            return p + 6 * self.integral + 0.16 * self.derivative
        if self.method == "ff":
            return ref.velocity + p
        if self.method == "lead":
            # First-order inverse for the next desired sample under constant velocity.
            return (
                ref.target + ref.velocity * cfg.dt * (1 / cfg.alpha - 1) - self.cmd
            ) * cfg.gain + ref.velocity
        if self.method == "sliding":
            return ref.velocity + 0.5 * p + 0.20 * np.clip(e / 0.025, -1, 1)
        weights, feedback, powers = preview_gains(cfg)
        future = ref.preview
        if future is None or not len(future):
            future = ref.target[None, :]
        future = future[: len(weights)]
        future = np.pad(future, ((0, len(weights) - len(future)), (0, 0)), mode="edge")
        baseline = self.cmd + powers[:, None] * (q - self.cmd)
        return weights @ (future - baseline) + feedback * self.v

    def step(self, measured, ref):
        q = np.asarray(measured, dtype=float)
        if not self.valid(q):
            raise ValueError("Invalid measured position")
        cfg = self.cfg
        joint = self.method in JOINT
        dim = self.robot.n if joint else 3
        if ref.target.shape != (dim,) or ref.velocity.shape != (
            dim + 3 * (ref.orientation is not None),
        ):
            raise ValueError("Reference dimensions do not match controller")
        if joint and ref.orientation is not None:
            raise ValueError("Joint references cannot specify a TCP orientation")
        if not np.isfinite(ref.target).all() or not np.isfinite(ref.velocity).all():
            raise ValueError("Non-finite target or velocity")
        if ref.orientation is not None:
            R = ref.orientation
            if (
                R.shape != (3, 3)
                or not np.allclose(R.T @ R, np.eye(3), atol=1e-6)
                or np.linalg.det(R) < 0
            ):
                raise ValueError("Expected a rotation matrix in SO(3)")
        if self.method == "mpc" and ref.preview is not None:
            preview = ref.preview
            if preview.ndim != 2 or preview.shape[1] != dim or not np.isfinite(preview).all():
                raise ValueError("Preview must have shape (samples, joints) and be finite")
        lo, hi = bounds(self.robot, cfg, self.cmd, self.v)
        raw = (
            self.joint(q, ref)
            if joint
            else cartesian(self.robot, self.method, q, ref, cfg.gain, lo, hi)
        )
        if not np.isfinite(raw).all():
            raise ValueError("Non-finite control signal")
        self.v = np.clip(raw, lo, hi)
        at_bound = (self.v <= lo + 1e-9) | (self.v >= hi - 1e-9)
        self.limited = bool(at_bound.any())
        if self.method == "pid":
            e = ref.target - q
            integrate = (raw - self.v) * e <= 0
            self.integral = np.clip(self.integral + cfg.dt * e * integrate, -0.12, 0.12)
        self.cmd = np.clip(self.cmd + cfg.dt * self.v, self.robot.lo, self.robot.hi)
        return self.cmd.copy()
