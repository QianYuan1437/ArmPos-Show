import { it, expect } from 'vitest'
import { simulate, arms, type Task, type Arm } from '../src/engine'
import rows from '../public/data/benchmark.json'

for (const row of rows) {
  it([row.robot, row.task, row.method].join('/'), () => {
    const arm = row.robot as Arm,
      spec = arms[arm]
    const frames = simulate(arm, row.task as Task, row.method)
    expect(frames.length).toBe(501)
    const rms = (values: number[]) =>
      Math.sqrt(values.reduce((s, x) => s + x * x, 0) / values.length)
    expect(rms(frames.map((f) => f.error))).toBeCloseTo(row.rms, 4)
    expect(rms(frames.map((f) => f.angle))).toBeCloseTo(row.rotation_deg, 4)
    expect(Math.max(...frames.map((f) => f.error))).toBeCloseTo(row.peak, 4)
    expect(frames.at(-1)!.error).toBeCloseTo(row.final, 4)
    expect(frames.filter((f) => f.limited).length / 5).toBeCloseTo(
      row.limited_pct,
      4,
    )
    expect(
      frames.every((f, i) =>
        f.cmd.every(
          (x, j) =>
            x >= spec.lower[j] &&
            x <= spec.upper[j] &&
            Math.abs(f.v[j]) <= spec.vel_limit[j] * 0.65 + 1e-8 &&
            (!i || Math.abs(f.v[j] - frames[i - 1].v[j]) <= 0.12000001),
        ),
      ),
    ).toBe(true)
  })
}
