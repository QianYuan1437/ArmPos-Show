// Slider units match the handbook unless the label explicitly converts them.
export type Field = [
  label: string,
  initial: number,
  min: number,
  max: number,
  step: number,
  unit?: string,
]
export type Params = Record<string, number>
export type Tuning = Record<string, Params>
const gain: Field = ['位置增益 K', 8, 1, 25, 0.5, 's⁻¹']
const damping: Field = ['阻尼 λ', 0.025, 0.001, 0.2, 0.001]
const cutoff: Field = ['截断指数 n · 10⁻ⁿ', 6, 1, 9, 1]
const feedback = { gain }
const pose: Field = ['姿态权重', 0.2, 0.05, 0.8, 0.01, 'm/rad']
const cart = { ...feedback, pose }
export const fields: Record<string, Record<string, Field>> = {
  p: feedback,
  pid: {
    ...feedback,
    ki: ['积分增益 Kᵢ', 6, 0, 25, 0.5, 's⁻²'],
    kd: ['微分增益 Kd', 0.16, 0, 1, 0.01],
    filter: ['微分滤波', 35, 5, 150, 5, 'ms'],
    cap: ['积分限幅', 0.12, 0.01, 0.5, 0.01, 'rad·s'],
  },
  ff: { ...feedback, feed: ['前馈系数', 1, 0, 2, 0.05] },
  lead: {
    gain: ['指令增益 K', 8, 1, 25, 0.5, 's⁻¹'],
    lead: ['超前补偿倍率', 1, 0, 2, 0.05],
  },
  sliding: {
    ...feedback,
    eta: ['切换幅值 η', 0.2, 0.01, 1, 0.01, 'rad/s'],
    phi: ['边界层 φ', 0.025, 0.005, 0.15, 0.005, 'rad'],
  },
  mpc: {
    gain: ['跟踪权重 K', 8, 1, 25, 0.5],
    horizon: ['预瞄长度 N', 20, 2, 60, 1, '拍'],
    rho: ['速度惩罚分子', 0.002, 0.0001, 0.015, 0.0001],
    smooth: ['平滑权重 μ', 0.002, 0, 0.025, 0.0005],
  },
  transpose: {
    ...cart,
    step: ['梯度步长倍率', 1, 0.1, 3, 0.1],
    floor: ['归一化下界', 0.01, 0.01, 2, 0.01],
  },
  pinv: { ...cart, cutoff },
  dls: { ...cart, damping },
  adaptive: {
    ...cart,
    base: ['基础阻尼 λ₀', 0.004, 0.001, 0.08, 0.001],
    extra: ['附加阻尼 λₐ', 0.09, 0, 0.25, 0.005],
    threshold: ['奇异值阈值 σ₀', 0.09, 0.01, 0.45, 0.005],
  },
  weighted: {
    ...cart,
    damping,
    weight: ['限位权重', 12, 0, 60, 1],
    power: ['权重指数', 4, 2, 8, 2],
  },
  null: {
    ...cart,
    damping,
    center: ['居中增益', 0.6, 0, 2, 0.05, 's⁻¹'],
    cutoff,
  },
  qp: {
    ...cart,
    damping: ['正则系数 λ', 0.035, 0.001, 0.2, 0.001],
    center: ['居中增益', 0.35, 0, 2, 0.05, 's⁻¹'],
  },
}

export function parameters(
  method: string,
  fallbackGain = 8,
  edits: Params = {},
): Params {
  const values: Params = {}
  for (const [key, [, initial, min, max, step]] of Object.entries(
    fields[method],
  )) {
    const x = edits[key] ?? (key === 'gain' ? fallbackGain : initial)
    if (
      !Number.isFinite(x) ||
      x < min ||
      x > max ||
      (step >= 1 && !Number.isInteger(x))
    )
      throw Error('参数超出范围 ' + key)
    values[key] = x
  }
  return values
}
