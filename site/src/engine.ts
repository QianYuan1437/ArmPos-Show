import { parameters, type Params, type Tuning } from './tuning'
import { dt, holdSteps, holdUntil, type Ref } from './paths'
import { Matrix, solve, pseudoInverse, SVD } from 'ml-matrix'
import { Kinematics, so3Exp, matMul3, poseError, type Vec3 } from './kinematics'
import panda from '../../armpos/models/panda.json'
import sr3 from '../../armpos/models/sr3.json'

export const arms = { panda, sr3 }
export type Arm = keyof typeof arms
export const joints = ['p', 'pid', 'ff', 'lead', 'sliding', 'mpc']
export const cart = [
  'transpose',
  'pinv',
  'dls',
  'adaptive',
  'weighted',
  'null',
  'qp',
]
export const tasks = {
  step: '关节阶跃',
  movej: '五次多项式 MoveJ',
  wave: '多轴正弦',
  bias: '伺服偏置扰动',
  line: '直线 MoveL',
  circle: '圆周 MoveC',
  eight: '空间八字',
  pose: '位置与姿态',
  singular: '近奇异起步',
}
export const labTasks = {
  ...tasks,
  drag: '三维目标跟踪',
  path: '自定义空间轨迹',
  jointPath: '自定义关节轨迹',
}
export type Task = keyof typeof labTasks
export const isJoint = (t: Task) =>
  ['step', 'movej', 'wave', 'bias', 'jointPath'].includes(t)
export type Config = {
  gain: number
  speed: number
  lag: number
  accel: number
  duration?: number
}
export const defaults: Config = {
  gain: 8,
  speed: 0.65,
  lag: 0.035,
  accel: 12,
  duration: undefined,
}
export const maxDuration = 120
const motionSeconds = 4
const stepSeconds = 0.4

// Store durations as integer control intervals so the initial frame is counted once.
export function timing(task: Task, custom?: Ref[], seconds?: number) {
  const path = task === 'path' || task === 'jointPath'
  const recorded = task === 'drag'
  if ((path || recorded) && !custom?.length) throw Error('请设置目标轨迹')
  const natural = custom
    ? custom.length - 1
    : Math.round((motionSeconds + 1) / dt)
  const minimum = path
    ? natural - holdSteps
    : recorded
      ? natural
      : Math.round((task === 'step' ? stepSeconds : motionSeconds) / dt)
  const requested = seconds === undefined ? natural : Math.round(seconds / dt)
  if (
    seconds !== undefined &&
    (!Number.isFinite(seconds) ||
      seconds <= 0 ||
      seconds > maxDuration ||
      Math.abs(requested * dt - seconds) > 1e-8)
  )
    throw Error('无效的仿真时长')
  // Editing waypoints or recording a longer motion must never discard the tail.
  return { minimum, natural, last: Math.max(minimum, requested) }
}

const seq = (n: number) => Array.from({ length: n }, (_, i) => i)
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const col = Matrix.columnVector
function reference(k: Kinematics, q: number[], task: Task, last: number) {
  const { p, R } = k.fk(q)
  const delta = [0.62, -0.38, 0.42, -0.32, 0.44, 0.32, -0.34]
  return seq(last + 1).map((i): Ref => {
    const t = i * dt,
      x = Math.min(1, t / motionSeconds),
      s = x ** 3 * (10 - 15 * x + 6 * x * x),
      ds = (30 / motionSeconds) * x * x * (1 - x) ** 2
    const phase = 2 * Math.PI * s,
      c = Math.cos(phase),
      h = Math.sin(phase),
      rate = 2 * Math.PI * ds
    if (isJoint(task)) {
      const f =
        task === 'step' ? Number(t >= stepSeconds) : task === 'movej' ? s : h
      const df = task === 'step' ? 0 : task === 'movej' ? ds : rate * c
      return {
        target: q.map((a, j) => a + delta[j] * f),
        v: q.map((_, j) => delta[j] * df),
      }
    }
    const d = task === 'singular' ? [0.13, 0.09, -0.12] : [-0.12, 0.18, -0.065]
    let offset = d.map((a) => a * s),
      v = d.map((a) => a * ds)
    if (task === 'circle') {
      offset = [0, 0.115 * h, 0.115 * (c - 1)]
      v = [0, 0.115 * c * rate, -0.115 * h * rate]
    }
    if (task === 'eight') {
      offset = [0.045 * (c - 1), 0.15 * h, 0.075 * Math.sin(2 * phase)]
      v = [
        -0.045 * h * rate,
        0.15 * c * rate,
        0.15 * Math.cos(2 * phase) * rate,
      ]
    }
    const target = p.map((a, j) => a + offset[j])
    if (task === 'pose') {
      const axis = [0.15, -0.22, 0.4]
      return {
        target,
        v: v.concat(axis.map((a) => a * ds)),
        R: matMul3(so3Exp(axis.map((a) => a * s) as Vec3), R),
      }
    }
    return { target, v }
  })
}

// Active-set solution of a strictly convex box QP. Each free solve either
// reaches the stationary point or lands on the nearest blocking bound.
export function boxQP(H: Matrix, b: number[], lo: number[], hi: number[]) {
  const ids = seq(b.length)
  const x = b.map((_, i) => clamp(0, lo[i], hi[i]))
  const active = ids.map((i) => (hi[i] - lo[i] < 1e-10 ? 2 : 0)) as number[]
  for (let iter = 0; iter < 100; iter++) {
    const free = ids.filter((i) => !active[i])
    const grad = H.mmul(col(x))
      .to1DArray()
      .map((a, i) => a - b[i])
    if (free.length) {
      const step = solve(
        H.selection(free, free),
        col(free.map((i) => -grad[i])),
      ).to1DArray()
      let fraction = 1,
        block = -1,
        side = 0
      free.forEach((i, j) => {
        const v = step[j]
        if (Math.abs(v) < 1e-13) return
        const f = ((v > 0 ? hi[i] : lo[i]) - x[i]) / v
        if (f < fraction) {
          fraction = Math.max(0, f)
          block = i
          side = Math.sign(v)
        }
      })
      free.forEach(
        (i, j) => (x[i] = clamp(x[i] + step[j] * fraction, lo[i], hi[i])),
      )
      if (block >= 0) {
        active[block] = side
        continue
      }
    }
    const next = H.mmul(col(x)).to1DArray()
    let worst = 1e-11,
      release = -1
    ids.forEach((i) => {
      const violation = active[i] * (next[i] - b[i])
      if (active[i] !== 2 && violation > worst) {
        worst = violation
        release = i
      }
    })
    if (release < 0) return x
    active[release] = 0
  }
  throw new Error('QP 未收敛')
}

function cartVelocity(
  k: Kinematics,
  q: number[],
  r: Ref,
  m: string,
  params: Params,
  lo: number[],
  hi: number[],
) {
  const { gain } = params
  const { ee, J: raw } = k.jacobian(q)
  const e = poseError(ee.p, ee.R, r.target as Vec3, r.R ?? ee.R)
  const scale = (i: number) => (i < 3 ? 1 : params.pose)
  const twist = col(r.v.map((a, i) => (a + gain * e[i]) * scale(i)))
  const J = new Matrix(
    r.v.map((_, i) =>
      Array.from(raw.slice(i * k.n, (i + 1) * k.n), (x) => x * scale(i)),
    ),
  )
  const JT = J.transpose()
  const mid = q.map((x, i) => (k.lower[i] + k.upper[i]) / 2 - x)
  if (m === 'transpose')
    return JT.mmul(twist)
      .mul(params.step)
      .div(Math.max(params.floor, J.norm() ** 2))
      .to1DArray()
  if (m === 'pinv')
    return pseudoInverse(J, 10 ** -params.cutoff / k.n)
      .mmul(twist)
      .to1DArray()
  if (m === 'qp') {
    const a = params.damping ** 2
    return boxQP(
      JT.mmul(J).add(Matrix.eye(k.n).mul(a)),
      JT.mmul(twist)
        .add(col(mid).mul(a * params.center))
        .to1DArray(),
      lo,
      hi,
    )
  }
  let damp = params.damping
  if (m === 'adaptive') {
    const sigma = Math.min(...new SVD(J, { autoTranspose: true }).diagonal)
    damp =
      params.base +
      params.extra * Math.max(0, 1 - (sigma / params.threshold) ** 2)
  }
  if (m === 'weighted')
    mid.forEach((x, i) =>
      JT.mulRow(
        i,
        1 /
          (1 +
            params.weight *
              Math.abs((2 * x) / (k.upper[i] - k.lower[i])) ** params.power),
      ),
    )
  const v = JT.mmul(
    solve(J.mmul(JT).add(Matrix.eye(J.rows).mul(damp * damp)), twist),
  )
  if (m === 'null')
    v.add(
      Matrix.eye(k.n)
        .sub(pseudoInverse(J, 10 ** -params.cutoff / k.n).mmul(J))
        .mmul(col(mid))
        .mul(params.center),
    )
  return v.to1DArray()
}

function mpc(alpha: number, { gain, horizon, rho, smooth }: Params) {
  const ids = seq(horizon),
    decay = 1 - alpha
  const G = new Matrix(
    ids.map((i) => ids.map((j) => dt * (1 - decay ** Math.max(0, i + 1 - j)))),
  )
  const D = new Matrix(
    ids.map((i) => ids.map((j) => +(i === j) - +(i === j + 1))),
  )
  const H = G.transpose()
    .mmul(G)
    .add(Matrix.eye(horizon).mul(rho / gain))
    .add(D.transpose().mmul(D).mul(smooth))
  const row = solve(H, col(ids.map((i) => +(i === 0))))
  return {
    weights: G.mmul(row).to1DArray(),
    feedback: smooth * row.get(0, 0),
    powers: ids.map((i) => decay ** (i + 1)),
  }
}

function brake(distance: number, a: number) {
  const d = Math.max(0, distance)
  const m = Math.max(
    1,
    Math.ceil(Math.sqrt(0.25 + (2 * d) / (a * dt ** 2)) - 0.5),
  )
  return d / (m * dt) + (a * dt * (m - 1)) / 2
}

export function simulate(
  arm: Arm,
  task: Task,
  method: string,
  cfg: Config = defaults,
) {
  return simulateMany(arm, task, [method], cfg)[0].frames
}

export function simulateMany(
  arm: Arm,
  task: Task,
  methods: string[],
  cfg: Config = defaults,
  tuning: Tuning = {},
  custom?: Ref[],
) {
  if (!methods.length || new Set(methods).size !== methods.length)
    throw new Error('请选择不同的算法')
  const spec = arms[arm],
    k = new Kinematics(spec),
    joint = isJoint(task)
  if (!methods.every((m) => (joint ? joints : cart).includes(m)))
    throw new Error('控制空间与任务不匹配')
  const q =
    task === 'singular'
      ? arm === 'panda'
        ? [0, 0, 0, -0.46, 0, 2.9, 0]
        : (Array(6).fill(0) as number[])
      : k.home.slice()
  const { minimum, last } = timing(task, custom, cfg.duration)
  const refs = holdUntil(custom ?? reference(k, q, task, minimum), last)
  return methods.map((method) => {
    const params = parameters(method, cfg.gain, tuning[method])
    const advance = stepper(k, task, method, cfg, q.slice(), params, refs)
    return {
      method,
      params,
      frames: refs.map((r, i) => advance(r, i, i === refs.length - 1)),
    }
  })
}

export function stepper(
  k: Kinematics,
  task: Task,
  method: string,
  cfg: Config,
  q: number[],
  params: Params,
  refs: Ref[],
) {
  const spec = arms[k.spec.name as Arm],
    joint = isJoint(task)
  const alpha = -Math.expm1(-dt / cfg.lag),
    gain = params.gain
  const preview = method === 'mpc' ? mpc(alpha, params) : undefined
  let cmd = q.slice(),
    v = q.map(() => 0),
    limited = false
  const integral = v.slice(),
    deriv = v.slice(),
    prev = v.slice()
  return (r: Ref, i: number, last = false) => {
    const { p, R } = k.fk(q)
    const error =
      Math.hypot(...r.target.map((x, j) => x - (joint ? q : p)[j])) * 1000
    const angle = r.R
      ? (Math.hypot(...poseError(p, R, p, r.R).slice(3)) * 180) / Math.PI
      : 0
    const frame = {
      t: i * dt,
      q,
      cmd,
      p,
      refQ: joint ? r.target : undefined,
      target: joint ? k.fk(r.target).p : r.target,
      error,
      angle,
      limited,
      v,
    }
    if (last) return frame
    const lo = cmd.map((x, j) =>
      Math.max(
        -spec.vel_limit[j] * cfg.speed,
        v[j] - cfg.accel * dt,
        -brake(x - k.lower[j], cfg.accel),
      ),
    )
    const hi = cmd.map((x, j) =>
      Math.min(
        spec.vel_limit[j] * cfg.speed,
        v[j] + cfg.accel * dt,
        brake(k.upper[j] - x, cfg.accel),
      ),
    )
    const raw = joint
      ? q.map((x, j) => {
          const e = r.target[j] - x,
            u = gain * e
          if (method === 'p') return u
          if (method === 'pid') {
            if (i)
              deriv[j] +=
                (e - prev[j] - dt * deriv[j]) / (params.filter / 1000 + dt)
            prev[j] = e
            return u + params.ki * integral[j] + params.kd * deriv[j]
          }
          if (method === 'ff') return u + params.feed * r.v[j]
          if (method === 'lead')
            return (
              gain *
                (r.target[j] +
                  params.lead * r.v[j] * dt * (1 / alpha - 1) -
                  cmd[j]) +
              r.v[j]
            )
          if (method === 'sliding')
            return r.v[j] + 0.5 * u + params.eta * clamp(e / params.phi, -1, 1)
          const { weights, feedback, powers } = preview!
          return weights.reduce(
            (acc, w, l) =>
              acc +
              w *
                (refs[Math.min(refs.length - 1, i + 1 + l)].target[j] -
                  cmd[j] -
                  powers[l] * (x - cmd[j])),
            feedback * v[j],
          )
        })
      : cartVelocity(k, q, r, method, params, lo, hi)
    v = raw.map((x, j) => clamp(x, lo[j], hi[j]))
    limited = v.some((x, j) => x <= lo[j] + 1e-9 || x >= hi[j] - 1e-9)
    if (method === 'pid')
      prev.forEach((e, j) => {
        if ((raw[j] - v[j]) * e <= 0)
          integral[j] = clamp(integral[j] + dt * e, -params.cap, params.cap)
      })
    cmd = k.clamp(cmd.map((x, j) => x + dt * v[j]))
    q = k.clamp(
      q.map((x, j) => {
        const bias =
          task === 'bias' && i >= 150 && i < 350 ? 0.04 * Math.cos(j) : 0
        const limit = dt * spec.vel_limit[j]
        return x + clamp(alpha * (cmd[j] + bias - x), -limit, limit)
      }),
    )
    return frame
  }
}
