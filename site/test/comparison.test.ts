import { it, expect } from 'vitest'
import { lessonHTML } from '../src/lesson'
import { joints, cart, simulate, defaults, type Task } from '../src/engine'
import { experiments } from '../src/experiments'
import { compare, stats, exportCSV } from '../src/comparison'

for (const m of [...joints, ...cart]) {
  it('renders complete theory and a compatible experiment for ' + m, () => {
    const html = lessonHTML(m)
    for (const text of [
      '理论推导',
      '参数与调节',
      '适用场景与局限',
      '对比实验',
      '<table>',
      'katex-display',
    ])
      expect(html).toContain(text)
    expect(html).not.toContain('katex-error')
    expect(html).not.toContain('$')
    expect(html).toMatch(/<p>[^<]*<span class="katex">/)
    const [task, other] = experiments[m]
    expect(
      compare('panda', task, [m, ...other], defaults).length,
    ).toBeGreaterThan(1)
  })
}
const cfg = { gain: 13, lag: 0.075, speed: 0.2, accel: 4 }
for (const [task, methods] of [
  ['bias', joints],
  ['pose', cart],
  ['singular', cart],
] as [Task, string[]][]) {
  it('keeps references identical and state independent for ' + task, () => {
    const runs = compare('sr3', task, methods, cfg)
    for (const run of runs) {
      const single = simulate('sr3', task, run.method, cfg)
      expect(run.frames.map((f) => f.cmd)).toEqual(single.map((f) => f.cmd))
      expect(run.frames.map((f) => f.target)).toEqual(
        runs[0].frames.map((f) => f.target),
      )
      expect(run.frames[0].q).toEqual(runs[0].frames[0].q)
      expect(stats(run.values.accel).peak).toBeLessThanOrEqual(cfg.accel + 1e-8)
      expect(stats(run.values.error).rms).toBeGreaterThan(0)
    }
    const lines = exportCSV(runs, 'sr3', task, cfg)
      .split('\n')
      .map((x) => x.split(','))
    expect(lines.length).toBe(1 + 501 * methods.length)
    const ids = lines[0]
    expect(lines.every((r) => r.length === ids.length)).toBe(true)
    for (const [i, m] of methods.entries()) {
      const row = lines[1 + 501 * i + 155]
      expect(row[ids.indexOf('method')]).toEqual(m)
      expect(Number(row[ids.indexOf('gain')])).toEqual(cfg.gain)
      expect(Number(row[ids.indexOf('t_s')])).toEqual(1.55)
      expect(Number(row[ids.indexOf('cmd_rad_1')])).toEqual(
        runs[i].frames[155].cmd[0],
      )
    }
  })
}
it('rejects empty, duplicate and incompatible selections', () => {
  for (const ids of [[], ['p', 'p'], ['p', 'dls']])
    expect(() => compare('panda', 'step', ids, defaults)).toThrow()
})
