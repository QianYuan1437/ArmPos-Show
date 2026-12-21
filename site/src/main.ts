import katex from 'katex'
import 'katex/dist/katex.min.css'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@fontsource-variable/noto-sans-sc'
import './style.css'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { Editor } from './editor'
import { dt } from './paths'
import { fields, parameters, type Tuning } from './tuning'
import {
  Color,
  Group,
  BufferGeometry,
  Line,
  LineDashedMaterial,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three'
import {
  defaults,
  timing,
  maxDuration,
  tasks,
  labTasks,
  cart,
  joints,
  isJoint,
  type Arm,
  type Task,
} from './engine'
import { RobotScene } from './robotScene'
import { guide } from './guide'
import { experiments } from './experiments'
import {
  compare,
  color,
  exportCSV,
  stats,
  unit,
  type Metric,
  type Runs,
} from './comparison'
import type benchmarkData from '../public/data/benchmark.json'

let rows: typeof benchmarkData | undefined

const el = (id: string) => document.getElementById(id)!
const sel = (id: string) => el(id) as HTMLSelectElement
const input = (id: string) => el(id) as HTMLInputElement
const options = (obj: Record<string, string>) =>
  Object.entries(obj)
    .map(([k, v]) => '<option value="' + k + '">' + v + '</option>')
    .join('')
const arm = () => sel('arm').value as Arm
const task = () => sel('task').value as Task
const fmt = (x: number) => x.toFixed(2)
const methods = (joint: boolean) => (joint ? joints : cart)
const cfg = { ...defaults }
let tuning: Tuning = {}
const end = () => runs[0].frames.length - 1
const editor = new Editor({
  scene: () => scene,
  pause: () => play(false),
  index: () => index,
  settings: () => ({ method: primary(), cfg, params: active().params }),
  refresh: (i, resume = false) => {
    play(false)
    index = at = i
    rebuild(false)
    play(resume)
  },
})
const taskKeys = Object.keys(labTasks) as Task[]
let scene: RobotScene | undefined
let currentArm = '',
  version = 0
let runs: Runs = []
let multi = false
let selected: string[] = []
const metric = () => sel('metric').value as Metric
function fill(control: HTMLInputElement) {
  control.style.setProperty(
    '--pct',
    (100 * (+control.value - Number(control.min))) /
      (Number(control.max) - Number(control.min)) +
      '%',
  )
}
const primary = () => sel('method').value
const active = () => runs.find((r) => r.method === primary())!
const trails = new Group()
const points = new Group()
const pointGeometry = new SphereGeometry(0.012, 18, 12)
const pointMaterial = new MeshBasicMaterial({
  color: 0xffc571,
  depthTest: false,
  fog: false,
})
let index = 0,
  playing = false,
  at = 0,
  last = 0
const refLine = new Line(
  new BufferGeometry(),
  new LineDashedMaterial({
    color: 0xc5e8ee,
    fog: false,
    dashSize: 0.012,
    gapSize: 0.004,
    depthTest: false,
  }),
)
const dot = new Mesh(
  new SphereGeometry(0.009),
  new MeshBasicMaterial({ color: 0xc5e8ee, depthTest: false }),
)
refLine.renderOrder = 2

dot.renderOrder = 4

async function showModel() {
  if (currentArm === arm()) return
  const stamp = ++version
  currentArm = arm()
  scene?.dispose()
  scene = undefined
  el('loading').hidden = false
  el('loading').textContent = '加载机械臂模型…'
  try {
    const next = await RobotScene.create(el('viewer'), {
      dark: true,
      assetsUrl: './models/' + currentArm + '/',
    })
    if (stamp !== version) {
      next.dispose()
      return
    }
    scene = next
    editor.attach(next)
    next.scene.add(refLine, trails, dot, points)
    el('loading').hidden = true
    camera()
    render(index)
  } catch (e) {
    if (stamp !== version) return
    currentArm = ''
    el('loading').textContent =
      '三维视图不可用，请检查网络及 WebGL 2。仍可查看下方数据。'
    console.error(e)
  }
}
function camera() {
  if (!scene) return
  scene.resetCamera()
  if (task() === 'singular') {
    scene.orbit.target.set(0.16, 0, 0.63)
    scene.camera.position.set(1.88, -1.9, 1.1)
  } else if (innerWidth < 760) {
    scene.camera.position.set(1.65, -1.58, 1.05)
  }
  scene.orbit.update()
}

function setSpace(joint: boolean, t?: Task, m?: string) {
  sel('task').innerHTML = options(
    Object.fromEntries(
      taskKeys.filter((x) => isJoint(x) === joint).map((x) => [x, labTasks[x]]),
    ),
  )
  sel('method').innerHTML = options(
    Object.fromEntries(methods(joint).map((x) => [x, guide[x][0]])),
  )
  sel('task').value = t ?? (joint ? 'movej' : 'eight')
  sel('method').value = m ?? (joint ? 'ff' : 'dls')
  selected = [primary(), ...experiments[primary()][1]]
  el('joint').classList.toggle('active', joint)
  el('cart').classList.toggle('active', !joint)
}

function mode(enabled: boolean) {
  multi = enabled
  el('single').classList.toggle('active', !multi)
  el('multi').classList.toggle('active', multi)
  el('multiPanel').hidden = !multi
  el('singlePanel').hidden = multi
  if (!selected.includes(primary()))
    selected = [primary(), ...experiments[primary()][1]]
}

function choices() {
  if (!multi) return
  sel('tuneChoice').innerHTML = options(
    Object.fromEntries(selected.map((m) => [m, guide[m][0]])),
  )
  const available = methods(isJoint(task()))
  el('all').textContent =
    available.length === selected.length ? '仅保留当前' : '全选'
  el('choices').innerHTML = available
    .map(
      (m) =>
        `<label><input type="checkbox" value="${m}" style="accent-color:${color(m)}" ${selected.includes(m) ? 'checked' : ''} ${selected.length === 1 && selected[0] === m ? 'disabled' : ''}>${guide[m][0]}</label>`,
    )
    .join('')
}
el('choices').onchange = (e) => {
  const box = e.target as HTMLInputElement
  selected = box.checked
    ? [...selected, box.value]
    : selected.filter((m) => m !== box.value)
  if (!selected.includes(primary())) sel('method').value = selected[0]
  rebuild(false)
  el('choices')
    .querySelector<HTMLInputElement>('input[value="' + box.value + '"]')
    ?.focus({ preventScroll: true })
}
el('all').onclick = () => {
  const ids = methods(isJoint(task()))
  selected = ids.length === selected.length ? [primary()] : ids.slice()
  rebuild(false)
}
el('multi').onclick = () => {
  mode(true)
  rebuild(false)
}
el('single').onclick = () => {
  mode(false)
  rebuild(false)
}

sel('tuneChoice').onchange = () => focusRun(sel('tuneChoice').value)
function focusRun(m: string) {
  paintCursor = undefined
  if (multi) sel('tuneChoice').value = m
  sel('method').value = m
  tune(m)
  el('note').textContent = guide[m][2]
  const read = el('read') as HTMLAnchorElement
  read.href = '#guide/' + m
  read.textContent = guide[m][0] + ' · 推导与参数 →'
  el('activeName').innerHTML =
    `<i style="border-color:${color(m)}"></i>${guide[m][0]}`
  trails.children.forEach(
    (path) => (path.renderOrder = path.name === m ? 3 : 1),
  )
  document.querySelectorAll<HTMLElement>('[data-run]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.run === m))
  })
  render(index)
}
const precise = (n: number) => (n > 0 && n < 0.0005 ? '<0.001' : n.toFixed(3))

function summary() {
  const key = metric()
  el('unit').textContent = unit(key, task())
  el('series').innerHTML = runs
    .map(
      (r) =>
        `<button data-run="${r.method}" style="--trace:${r.color}">${guide[r.method][0]}</button>`,
    )
    .join('')
  el('summary').innerHTML =
    `<table><thead><tr><th>算法</th><th>当前</th><th>RMS</th><th>峰值</th><th>终值</th><th>触限占比</th></tr></thead><tbody>${runs
      .map((r) => {
        const a = stats(r.values[key])
        return `<tr><td><button class="link" data-run="${r.method}" style="color:${r.color}">${guide[r.method][0]}</button></td><td id="value-${r.method}"></td><td>${precise(a.rms)}</td><td>${precise(a.peak)}</td><td>${precise(a.final)}</td><td>${r.limited.toFixed(1)}%</td></tr>`
      })
      .join('')}</tbody></table>`
  document
    .querySelectorAll<HTMLButtonElement>('[data-run]')
    .forEach((btn) => (btn.onclick = () => focusRun(btn.dataset.run!)))
  const messages = []
  if (input('log').checked)
    messages.push(
      '对数轴底线为 0.001，小于此值的点贴底显示。表格与 CSV 按原始数据计算。',
    )
  if (runs.length > 1)
    messages.push('点击算法名切换三维机械臂，所有轨迹共用时间轴。')
  if (key === 'speed' || key === 'accel')
    messages.push('每拍取各关节指令的最大绝对值。')
  const predictive = runs.find((r) => r.method === 'mpc')
  if (predictive)
    messages.push(
      'MPC 预瞄 ' +
        predictive.params.horizon * 10 +
        ' ms，可在目标跳变前动作。',
    )
  if (task() === 'drag' || task() === 'path')
    messages.push('远端目标可能不可达，请结合终值判断。')
  if (
    task() === 'step' &&
    runs.some((r) => r.method === 'ff') &&
    runs.some((r) => r.method === 'p')
  )
    messages.push('阶跃参考速度为零，相同增益下 P 和前馈曲线重合。')
  el('caveat').textContent = messages.join('')
  focusRun(primary())
}
sel('metric').onchange = input('log').onchange = summary

const duration = input('duration')
duration.step = String(dt)
duration.max = String(maxDuration)
const extend = el('extend') as HTMLButtonElement
const autoDuration = el('autoDuration') as HTMLButtonElement

function syncDuration(trajectory: ReturnType<Editor['references']>) {
  const { minimum, natural, last } = timing(task(), trajectory, cfg.duration)
  duration.min = fmt(minimum * dt)
  duration.value = fmt(last * dt)
  duration.removeAttribute('aria-invalid')
  extend.disabled = last * dt >= maxDuration
  autoDuration.disabled = cfg.duration === undefined
  autoDuration.title = '按轨迹自动设置为 ' + fmt(natural * dt) + ' 秒'
  const motion =
    task() === 'step'
      ? '阶跃时刻'
      : task() === 'drag'
        ? '录制与收尾'
        : '参考运动'
  el('durationNote').textContent =
    `${motion} ${fmt(minimum * dt)} s · 终点保持 ${fmt((last - minimum) * dt)} s`
}

function setDuration(seconds?: number) {
  cfg.duration = seconds
  rebuild(false)
  // A completed run can continue from the old end, without rewinding the playhead.
  play(playing && index < end())
}

duration.onchange = () => {
  if (!duration.validity.valid) {
    autoDuration.disabled = false
    duration.setAttribute('aria-invalid', 'true')
    el('durationNote').textContent =
      `请输入 ${duration.min} 至 ${maxDuration} 秒，精度 0.01 秒。当前仍运行 ${fmt(end() * dt)} 秒。`
    return
  }
  setDuration(duration.valueAsNumber)
}
duration.onkeydown = (e) => {
  if (e.key === 'Escape') {
    syncDuration(editor.references(arm(), task()))
    duration.blur()
  } else if (e.key === 'Enter') duration.blur()
}
extend.onclick = () => setDuration(Math.min(maxDuration, end() * dt + 5))
autoDuration.onclick = () => setDuration()

function trailGeometry(run: Runs[number]) {
  return new LineGeometry().setPositions(run.frames.flatMap((f) => f.p))
}

// One controller's gains cannot affect the shared reference or the other runs.
function retune(method: string) {
  const i = runs.findIndex((r) => r.method === method)
  if (i < 0) return
  const [run] = compare(
    arm(),
    task(),
    [method],
    cfg,
    tuning,
    editor.references(arm(), task()),
  )
  runs[i] = run
  const line = trails.getObjectByName(method) as Line2
  line.geometry.dispose()
  line.geometry = trailGeometry(run)
  summary()
}

function rebuild(reset = true) {
  if (reset) {
    index = 0
    at = 0
    play(false)
  }
  choices()
  const trajectory = editor.references(arm(), task())
  runs = compare(
    arm(),
    task(),
    multi ? selected : [primary()],
    cfg,
    tuning,
    trajectory,
  )
  index = Math.min(index, end())
  at = Math.min(at, end())
  input('time').max = String(end())
  syncDuration(trajectory)
  editor.syncScene()
  const mode =
    task() === 'drag' ? 'dragMode' : trajectory ? 'customMode' : 'preset'
  for (const id of ['dragMode', 'customMode', 'preset'])
    el(id).classList.toggle('active', id === mode)
  el('compare').hidden = !!trajectory
  const frames = active().frames
  const pose = task() === 'pose'
  sel('metric').querySelector<HTMLOptionElement>(
    'option[value="angle"]',
  )!.disabled = !pose
  if (!pose && metric() === 'angle') sel('metric').value = 'error'
  el('model').textContent = sel('arm').selectedOptions[0].textContent
  points.clear()
  if (task() === 'path' || task() === 'jointPath') {
    for (const i of editor.arrivals()) {
      const marker = new Mesh(pointGeometry, pointMaterial)
      marker.position.fromArray(frames[i].target)
      marker.renderOrder = 5
      points.add(marker)
    }
  }
  refLine.geometry.dispose()
  refLine.geometry = new BufferGeometry().setFromPoints(
    frames.map((f) => new Vector3(...f.target)),
  )
  refLine.computeLineDistances()
  refLine.visible = task() !== 'step'
  for (const child of trails.children) {
    const line = child as Line2
    line.geometry.dispose()
    line.material.dispose()
  }
  trails.clear()
  for (const run of runs) {
    const geometry = trailGeometry(run)
    const line = new Line2(
      geometry,
      new LineMaterial({
        color: run.color,
        linewidth: 2.5,
        depthTest: false,
        fog: false,
      }),
    )
    line.material.color.lerp(new Color(0xffffff), 0.28)
    line.name = run.method
    trails.add(line)
  }
  if (reset) camera()
  summary()
  void showModel()
}
function render(i: number) {
  index = i
  const f = active().frames[i]
  scene?.setQ(f.q)
  dot.position.set(f.target[0], f.target[1], f.target[2])
  for (const path of trails.children) (path as Line2).geometry.instanceCount = i
  el('xyz').textContent =
    'TCP  ' + f.p.map((x) => (1000 * x).toFixed(1)).join(' / ') + ' mm'
  for (const r of runs)
    el('value-' + r.method).textContent = precise(r.values[metric()][i])
  input('time').value = String(i)
  fill(input('time'))
  el('stamp').textContent = fmt(f.t) + ' / ' + fmt(end() * dt) + ' s'
  draw()
}
const plot = el('plot') as HTMLCanvasElement
// The curves are static until a run, metric, selection or canvas size changes.
// Cache them separately so playback only repaints the cursor and current values.
const background = document.createElement('canvas')
let paintCursor: (() => void) | undefined
function draw() {
  const w = plot.clientWidth,
    h = plot.clientHeight
  if (!w || !runs.length) return
  const d = Math.min(devicePixelRatio, 2)
  if (
    !paintCursor ||
    plot.width !== Math.round(w * d) ||
    plot.height !== Math.round(h * d)
  ) {
    plot.width = background.width = Math.round(w * d)
    plot.height = background.height = Math.round(h * d)
    paintCursor = drawCurves(w, h, d)
  }
  paintCursor()
}
function drawCurves(w: number, h: number, d: number) {
  const ctx = background.getContext('2d')!
  ctx.setTransform(d, 0, 0, d, 0, 0)
  const lines = runs
    .map((r) => ({ ...r, y: r.values[metric()] }))
    .sort(
      (a, b) => Number(a.method === primary()) - Number(b.method === primary()),
    )
  const peak = Math.max(0.001, ...lines.map((r) => Math.max(...r.y)))
  const x = (i: number) => 47 + ((w - 62) * i) / end()
  const log = input('log').checked
  const top = Math.max(-2, Math.ceil(Math.log10(peak)))
  const ratio = (v: number) =>
    log ? (Math.log10(Math.max(0.001, v)) + 3) / (top + 3) : v / peak
  const y = (v: number) => h - 23 - (h - 39) * ratio(v)
  const ticks = log
    ? Array.from({ length: top + 4 }, (_, i) => 10 ** (i - 3))
    : [0, peak / 2, peak]
  ctx.font = '11px "Geist Mono Variable", monospace'
  ctx.fillStyle = '#607178'
  ctx.textAlign = 'right'
  for (const v of ticks) {
    ctx.fillText(
      log
        ? String(v)
        : v === 0
          ? '0'
          : peak < 0.1
            ? v.toFixed(3)
            : peak > 999
              ? v.toFixed(0)
              : fmt(v),
      40,
      y(v) + 3,
    )
    ctx.fillStyle = '#e4eaed'
    ctx.fillRect(47, y(v), w - 62, 1)
    ctx.fillStyle = '#607178'
  }
  const divisions = w < 420 ? 3 : 5
  for (let i = 0; i <= divisions; i++) {
    const sample = (i * end()) / divisions
    ctx.textAlign = i === divisions ? 'right' : 'center'
    ctx.fillText(+fmt(sample * dt) + 's', x(sample), h - 5)
  }

  for (const line of lines) {
    const focused = line.method === primary()
    ctx.beginPath()
    line.y.forEach((value, i) => ctx.lineTo(x(i), y(value)))
    ctx.strokeStyle = line.color
    ctx.lineWidth = focused ? 2.4 : 1.7
    ctx.setLineDash(focused ? [] : [5, 3])
    ctx.stroke()
  }
  const cursor = plot.getContext('2d')!
  cursor.setTransform(d, 0, 0, d, 0, 0)
  return () => {
    cursor.clearRect(0, 0, w, h)
    cursor.drawImage(background, 0, 0, w, h)
    cursor.fillStyle = '#697d99'
    cursor.fillRect(x(index), 12, 1, h - 35)
    for (const line of lines) {
      cursor.fillStyle = line.color
      cursor.beginPath()
      cursor.arc(
        x(index),
        y(line.y[index]),
        line.method === primary() ? 4 : 3,
        0,
        Math.PI * 2,
      )
      cursor.fill()
    }
  }
}
new ResizeObserver(draw).observe(plot)
function play(go: boolean) {
  playing = go
  last = performance.now()
  el('play').textContent = go
    ? 'Ⅱ 暂停'
    : runs.length && index === end()
      ? '▶ 重播'
      : '▶ 播放'
}
function seek(i: number) {
  at = i
  render(i)
  play(false)
}
function tick(now: number) {
  editor.tick(Math.max(0, now - last) / 1000)
  if (playing) {
    at = Math.min(
      end(),
      at +
        (Math.max(0, now - last) * parseFloat(sel('rate').value)) / (1000 * dt),
    )
    if (Math.floor(at) !== index) render(Math.floor(at))
    if (at === end()) play(false)
  }
  last = now
  requestAnimationFrame(tick)
}
el('play').onclick = () => {
  if (index === end()) seek(0)
  play(!playing)
}
el('rewind').onclick = () => seek(0)
input('time').oninput = () => seek(+input('time').value)
plot.onclick = (e) =>
  seek(
    Math.max(
      0,
      Math.min(
        end(),
        Math.round(((e.offsetX - 47) / (plot.clientWidth - 62)) * end()),
      ),
    ),
  )
el('camera').onclick = camera
function chooseTask(t: Task) {
  if (isJoint(t) !== isJoint(task())) setSpace(isJoint(t))
  sel('task').value = t
  rebuild()
}
el('dragMode').onclick = () => chooseTask('drag')
el('customMode').onclick = () =>
  chooseTask(isJoint(task()) ? 'jointPath' : 'path')
el('preset').onclick = () => chooseTask(isJoint(task()) ? 'movej' : 'eight')
for (const id of ['arm', 'task']) el(id).onchange = () => rebuild()
sel('method').onchange = () => {
  selected = [primary(), ...experiments[primary()][1]]
  rebuild()
}
for (const id of ['joint', 'cart'])
  el(id).onclick = () => {
    setSpace(id === 'joint')
    rebuild()
  }

// For long runs preview the number while dragging, then solve on release.
function bindRange(
  control: HTMLInputElement,
  preview: () => void,
  commit: () => void,
) {
  let dragging = false
  let pending = false
  control.onpointerdown = () => {
    dragging = true
  }
  control.onpointerup = control.onpointercancel = () => {
    dragging = false
  }
  control.oninput = () => {
    preview()
    pending = dragging && end() * dt > 15
    if (!pending) commit()
  }
  control.onchange = () => {
    dragging = false
    if (pending) commit()
    pending = false
  }
}

let tunerKey = ''
function tune(m: string) {
  const key = m + '-' + task()
  if (tunerKey === key) return
  tunerKey = key
  el('tuneTitle').textContent = guide[m][0]
  el('formula').innerHTML = katex.renderToString(guide[m][1])
  const host = el('tuners')
  host.replaceChildren()
  const params = parameters(m, cfg.gain, tuning[m])
  for (const [id, [name, , min, max, step, unit]] of Object.entries(
    fields[m],
  )) {
    if (id === 'pose' && task() !== 'pose') continue
    const label = document.createElement('label')
    label.innerHTML = `${name}<output></output><input type="range" data-key="${id}" aria-label="${name}" min="${min}" max="${max}" step="${step}" value="${params[id]}">`
    const control = label.querySelector('input')!
    const update = () => {
      fill(control)
      label.querySelector('output')!.textContent =
        control.value + (unit ? ' ' + unit : '')
    }
    bindRange(control, update, () => {
      tuning[m] = { ...tuning[m], [id]: +control.value }
      retune(m)
    })
    update()
    host.append(label)
  }
}
el('resetMethod').onclick = () => {
  delete tuning[primary()]
  tunerKey = ''
  retune(primary())
}
function sliders() {
  el('sliders').innerHTML = ''
  for (const [id, name, min, max, step, factor, unit] of [
    ['lag', '伺服时间常数', 10, 120, 5, 1000, 'ms'],
    ['speed', '关节速度上限', 10, 100, 5, 100, '%'],
    ['accel', '指令加速度上限', 2, 24, 1, 1, 'rad/s²'],
  ] as const) {
    const label = document.createElement('label')
    const v = Math.round(cfg[id] * factor)
    label.innerHTML =
      name +
      '<output>' +
      v +
      ' ' +
      unit +
      '</output><input type="range" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" value="' +
      v +
      '">'
    const range = label.querySelector('input')!
    fill(range)
    bindRange(
      range,
      () => {
        fill(range)
        label.querySelector('output')!.textContent = range.value + ' ' + unit
      },
      () => {
        cfg[id] = +range.value / factor
        rebuild(false)
      },
    )
    el('sliders').appendChild(label)
  }
}
el('reset').onclick = () => {
  tuning = {}
  tunerKey = ''
  Object.assign(cfg, defaults)
  sliders()
  rebuild()
}
el('export').onclick = () => {
  const csv = exportCSV(runs, arm(), task(), cfg)
  const a = document.createElement('a')
  a.download =
    [arm(), task(), runs.map((r) => r.method).join('-')].join('-') + '.csv'
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function demo(m: string, t: Task, a: Arm, compareAll = false) {
  sel('arm').value = a
  setSpace(isJoint(t), t, m)
  mode(compareAll)
  sel('metric').value = 'error'
  tuning = {}
  tunerKey = ''
  Object.assign(cfg, defaults)
  sliders()
  input('log').checked = false
  if (!compareAll) location.hash = 'lab'
  rebuild()
}
function handbook() {
  for (const joint of [true, false]) {
    const title = document.createElement('h2')
    title.textContent = joint ? '关节空间 · 6 种' : '笛卡尔空间 · 7 种'
    const group = document.createElement('div')
    group.className = 'articles'
    for (const m of methods(joint)) {
      const [name, math, desc] = guide[m]
      const article = document.createElement('article')
      article.className = 'card'
      article.innerHTML =
        '<h3>' +
        name +
        '</h3><div class="equation">' +
        katex.renderToString(math, { displayMode: true }) +
        '</div><p>' +
        desc +
        '</p><div class="line"><a class="more" href="#guide/' +
        m +
        '">推导与参数 →</a><button class="link">单独演练</button></div>'
      article.querySelector('button')!.onclick = () =>
        demo(m, experiments[m][0], arm())
      group.appendChild(article)
    }
    el('chapters').append(title, group)
  }
}
async function benchmark() {
  if (!rows) {
    el('detail').textContent = '正在读取基准结果…'
    try {
      const response = await fetch('./data/benchmark.json')
      if (!response.ok) throw Error(String(response.status))
      rows = (await response.json()) as typeof benchmarkData
    } catch {
      el('detail').textContent = '无法加载基准结果，请检查网络后重新选择任务。'
      return
    }
  }
  const a = sel('bArm').value as Arm,
    t = sel('bTask').value as Task
  const subset = rows
    .filter((r) => r.robot === a && r.task === t)
    .sort((a, b) => a.rms - b.rms)
  const unit = subset[0].unit
  el('thead').innerHTML =
    '<tr><th>控制算法</th><th>RMS / ' +
    unit +
    '</th><th>峰值 / ' +
    unit +
    '</th><th>终值 / ' +
    unit +
    '</th>' +
    (t === 'pose' ? '<th>姿态 RMS / °</th>' : '') +
    '<th>最高速度 / rad·s⁻¹</th><th>触限占比</th></tr>'
  el('rows').innerHTML = ''
  for (const r of subset) {
    const tr = document.createElement('tr')
    tr.innerHTML =
      '<td><button class="link">' +
      guide[r.method][0] +
      '</button></td><td style="--size:' +
      (100 * r.rms) / subset.at(-1)!.rms +
      '%">' +
      r.rms.toFixed(3) +
      '</td><td>' +
      fmt(r.peak) +
      '</td><td>' +
      fmt(r.final) +
      '</td>' +
      (t === 'pose' ? '<td>' + fmt(r.rotation_deg) + '</td>' : '') +
      '<td>' +
      fmt(r.vmax) +
      '</td><td>' +
      r.limited_pct.toFixed(1) +
      '%</td>'
    tr.querySelector('button')!.onclick = () => demo(r.method, t, a)
    el('rows').appendChild(tr)
  }
  el('detail').textContent =
    '采样周期 10 ms，伺服时间常数 35 ms，指令速度上限为关节标称值的 65%，加速度上限 12 rad/s²。触限占比统计任意关节到达速度、制动或加速度边界的周期。' +
    (isJoint(t)
      ? '关节误差取所有轴的欧氏范数。MPC 可预览未来 200 ms，因此会在阶跃发生前动作。'
      : '位置误差取工具中心点与目标的欧氏距离。')
}
sel('bArm').innerHTML = sel('arm').innerHTML
sel('bTask').innerHTML = options(tasks)
sel('bArm').onchange = sel('bTask').onchange = benchmark
async function route() {
  const hash = location.hash.slice(1)
  const id = hash.split('/')[1]
  const detail = hash.startsWith('guide/') && Object.hasOwn(experiments, id)
  const isQA = hash === 'qa' || hash.startsWith('qa/')
  const page = isQA
    ? 'qa'
    : detail
      ? 'lesson'
      : ['guide', 'bench'].includes(hash)
        ? hash
        : 'lab'
  for (const section of ['lab', 'guide', 'bench', 'lesson', 'qa'])
    el(section).hidden = section !== page
  document
    .querySelectorAll('nav a')
    .forEach((a) =>
      a.classList.toggle(
        'active',
        a.getAttribute('href') === '#' + (detail ? 'guide' : page),
      ),
    )
  if (page !== 'lab') play(false)
  if (hash.startsWith('compare/') && Object.hasOwn(experiments, id)) {
    const model =
      id === 'pinv'
        ? 'sr3'
        : id === 'weighted' || id === 'null'
          ? 'panda'
          : arm()
    demo(id, experiments[id][0], model, true)
  }
  if (isQA) {
    el('qa').textContent = '正在加载运控问答…'
    const { showQA } = await import('./qa')
    if (location.hash !== '#' + hash) return
    showQA(el('qa'), hash.split('/').slice(1))
  }
  if (detail) {
    el('lesson').textContent = '正在加载推导…'
    const { lessonHTML } = await import('./lesson')
    if (location.hash !== '#' + hash) return
    el('lesson').innerHTML = lessonHTML(id)
    const [t] = experiments[id]
    el('tryOne').onclick = () => demo(id, t, arm())
    el('tryPair').onclick = el('tryAgain').onclick = () => {
      location.hash = 'compare/' + id
    }
  }
  if (page === 'bench') {
    sel('bArm').value = arm()
    sel('bTask').value =
      task() in tasks ? task() : isJoint(task()) ? 'movej' : 'eight'
    benchmark()
  }
  if (['lab/drag', 'lab/path', 'lab/jointPath'].includes(hash))
    chooseTask(id as Task)
  if (page === 'lab' && !runs.length) rebuild()
  window.scrollTo(0, 0)
}
window.onhashchange = route
document.addEventListener('visibilitychange', () => {
  if (document.hidden) play(false)
})
setSpace(false)
sliders()
handbook()
route()
requestAnimationFrame(tick)
