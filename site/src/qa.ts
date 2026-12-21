import katex from 'katex'
import { md } from './markdown'
import { guide } from './guide'
import {
  byId,
  chapters,
  key,
  match,
  questions,
  readMarks,
  type Marks,
  type Question,
  type Mark,
} from './study'
import './qa.css'

let marks: Marks = new Map()
let persistent = true
try {
  marks = readMarks(localStorage.getItem(key))
} catch {
  persistent = false
}

const chapterFor = (id: string) =>
  chapters.find((c) => c[0] === id[0]) ?? chapters[0]
const formula = (chapter: (typeof chapters)[number]) =>
  katex.renderToString(chapter[3])
const number = (id: string) =>
  String(chapters.findIndex((c) => c[0] === id) + 1).padStart(2, '0')
const label = { review: '待复习', known: '已掌握' }

function question(q: Question) {
  const prior = byId.get(q.prior)
  const practice = ['B3', 'B4', 'B6'].includes(q.id)
    ? 'jointPath'
    : ['B7', 'B8'].includes(q.id)
      ? 'drag'
      : q.id === 'B5'
        ? 'path'
        : ''
  return `<details class="qa-item" data-id="${q.id}">
    <summary><span class="qid">${q.id}</span><span class="level l${q.level}">L${q.level}</span><span>${q.title}</span><small class="state"></small><i></i></summary>
    <div class="answer">
      <div class="prior">${prior ? `先修 · <a class="more" href="#qa/${prior.id}">${prior.id}　${prior.title}</a>` : '起点 · 先认识位置控制接口'}</div>
      <p>${md.renderInline(q.answer)}</p>
      <p class="trap"><strong>易错点</strong>${md.renderInline(q.pitfall)}</p>
      <div class="qa-actions">
        <div><a class="more" href="#guide/${q.method}">${guide[q.method][0]} · 推导</a>
        <a class="more" href="#compare/${q.method}">对比实验 ↗</a>
        ${practice ? `<a class="more" href="#lab/${practice}">${practice === 'drag' ? '拖动目标' : '编辑轨迹'} ↗</a>` : ''}</div>
        <div>${(['review', 'known'] as const).map((m) => `<button data-mark="${m}">${label[m]}</button>`).join('')}</div>
      </div>
    </div>
  </details>`
}

function mapHTML() {
  return `<div class="qa-map">${chapters
    .map(
      (c) => `<a href="#qa/${c[0]}" class="card">
    <h3><span class="qid">${number(c[0])}</span>${c[1]} <span>→</span></h3>
    <div class="qa-eq">${formula(c)}</div><p>${c[4]}</p>
  </a>`,
    )
    .join('')}</div>`
}

export function showQA(host: HTMLElement, [route = '', method = '']: string[]) {
  const current = byId.get(route)
  const chapter = chapterFor(route)
  const review = route === 'review'
  const map = route === 'map'
  const related = route === 'method' && Object.hasOwn(guide, method)
  const menu = [
    ['map', '公式速览'],
    ...chapters.map(([id, title]) => [id, title]),
    ['review', '待复习'],
  ]
  const active = map || review ? route : related ? '' : chapter[0]
  host.innerHTML = `<div class="title"><h1>运控知识问答</h1>
    <span class="tag">${chapters.length} 章 · ${questions.length} 题</span></div>
    <div class="qa-layout">
      <div class="qa-side card">
        <div class="line"><h2>学习进度</h2><span id="qa-progress"></span></div>
        <progress max="${questions.length}" aria-label="已掌握题数"></progress>
        <div class="qa-menu">${menu
          .map(
            ([
              id,
              name,
            ]) => `<a href="#qa/${id}" ${active === id ? 'aria-current="page"' : ''}>
         <span class="qid">${id === 'map' ? '∑' : id === 'review' ? '☆' : number(id)}</span>${name}<small data-count="${id}"></small></a>`,
          )
          .join('')}</div>
        <select id="qa-chapter" aria-label="学习目录">${related ? '<option value="" disabled selected>相关问答</option>' : ''}${menu.map(([id, name]) => `<option value="${id}" ${active === id ? 'selected' : ''}>${name}</option>`).join('')}</select>
        <small id="qa-storage"></small>
      </div>
      <div class="qa-main">
        <div class="qa-tools">
          <input type="search" id="qa-search" placeholder="搜索全部问答、算法或知识点" aria-label="搜索全部问答"/>
          <select id="qa-level" aria-label="学习层次"><option value="0">全部层次</option><option value="1">L1 · 基础</option><option value="2">L2 · 进阶</option></select>
          <button class="primary" id="qa-random">随机自测</button>
        </div>
        <div id="qa-intro" class="line"></div>
        <div id="qa-results"></div>
        <div id="qa-pages" class="line"></div>
      </div>
    </div>`
  const get = (id: string) => host.querySelector<HTMLElement>('#qa-' + id)!
  const search = get('search') as HTMLInputElement
  const level = get('level') as HTMLSelectElement
  const results = get('results')
  const items = () => [
    ...results.querySelectorAll<HTMLDetailsElement>('.qa-item'),
  ]
  const marked = (id: string, m: Mark) =>
    questions.filter((q) => q.id.startsWith(id) && marks.get(q.id) === m).length
  const update = () => {
    const known = marked('', 'known')
    get('progress').textContent = `已掌握 ${known} / ${questions.length}`
    host.querySelector('progress')!.value = known
    get('storage').textContent = persistent
      ? '进度保存在当前浏览器'
      : '浏览器存储不可用，进度仅在本次访问有效'
    for (const el of host.querySelectorAll<HTMLElement>('[data-count]')) {
      const id = el.dataset.count!
      if (id === 'map') continue
      el.textContent =
        id === 'review'
          ? String(marked('', 'review'))
          : `${marked(id, 'known')} / ${questions.filter((q) => q.id.startsWith(id)).length}`
    }
    for (const item of items()) {
      const m = marks.get(item.dataset.id!)
      item.querySelector('.state')!.textContent = m ? label[m] : ''
      for (const b of item.querySelectorAll<HTMLButtonElement>('[data-mark]'))
        b.setAttribute('aria-pressed', String(m === b.dataset.mark))
    }
  }
  const link = (c?: (typeof chapters)[number], back = false) =>
    c
      ? `<a class="more" href="#qa/${c[0]}">${back ? '← ' : ''}${c[1]}${back ? '' : ' →'}</a>`
      : '<span></span>'
  function toggleText() {
    const button = get('toggle')
    if (button)
      button.textContent = items().every((item) => item.open)
        ? '全部收起'
        : '全部展开'
  }
  let drawn: Question | undefined
  function resetDraw() {
    drawn = undefined
    render()
  }
  function render() {
    const searching = !!search.value.trim()
    const pool =
      searching || map
        ? questions
        : review
          ? questions.filter((q) => marks.get(q.id) === 'review')
          : related
            ? questions.filter((q) => q.method === method)
            : current
              ? [current]
              : questions.filter((q) => q.id[0] === chapter[0])
    const matches = match(pool, search.value, +level.value)
    if (drawn && !matches.includes(drawn)) drawn = undefined
    const list = drawn ? [drawn] : matches
    const overview = !searching && map && !drawn
    const single = !searching && current
    const normal =
      !searching && !review && !related && !single && !map && !drawn
    const name = drawn
      ? '随机自测'
      : searching
        ? '全库搜索'
        : overview
          ? '公式速览'
          : review
            ? '待复习'
            : related
              ? guide[method][0]
              : chapter[1]
    const info = drawn
      ? `从 ${matches.length} 道题中抽取 · ${chapterFor(drawn.id)[1]}`
      : normal
        ? chapter[2]
        : overview
          ? '按章节回顾核心公式，选择一章开始自测。'
          : review && !searching
            ? '标为已掌握或取消标记后，题目将移出此列表。'
            : '先口述答案，再展开核对。'
    level.disabled = overview || !!single
    const random = get('random') as HTMLButtonElement
    const choices = matches.filter((q) => q !== drawn)
    random.hidden = !!single
    random.disabled = !choices.length
    random.textContent = drawn ? '再抽一题' : '随机自测'
    random.onclick = () => {
      drawn = choices[Math.floor(Math.random() * choices.length)]
      render()
      results.querySelector('summary')?.focus({ preventScroll: true })
    }
    get('intro').innerHTML =
      `<div><h2 aria-live="polite">${name}${overview || drawn ? '' : `<small>${list.length} 题</small>`}</h2><p>${info}</p></div>${overview || !list.length ? '' : '<button id="qa-toggle" class="link">全部展开</button>'}`
    results.innerHTML = overview
      ? mapHTML()
      : list.length
        ? `<div class="card qa-list">${list.map(question).join('')}</div>`
        : `<div class="card qa-empty">${review && !searching && !pool.length ? '暂无待复习题目。展开答案后，选择「待复习」即可加入。' : '没有匹配的题目，请更换关键词或层次。'}<button class="link" id="qa-clear">${!pool.length ? '返回第一章' : '清除筛选'}</button></div>`
    const i = chapters.indexOf(chapter)
    get('pages').innerHTML = drawn
      ? '<button class="link" id="qa-list">← 返回列表</button>'
      : normal
        ? link(chapters[i - 1], true) + link(chapters[i + 1])
        : single
          ? link(chapter, true)
          : searching
            ? '<button class="link" id="qa-back">← 退出搜索</button>'
            : '<a class="more" href="#qa">← 从第一章开始</a>'
    const clear = () => {
      search.value = ''
      level.value = '0'
      resetDraw()
    }
    if (get('list')) get('list').onclick = resetDraw
    if (get('back')) get('back').onclick = clear
    if (get('clear'))
      get('clear').onclick = () => {
        if (!pool.length) location.hash = 'qa'
        else clear()
      }
    if (get('toggle'))
      get('toggle').onclick = () => {
        const all = items()
        const open = all.some((item) => !item.open)
        for (const item of all) item.open = open
        toggleText()
      }
    update()
  }
  results.addEventListener('toggle', toggleText, true)
  results.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>(
      'button[data-mark]',
    )
    if (!b) return
    const id = b.closest<HTMLDetailsElement>('details')!.dataset.id!
    const mark = b.dataset.mark as Mark
    if (marks.get(id) === mark) marks.delete(id)
    else marks.set(id, mark)
    try {
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(marks)))
    } catch {
      persistent = false
    }
    if (review && !search.value.trim()) render()
    else update()
  }
  search.oninput = level.onchange = resetDraw
  const select = get('chapter') as HTMLSelectElement
  select.onchange = () => {
    location.hash = 'qa/' + select.value
  }
  host.onclick = (e) => {
    const a = (e.target as Element).closest('a')
    if (a?.hash === location.hash) {
      search.value = ''
      level.value = '0'
      resetDraw()
    }
  }
  render()
}
