"""Serial chains, metres and radians. All Jacobian rows use world axes."""

import json
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation

ROBOTS = ("panda", "sr3")


def rotation(wxyz):
    return Rotation.from_quat(np.roll(wxyz, -1, axis=-1)).as_matrix()


class Robot:
    def __init__(self, name="panda"):
        if name not in ROBOTS:
            raise ValueError(f"Expected one of {ROBOTS}")
        data = json.loads((Path(__file__).parent / "models" / f"{name}.json").read_text("utf8"))
        self.name, self.n = name, data["ndof"]
        self.home, self.lo, self.hi, self.vmax = (
            np.array(data[k], float) for k in ("home", "lower", "upper", "vel_limit")
        )
        self.mid = (self.lo + self.hi) / 2
        self.base = np.array(data["base_pos"])
        self.base_R = rotation(data["base_quat"])
        self.offset = np.array(data["body_pos"])
        self.fixed = rotation(data["body_quat"])
        self.axes = np.array(data["joint_axis"], float)
        self.axes /= np.linalg.norm(self.axes, axis=1, keepdims=True)
        self.tool = np.array(data["tcp_pos"])
        self.tool_R = rotation(data["tcp_quat"])

    def fk(self, q):
        """Return TCP position, orientation matrix and 6 by n geometric Jacobian."""
        q = np.asarray(q, dtype=float)
        if q.shape != (self.n,) or not np.isfinite(q).all():
            raise ValueError(f"Expected {self.n} finite joint angles")
        p, R = self.base, self.base_R
        origins, axes = [], []
        joints = Rotation.from_rotvec(self.axes * q[:, None]).as_matrix()
        for i in range(self.n):
            p = p + R @ self.offset[i]
            R = R @ self.fixed[i]
            origins.append(p)
            axes.append(R @ self.axes[i])
            R = R @ joints[i]
        p = p + R @ self.tool
        J = np.column_stack((np.cross(axes, p - origins), axes)).T
        return p, R @ self.tool_R, J
