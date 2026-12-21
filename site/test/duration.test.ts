import { expect, it } from 'vitest'
import {
  arms,
  defaults,
  simulate,
  timing,
  maxDuration,
  type Task,
} from '../src/engine'
import { compare, exportCSV, stats } from '../src/comparison'
import { Kinematics } from '../src/kinematics'
import { samplePath, examplePath, holdUntil, dt } from '../src/paths'

const slow = { ...defaults, gain: 1, lag: 0.12, speed: 0.1, accel: 2 }

it('keeps the first five seconds and continues the closed loop past the old end', () => {
  const baseline = simulate('panda', 'movej', 'p', slow)
  const [p, mpc] = compare('panda', 'movej', ['p', 'mpc'], {
    ...slow,
    duration: 12.34,
  })
  expect(p.frames).toHaveLength(1235)
  expect(p.frames.slice(0, 501)).toEqual(baseline)
  expect(p.frames.at(-1)!.refQ).toEqual(baseline.at(-1)!.refQ)
  expect(p.frames[500].error).toBeGreaterThan(1)
  expect(p.frames.at(-1)!.error).toBeLessThan(p.frames[500].error / 10)
  expect(mpc.frames.map((f) => f.refQ)).toEqual(p.frames.map((f) => f.refQ))
  expect(mpc.frames.slice(0, 501)).toEqual(
    simulate('panda', 'movej', 'mpc', slow),
  )
})
for (const [task, m] of [
  ['step', 'mpc'],
  ['bias', 'pid'],
  ['pose', 'dls'],
  ['singular', 'adaptive'],
] as [Task, string][]) {
  it(
    'keeps reference timing, orientation and disturbances unchanged for ' +
      task,
    () => {
      const normal = simulate('sr3', task, m)
      const extended = simulate('sr3', task, m, { ...defaults, duration: 7.25 })
      expect(extended.slice(0, 501)).toEqual(normal)
      expect(extended.at(-1)!.t).toBe(7.25)
      expect(extended.at(-1)!.target).toEqual(normal.at(-1)!.target)
      expect(extended.every((f) => Number.isFinite(f.angle + f.error))).toBe(
        true,
      )
    },
  )
}
it('uses the same duration for statistics, limits and all CSV groups', () => {
  const cfg = { ...slow, duration: 10 }
  const runs = compare('panda', 'step', ['p', 'pid'], cfg)
  const [fields, ...rows] = exportCSV(runs, 'panda', 'step', cfg)
    .split('\n')
    .map((r) => r.split(','))
  expect(rows).toHaveLength(2002)
  for (const [i, r] of runs.entries()) {
    expect(r.limited).toBeCloseTo(r.frames.filter((f) => f.limited).length / 10)
    const last = rows[1001 * (i + 1) - 1]
    expect(last[fields.indexOf('method')]).toBe(r.method)
    expect(+last[fields.indexOf('duration_s')]).toBe(10)
    expect(+last[fields.indexOf('t_s')]).toBe(10)
    expect(+last[fields.indexOf('error_mrad')]).toBe(
      stats(r.values.error).final,
    )
  }
})
it('respects waypoint arrival times and updates the minimum when the path grows', () => {
  const k = new Kinematics(arms.panda)
  const path = examplePath(k, false)
  path[1].seconds = 6.01
  const refs = samplePath(k, false, path)
  expect(timing('path', refs)).toEqual({
    minimum: 801,
    natural: 901,
    last: 901,
  })
  expect(timing('path', refs, 6).last).toBe(801)
  const [run] = compare(
    'panda',
    'path',
    ['dls'],
    { ...defaults, duration: 13 },
    {},
    refs,
  )
  expect(run.frames).toHaveLength(1301)
  expect(run.frames[801].target).toEqual(run.frames.at(-1)!.target)
  expect(refs).toHaveLength(902)
})
it('pads a drag recording with zero reference speed without mutating the capture', () => {
  const refs = [
    { target: [0, 0, 0], v: [0, 0, 0] },
    { target: [0.01, 0, 0], v: [0.1, 0, 0] },
  ]
  const padded = holdUntil(refs, timing('drag', refs, 2).last)
  expect(padded).toHaveLength(201)
  expect(padded[200]).toEqual({ target: refs[1].target, v: [0, 0, 0] })
  expect(refs).toHaveLength(2)
  expect(holdUntil(padded, 1)).toEqual(refs)
})
it('accepts exact boundary times and rejects invalid durations', () => {
  expect(timing('step', undefined, 0.4).last).toBe(40)
  expect(timing('eight', undefined, 4).last).toBe(400)
  expect(timing('line', undefined, maxDuration).last).toBe(maxDuration / dt)
  for (const n of [NaN, Infinity, -2, 0, 5.001, maxDuration + dt])
    expect(() => timing('step', undefined, n)).toThrow()
})
