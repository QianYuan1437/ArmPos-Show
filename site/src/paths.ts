import type { Kinematics, Vec3 } from './kinematics'

export interface Ref {
  target: number[]
  v: number[]
  R?: number[]
}
export interface Waypoint {
  value: number[]
  seconds: number
}
export type Path = Waypoint[]
export const dt = 0.01
export const holdSteps = Math.round(1 / dt)

// Only the reference is held. The controller and servo still advance every tick.
export function holdUntil(refs: Ref[], last: number): Ref[] {
  if (last < refs.length) return refs.slice(0, last + 1)
  const end = refs.at(-1)!
  const hold = { ...end, v: end.v.map(() => 0) }
  return refs.concat(Array<Ref>(last + 1 - refs.length).fill(hold))
}

export const maxPoints = 12
export const capSeconds = 24

export function samplePath(k: Kinematics, joint: boolean, path: Path): Ref[] {
  if (!Array.isArray(path) || path.length < 1 || path.length > maxPoints)
    throw Error('需要 1 至 12 个目标点')
  let from = joint ? k.home : k.fk(k.home).p
  const refs: Ref[] = [{ target: from.slice(), v: from.map(() => 0) }]
  for (const [i, point] of path.entries()) {
    const { value, seconds } = point
    if (
      !Array.isArray(value) ||
      value.length !== from.length ||
      value.some(
        (x, j) =>
          !Number.isFinite(x) ||
          (joint ? x < k.lower[j] || x > k.upper[j] : Math.abs(x) > 1.5),
      )
    )
      throw Error('第 ' + (i + 1) + ' 点坐标超出范围')
    const n = Math.round(seconds / dt)
    if (
      !Number.isFinite(seconds) ||
      seconds < 0.2 ||
      seconds > 10 ||
      Math.abs(n * dt - seconds) > 1e-8
    )
      throw Error('每段需为 0.20 至 10.00 秒，精度 0.01 秒')
    if (refs.length - 1 + n > capSeconds / dt)
      throw Error('运动总时长不能超过 24 秒')
    const delta = value.map((x, j) => x - from[j])
    for (let t = 1; t <= n; t++) {
      const x = t / n,
        s = x ** 3 * (10 + x * (-15 + 6 * x)),
        ds = (30 * x * x * (1 - x) ** 2) / seconds
      refs.push({
        target: from.map((a, j) => a + delta[j] * s),
        v: delta.map((d) => d * ds),
      })
    }
    from = value
  }
  return holdUntil(refs, refs.length - 1 + holdSteps)
}

export function examplePath(k: Kinematics, joint: boolean): Path {
  const start = joint ? k.home : k.fk(k.home).p
  const offsets = joint
    ? [
        [0.4, -0.25, 0.35, -0.3, 0.1, 0.2, -0.1],
        [-0.22, 0.18, -0.18, 0.23, 0.34, -0.12, 0.25],
      ]
    : [
        [-0.07, 0.13, 0.045],
        [-0.14, -0.08, -0.06],
      ]
  return offsets.map((d) => ({
    value: start.map((v, i) => v + d[i]),
    seconds: 2,
  }))
}

// Critically damped point follower, with norm bounds on reference speed
// and acceleration. Forward integration uses the same 10 ms clock as the arm.
export function follow(prev: Ref, goal: Vec3): Ref {
  const limit = (x: number[], max: number) =>
    x.map((v) => v * Math.min(1, max / (Math.hypot(...x) || 1)))
  const a = limit(
    goal.map((x, j) => 144 * (x - prev.target[j]) - 24 * prev.v[j]),
    2.4,
  )
  const v = limit(
    a.map((x, j) => prev.v[j] + dt * x),
    0.45,
  )
  return { target: prev.target.map((x, j) => x + dt * v[j]), v }
}
