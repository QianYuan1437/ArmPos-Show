import './style.css'
import {
  BufferGeometry,
  Line,
  LineDashedMaterial,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three'
import {
  simulate,
  defaults,
  tasks,
  cart,
  joints,
  isJoint,
  type Arm,
  type Task,
} from './engine'
import { RobotScene } from './robotScene'
import { guide } from './guide'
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
const taskKeys = Object.keys(tasks) as Task[]
let scene: RobotScene | undefined
let currentArm = '',
  version = 0
let frames: ReturnType<typeof simulate> = []
let index = 0,
  playing = false,
  at = 0,
  last = 0
const refLine = new Line(
  new BufferGeometry(),
  new LineDashedMaterial({
    color: 0x3057df,
    dashSize: 0.012,
    gapSize: 0.004,
    depthTest: false,
  }),
)
const trail = new Line(
  new BufferGeometry(),
  new LineBasicMaterial({ color: 0xf46a20, depthTest: false }),
)
const dot = new Mesh(
  new SphereGeometry(0.009),
  new MeshBasicMaterial({ color: 0x3057df, depthTest: false }),
)
refLine.renderOrder = 2
trail.renderOrder = 3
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
      assetsUrl: './models/' + currentArm + '/',
    })
    if (stamp !== version) {
      next.dispose()
      return
    }
    scene = next
    next.scene.add(refLine, trail, dot)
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
      taskKeys.filter((x) => isJoint(x) === joint).map((x) => [x, tasks[x]]),
    ),
  )
  sel('method').innerHTML = options(
    Object.fromEntries(methods(joint).map((x) => [x, guide[x][0]])),
  )
  sel('task').value = t ?? (joint ? 'movej' : 'eight')
  sel('method').value = m ?? (joint ? 'ff' : 'dls')
  el('joint').classList.toggle('active', joint)
  el('cart').classList.toggle('active', !joint)
}
function rebuild(reset = true) {
  const m = sel('method').value
  if (reset) {
    index = 0
    play(false)
    at = 0
  }
  frames = simulate(arm(), task(), m, cfg)
  el('note').textContent = guide[m][2]
  el('model').textContent = sel('arm').selectedOptions[0].textContent
  el('unit').textContent = isJoint(task()) ? 'mrad' : 'mm'
  const err = frames.map((f) => f.error)
  const rms = Math.sqrt(err.reduce((s, x) => s + x * x, 0) / err.length)
  const stats = [
    ['当前', '<span id="err"></span>'],
    ['全程 RMS', fmt(rms)],
    ['峰值', fmt(Math.max(...err))],
    ['触限占比', (frames.filter((f) => f.limited).length / 5).toFixed(1) + '%'],
  ]
  if (task() === 'pose') stats.push(['姿态误差', '<span id="angle"></span>'])
  el('stats').innerHTML = stats
    .map(([s, v]) => '<div>' + s + '<strong>' + v + '</strong></div>')
    .join('')
  for (const path of [refLine, trail]) {
    path.geometry.dispose()
    path.geometry = new BufferGeometry().setFromPoints(
      frames.map((f) => new Vector3(...(path === refLine ? f.target : f.p))),
    )
  }
  refLine.computeLineDistances()
  refLine.visible = task() !== 'step'
  if (reset) camera()
  render(reset ? 0 : index)
  void showModel()
}
function render(i: number) {
  index = i
  const f = frames[i]
  scene?.setQ(f.q)
  dot.position.set(f.target[0], f.target[1], f.target[2])
  trail.geometry.setDrawRange(0, i + 1)
  el('xyz').textContent =
    'TCP  ' + f.p.map((x) => (1000 * x).toFixed(1)).join(' / ') + ' mm'
  el('err').textContent = fmt(f.error)
  if (el('angle')) el('angle').textContent = fmt(f.angle) + '°'
  input('time').value = String(i)
  el('stamp').textContent = fmt(f.t) + ' / 5 s'
  draw()
}
const plot = el('plot') as HTMLCanvasElement
function draw() {
  const w = plot.clientWidth,
    h = plot.clientHeight
  if (!w || !frames.length) return
  const d = Math.min(devicePixelRatio, 2)
  if (plot.width !== Math.round(w * d) || plot.height !== Math.round(h * d)) {
    plot.width = Math.round(w * d)
    plot.height = Math.round(h * d)
  }
  const ctx = plot.getContext('2d')!
  ctx.setTransform(d, 0, 0, d, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const peak = Math.max(0.01, ...frames.map((f) => f.error))
  const x = (i: number) => 47 + ((w - 62) * i) / 500
  const y = (v: number) => h - 23 - ((h - 39) * v) / peak
  ctx.font = '11px Consolas, monospace'
  ctx.fillStyle = '#667893'
  ctx.textAlign = 'right'
  for (const v of [0, peak / 2, peak]) {
    ctx.fillText(v === 0 ? '0' : fmt(v), 40, y(v) + 3)
    ctx.fillStyle = '#e7ecf4'
    ctx.fillRect(47, y(v), w - 62, 1)
    ctx.fillStyle = '#667893'
  }
  ctx.textAlign = 'center'
  for (let i = 0; i <= 5; i++) ctx.fillText(i + 's', x(i * 100), h - 5)
  ctx.beginPath()
  frames.forEach((f, i) => ctx.lineTo(x(i), y(f.error)))
  ctx.strokeStyle = '#3057df'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.lineTo(x(500), y(0))
  ctx.lineTo(x(0), y(0))
  ctx.fillStyle = '#3057df12'
  ctx.fill()
  ctx.fillStyle = '#f26b27'
  ctx.fillRect(x(index), 12, 1, h - 35)
  ctx.beginPath()
  ctx.arc(x(index), y(frames[index].error), 4, 0, Math.PI * 2)
  ctx.fill()
}
new ResizeObserver(draw).observe(plot)
function play(go: boolean) {
  playing = go
  last = performance.now()
  el('play').textContent = go ? 'Ⅱ 暂停' : index === 500 ? '▶ 重播' : '▶ 播放'
}
function seek(i: number) {
  at = i
  render(i)
  play(false)
}
function tick(now: number) {
  if (playing) {
    at = Math.min(
      500,
      at + (Math.max(0, now - last) * parseFloat(sel('rate').value)) / 10,
    )
    if (Math.floor(at) !== index) render(Math.floor(at))
    if (at === 500) play(false)
  }
  last = now
  requestAnimationFrame(tick)
}
el('play').onclick = () => {
  if (index === 500) seek(0)
  play(!playing)
}
el('rewind').onclick = () => seek(0)
input('time').oninput = () => seek(+input('time').value)
plot.onclick = (e) =>
  seek(
    Math.max(
      0,
      Math.min(
        500,
        Math.round(((e.offsetX - 47) / (plot.clientWidth - 62)) * 500),
      ),
    ),
  )
el('camera').onclick = camera
for (const id of ['arm', 'task', 'method']) el(id).onchange = () => rebuild()
for (const id of ['joint', 'cart'])
  el(id).onclick = () => {
    setSpace(id === 'joint')
    rebuild()
  }

function sliders() {
  el('sliders').innerHTML = ''
  for (const [id, name, min, max, step, factor, unit] of [
    ['gain', '控制增益', 1, 20, 1, 1, ''],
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
    range.oninput = () => {
      cfg[id] = +range.value / factor
      label.querySelector('output')!.textContent = range.value + ' ' + unit
      rebuild(false)
    }
    el('sliders').appendChild(label)
  }
}
el('reset').onclick = () => {
  Object.assign(cfg, defaults)
  sliders()
  rebuild()
}
el('export').onclick = () => {
  const names = (p: string) => frames[0].q.map((_, i) => p + (i + 1))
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
    'error_' + el('unit').textContent,
    'angle_deg',
    'limited',
  ]
  const csv = [
    header,
    ...frames.map((f) => [
      f.t,
      ...f.q,
      ...f.cmd,
      ...f.p,
      ...f.target,
      f.error,
      f.angle,
      +f.limited,
    ]),
  ]
    .map((r) => r.join(','))
    .join('\n')
  const a = document.createElement('a')
  a.download = [arm(), task(), sel('method').value].join('-') + '.csv'
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function demo(m: string, t: Task, a: Arm) {
  sel('arm').value = a
  setSpace(isJoint(t), t, m)
  Object.assign(cfg, defaults)
  sliders()
  location.hash = 'lab'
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
        '</h3><code>' +
        math +
        '</code><p>' +
        desc +
        '</p><button class="link">演练此方法 →</button>'
      article.querySelector('button')!.onclick = () =>
        demo(
          m,
          joint
            ? m === 'mpc'
              ? 'step'
              : 'bias'
            : m === 'adaptive'
              ? 'singular'
              : 'eight',
          arm(),
        )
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
function route() {
  const page = ['guide', 'bench'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'lab'
  for (const id of ['lab', 'guide', 'bench']) el(id).hidden = id !== page
  document
    .querySelectorAll('nav a')
    .forEach((a) =>
      a.classList.toggle('active', a.getAttribute('href') === '#' + page),
    )
  if (page !== 'lab') play(false)
  if (page === 'bench') {
    sel('bArm').value = arm()
    sel('bTask').value = task()
    benchmark()
  }
  if (page === 'lab' && !frames.length) rebuild()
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
