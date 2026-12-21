import MarkdownIt from 'markdown-it'
import katex from 'katex'
import 'katex/dist/katex.min.css'

export const md = new MarkdownIt()
// Parse dollar-delimited math before Markdown consumes TeX escapes.
md.inline.ruler.before('escape', 'math_inline', (state, silent) => {
  const start = state.pos
  if (state.src[start] !== '$') return false
  const end = state.src.indexOf('$', start + 1)
  if (end <= start + 1 || end >= state.posMax) return false
  const tex = state.src.slice(start + 1, end)
  if (tex.includes('\n')) return false
  if (!silent) state.push('math_inline', 'math', 0).content = tex
  state.pos = end + 1
  return true
})
md.renderer.rules.math_inline = (tokens, i) =>
  katex.renderToString(tokens[i].content)
const original = md.renderer.rules.fence!
md.renderer.rules.fence = (tokens, i, opts, env, renderer) => {
  const block = tokens[i]
  return block.info.trim() === 'math'
    ? katex.renderToString(block.content, {
        displayMode: true,
        throwOnError: true,
      })
    : original(tokens, i, opts, env, renderer)
}
