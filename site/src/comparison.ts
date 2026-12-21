import type { Tuning } from './tuning'
import type { Ref } from './paths'
import {
  simulateMany,
  cart,
  joints,
  isJoint,
  type Arm,
  type Task,
  type Config,
} from './engine'

const palette = [
  '#295fc4',
  '#c84b11',
  '#137465',
  '#893ac0',
  '#aa285a',
  '#7f6900',
  '#147ca5',
]
export const color = (m: string) =>
  palette[(joints.includes(m) ? joints : cart).indexOf(m)]
export type Metric = 'error' | 'angle' | 'speed' | 'accel'
export const unit = (metric: Metric, task: Task) =>
  ({
    error: isJoint(task) ? 'mrad' : 'mm',
    angle: '°',
    speed: 'rad/s',
    accel: 'rad/s²',
  })[metric]

export function compare(
  arm: Arm,
  task: Task,
  methods: string[],
  cfg: Config,
  tuning: Tuning = {},
  custom?: Ref[],
) {
  return simulateMany(arm, task, methods, cfg, tuning, custom).map(
    ({ method, frames, params }) => {
      const dt = frames[1].t
      const values = {
        error: frames.map((f) => f.error),
        angle: frames.map((f) => f.angle),
        speed: frames.map((f) => Math.max(...f.v.map(Math.abs))),
        accel: frames.map((f, i) =>
          i
            ? Math.max(
                ...f.v.map((v, j) => Math.abs(v - frames[i - 1].v[j]) / dt),
              )
            : 0,
        ),
      }
      const limited =
        (100 * frames.filter((f) => f.limited).length) / (frames.length - 1)
      return { method, params, frames, values, limited, color: color(method) }
    },
  )
}

export type Runs = ReturnType<typeof compare>
export function stats(values: number[]) {
  return {
    rms: Math.sqrt(values.reduce((s, x) => s + x * x, 0) / values.length),
    peak: Math.max(...values),
    final: values.at(-1)!,
  }
}

export function exportCSV(runs: Runs, arm: Arm, task: Task, cfg: Config) {
  const names = (prefix: string) =>
    runs[0].frames[0].q.map((_, i) => prefix + (i + 1))
  const joint = isJoint(task)
  const keys = [...new Set(runs.flatMap((r) => Object.keys(r.params)))].filter(
    (k) => k !== 'gain',
  )
  const header = [
    't_s',
    ...names('q_rad_'),
    ...names('cmd_rad_'),
    'x_m',
    'y_m',
    'z_m',
    'ref_x_m',
    'ref_y_m',
    'ref_z_m',
    'error_' + unit('error', task),
    'angle_deg',
    'limited',
    'method',
    'arm',
    'task',
    'gain',
    'duration_s',
    'lag_s',
    'speed_fraction',
    'accel_limit_rad_s2',
    'max_speed_rad_s',
    'max_accel_rad_s2',
    ...keys.map((k) => 'param_' + k),
    ...(joint ? names('ref_q_rad_') : []),
  ]
  const rows = runs.flatMap(({ frames, method, values, params }) =>
    frames.map((f, i) => [
      f.t,
      ...f.q,
      ...f.cmd,
      ...f.p,
      ...f.target,
      f.error,
      f.angle,
      +f.limited,
      method,
      arm,
      task,
      params.gain,
      frames.at(-1)!.t,
      cfg.lag,
      cfg.speed,
      cfg.accel,
      values.speed[i],
      values.accel[i],
      ...keys.map((k) => params[k] ?? ''),
      ...(f.refQ ?? []),
    ]),
  )
  return [header, ...rows].map((r) => r.join(',')).join('\n')
}
