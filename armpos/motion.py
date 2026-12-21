"""Common command governor and a first-order position servo for simulation."""

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Config:
    dt: float = 0.01
    lag: float = 0.035
    gain: float = 8.0
    speed: float = 0.65
    accel: float = 12.0

    def __post_init__(self):
        values = [self.dt, self.lag, self.gain, self.speed, self.accel]
        if not np.isfinite(values).all() or min(values) <= 0 or self.speed > 1:
            raise ValueError("Use positive finite settings and speed <= 1")

    @property
    def alpha(self):
        return -np.expm1(-self.dt / self.lag)


def braking_speed(distance, dt, accel):
    # For m ticks of braking, distance >= dt * (m*v - a*dt*m*(m-1)/2).
    m = np.maximum(1, np.ceil(np.sqrt(0.25 + 2 * distance / (accel * dt**2)) - 0.5))
    return distance / (m * dt) + accel * dt * (m - 1) / 2


def bounds(robot, cfg, cmd, v):
    dv = cfg.accel * cfg.dt
    speed = robot.vmax * cfg.speed
    stop_lo = braking_speed(np.maximum(0, cmd - robot.lo), cfg.dt, cfg.accel)
    stop_hi = braking_speed(np.maximum(0, robot.hi - cmd), cfg.dt, cfg.accel)
    lo = np.maximum.reduce([-speed, v - dv, -stop_lo])
    hi = np.minimum.reduce([speed, v + dv, stop_hi])
    return lo, hi


def servo(robot, cfg, q, cmd, bias=0.0):
    step = cfg.alpha * (cmd + bias - q)
    limit = cfg.dt * robot.vmax
    return np.clip(q + np.clip(step, -limit, limit), robot.lo, robot.hi)
