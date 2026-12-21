import { expect, it } from 'vitest'
import { arms, cart, defaults, joints, stepper } from '../src/engine'
import { compare, exportCSV } from '../src/comparison'
import { Kinematics, type Vec3 } from '../src/kinematics'
import { examplePath, follow, samplePath, type Ref } from '../src/paths'
import { parameters, fields } from '../src/tuning'
import { guide } from '../src/guide'
import katex from 'katex'

const edits: Record<string, Record<string, number>> = {
  p: { gain: 4 },
  pid: { ki: 1.5 },
  ff: { feed: 0.45 },
  lead: { lead: 0.25 },
  sliding: { eta: 0.08 },
  mpc: { horizon: 6 },
  transpose: { step: 1.4 },
  pinv: { cutoff: 1 },
  dls: { damping: 0.13 },
  adaptive: { threshold: 0.32 },
  weighted: { weight: 55 },
  null: { center: 1.5 },
  qp: { center: 1.3 },
}
for (const m of [...joints, ...cart]) {
  it('changes only ' + m + ' and preserves its settings in CSV', () => {
    const isJoint = joints.includes(m)
    const task = isJoint ? 'wave' : 'singular'
    const other = isJoint
      ? m === 'p'
        ? 'pid'
        : 'p'
      : m === 'dls'
        ? 'qp'
        : 'dls'
    const baseline = compare('panda', task, [m, other], defaults)
    const tuned = compare('panda', task, [m, other], defaults, {
      [m]: edits[m],
    })
    expect(tuned[0].frames.map((f) => f.cmd)).not.toEqual(
      baseline[0].frames.map((f) => f.cmd),
    )
    expect(tuned[1].frames.map((f) => f.cmd)).toEqual(
      baseline[1].frames.map((f) => f.cmd),
    )
    const [name, value] = Object.entries(edits[m])[0]
    const [header, line] = exportCSV(tuned, 'panda', task, defaults).split('\n')
    expect(
      +line.split(',')[
        header.split(',').indexOf(name === 'gain' ? name : 'param_' + name)
      ],
    ).toBe(value)
    expect(katex.renderToString(guide[m][1])).toContain('katex')
    for (const [key, [, d, min, max]] of Object.entries(fields[m])) {
      expect(parameters(m)[key]).toBe(d)
      expect(() => parameters(m, 8, { [key]: min - 1 })).toThrow()
      expect(() => parameters(m, 8, { [key]: max + 1 })).toThrow()
    }
  })
}

for (const arm of ['panda', 'sr3'] as const) {
  const k = new Kinematics(arms[arm])
  for (const joint of [true, false]) {
    it(
      'interpolates and settles at all ' +
        arm +
        ' points in ' +
        (joint ? 'joint' : 'cartesian') +
        ' space',
      () => {
        const path = examplePath(k, joint)
        path[0].seconds = 0.75
        const refs = samplePath(k, joint, path)
        expect(refs.length).toBe(376)
        for (const [j, i] of [75, 275].entries()) {
          refs[i].target.forEach((v, axis) =>
            expect(v).toBeCloseTo(path[j].value[axis], 10),
          )
          expect(Math.hypot(...refs[i].v)).toBe(0)
        }
        const runs = compare(
          arm,
          joint ? 'jointPath' : 'path',
          joint ? joints : cart,
          defaults,
          {},
          refs,
        )
        for (const r of runs) {
          expect(r.frames.length).toBe(376)
          expect(
            r.frames.every((f) =>
              f.cmd.every((x, i) => x >= k.lower[i] && x <= k.upper[i]),
            ),
          ).toBe(true)
          expect(Math.max(...r.values.accel)).toBeLessThanOrEqual(12 + 1e-8)
        }
        for (const seconds of [0, NaN, Infinity, 10.5, 2.111])
          expect(() =>
            samplePath(k, joint, [{ value: path[0].value, seconds }]),
          ).toThrow()
        expect(() => samplePath(k, joint, [])).toThrow()
        expect(() =>
          samplePath(k, joint, [{ value: [NaN, 0, 0], seconds: 1 }]),
        ).toThrow()
        expect(() =>
          samplePath(k, joint, [
            { value: k.upper.map((x) => x + 1), seconds: 1 },
          ]),
        ).toThrow()
      },
    )
  }
  it('replays ' + arm + ' live target history without drift', () => {
    const home = k.fk(k.home).p
    const refs: Ref[] = [{ target: home, v: [0, 0, 0] }]
    const goal: Vec3 = [home[0] - 0.18, home[1] + 0.14, home[2] + 0.04]
    for (let i = 0; i < 230; i++) {
      const prev = refs.at(-1)!
      const r = follow(prev, goal)
      expect(Math.hypot(...r.v)).toBeLessThanOrEqual(0.45 + 1e-10)
      expect(
        Math.hypot(...r.v.map((v, j) => v - prev.v[j])),
      ).toBeLessThanOrEqual(0.024 + 1e-10)
      refs.push(r)
    }
    expect(
      Math.hypot(...refs.at(-1)!.target.map((x, i) => x - goal[i])),
    ).toBeLessThan(0.00001)
    const advance = stepper(
      k,
      'drag',
      'dls',
      defaults,
      k.home.slice(),
      parameters('dls'),
      [],
    )
    const live = refs.map((r, i) => advance(r, i))
    const replay = compare(arm, 'drag', ['dls', 'qp'], defaults, {}, refs)
    expect(live).toEqual(replay[0].frames)
  })
}
