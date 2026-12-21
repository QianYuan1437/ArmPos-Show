import { it, expect } from 'vitest'
import katex from 'katex'
import { chapters, questions, byId, match, readMarks } from '../src/study'
import { experiments } from '../src/experiments'
import { md } from '../src/markdown'
import { lessonHTML } from '../src/lesson'

it('orders prerequisites before their questions and covers all methods', () => {
  const seen = new Set<string>()
  expect(byId.size).toBe(questions.length)
  for (const [id, , , tex] of chapters) {
    const group = questions.filter((q) => q.id.startsWith(id))
    expect(group.length).toBeGreaterThan(0)
    expect(katex.renderToString(tex)).toContain('katex')
    for (const q of group) {
      if (seen.size) expect(seen.has(q.prior), q.id).toBe(true)
      seen.add(q.id)
    }
  }
  expect(seen.size).toBe(questions.length)
  expect(new Set(questions.map((q) => q.method))).toEqual(
    new Set(Object.keys(experiments)),
  )
  for (const m of Object.keys(experiments))
    expect(lessonHTML(m)).toContain('#qa/method/' + m)
})
for (const q of questions)
  it('renders answer and misconception for ' + q.id, () => {
    expect([1, 2]).toContain(q.level)
    expect(q.title.endsWith('？')).toBe(true)
    for (const text of [q.answer, q.pitfall]) {
      expect(text.length).toBeGreaterThan(10)
      expect(md.renderInline(text)).not.toMatch(/katex-error|\$/)
    }
  })
it('searches methods, terms and levels across chapters', () => {
  expect(match(questions, 'mpC 预瞄', 1).map((q) => q.id)).toContain('D3')
  expect(match(questions, 'MPC 预瞄', 2).map((q) => q.id)).not.toContain('D3')
  expect(match(questions, '1.875', 0).map((q) => q.id)).toContain('B6')
  expect(match(questions, ' ', 0)).toEqual(questions)
})
it('restores only known question ids and valid states', () => {
  expect(readMarks('invalid!').size).toBe(0)
  expect([
    ...readMarks('{"A1":"known","B2":"review","C1":true,"X1":"review"}'),
  ]).toEqual([
    ['A1', 'known'],
    ['B2', 'review'],
  ])
})
