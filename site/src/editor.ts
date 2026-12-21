import { arms, stepper, type Arm, type Task, type Config } from './engine'
import { Kinematics, eye3, type Vec3 } from './kinematics'
import {
  dt,
  examplePath,
  follow,
  maxPoints,
  samplePath,
  type Path,
  type Ref,
} from './paths'
import { type Params } from './tuning'
import type { RobotScene } from './robotScene'

const byId = (id: string) => document.getElementById(id)!
const coords = (p: number[]) =>
  p.map((x) => (1000 * x).toFixed(1)).join(' / ') + ' mm'
const bounded = (p: Vec3) =>
  p.map((x) => Math.max(-1.5, Math.min(1.5, x))) as Vec3

export class Editor {
  private k = new Kinematics(arms.panda)
  private paths = new Map<string, Path>()
  private key = ''
  private selected = 0
  private task: Task = 'eight'
  private arm: Arm = 'panda'
  private goal: Vec3 = [0, 0, 0]
  private capture: Ref[] = []
  private live?: ReturnType<typeof stepper>
  private elapsed = 0
  private dragged = false
  private get path() {
    return this.paths.get(this.key)!
  }
  private get joint() {
    return this.task === 'jointPath'
  }
  private get editing() {
    return this.joint || this.task === 'path'
  }
  constructor(
    private app: {
      scene: () => RobotScene | undefined
      pause: () => void
      index: () => number
      refresh: (at: number, resume?: boolean) => void
      settings: () => { method: string; cfg: Config; params: Params }
    },
  ) {
    byId('clearDrag').onclick = () => {
      this.resetCapture()
      this.app.refresh(0)
    }
    byId('addPoint').onclick = () => {
      const points = structuredClone(this.path)
      const point = structuredClone(points[this.selected])
      const axis = this.joint ? 0 : 1
      point.value[axis] += point.value[axis] > 0 ? -0.08 : 0.08
      if (this.joint) point.value = this.k.clamp(point.value)
      points.splice(this.selected + 1, 0, point)
      this.commit(points, this.selected + 1)
    }
    byId('removePoint').onclick = () => {
      const points = this.path.filter((_, i) => i !== this.selected)
      this.commit(points, Math.min(this.selected, points.length - 1))
    }
    for (const [id, dir] of [
      ['earlier', -1],
      ['later', 1],
    ] as const) {
      byId(id).onclick = () => {
        const p = this.path.slice(),
          i = this.selected
        ;[p[i], p[i + dir]] = [p[i + dir], p[i]]
        this.commit(p, i + dir)
      }
    }
    byId('pathPlay').onclick = () => this.app.refresh(0, true)
    byId('pathReset').onclick = () =>
      this.commit(examplePath(this.k, this.joint), 0)
    byId('savePath').onclick = () => {
      const a = document.createElement('a')
      const payload = {
        version: 1,
        arm: this.arm,
        space: this.task,
        unit: this.joint ? 'rad' : 'm',
        points: this.path,
      }
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], {
          type: 'application/json',
        }),
      )
      a.download = this.key + '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    }
    const file = byId('filePath') as HTMLInputElement
    byId('loadPath').onclick = () => file.click()
    file.onchange = async () => {
      const f = file.files?.[0]
      file.value = ''
      if (!f) return
      try {
        if (f.size > 65536) throw Error('轨迹文件不能超过 64 KB')
        const data = JSON.parse(await f.text())
        if (
          data.version !== 1 ||
          data.arm !== this.arm ||
          data.space !== this.task ||
          data.unit !== (this.joint ? 'rad' : 'm')
        )
          throw Error('请选择当前机械臂和控制空间导出的 JSON')
        this.commit(data.points, 0)
      } catch {
        byId('pathError').textContent =
          '请检查 JSON 格式、文件大小、机械臂和控制空间。'
      }
    }
  }

  private resetCapture() {
    this.goal = this.k.fk(this.k.home).p
    this.capture = Array.from({ length: 101 }, () => ({
      target: this.goal.slice(),
      v: [0, 0, 0],
    }))
  }
  private commit(points: Path, index: number) {
    try {
      samplePath(this.k, this.joint, points)
    } catch (e) {
      this.panel()
      byId('pathError').textContent =
        e instanceof Error ? e.message : '请检查轨迹数据'
      this.syncScene()
      return
    }
    this.paths.set(this.key, points)
    this.selected = index
    this.panel()
    this.app.refresh(this.arrivals()[this.selected])
  }
  arrivals() {
    let step = 0
    return this.path.map((point) => (step += Math.round(point.seconds / dt)))
  }
  private panel() {
    byId('pathError').textContent = ''
    byId('editor').hidden = !this.editing
    byId('dragInfo').hidden = this.task !== 'drag'
    if (!this.editing) return
    const p = this.path[this.selected]
    byId('waypoints').innerHTML = ''
    this.path.forEach((_, i) => {
      const btn = document.createElement('button')
      btn.textContent = String(i + 1).padStart(2, '0')
      btn.classList.toggle('active', i === this.selected)
      btn.onclick = () => {
        this.selected = i
        this.panel()
        this.app.refresh(this.arrivals()[this.selected])
      }
      byId('waypoints').append(btn)
    })
    const factor = this.joint ? 180 / Math.PI : 1000
    byId('pointHelp').textContent = this.joint
      ? '输入关节角度（°），从初始位形依次到达各点。'
      : '拖动三维坐标轴或输入世界坐标（mm）。各路点平滑启停。'
    byId('pointValues').innerHTML = ''
    ;[...p.value, p.seconds].forEach((x, j) => {
      const duration = j === p.value.length
      const label = document.createElement('label')
      label.textContent = duration
        ? '段时长 (s)'
        : this.joint
          ? 'J' + (j + 1)
          : 'XYZ'[j]
      const input = document.createElement('input')
      input.type = 'number'
      input.step = '0.01'
      input.value = duration ? String(x) : (x * factor).toFixed(2)
      input.onchange = () => {
        const points = structuredClone(this.path)
        const v = input.valueAsNumber
        if (duration) points[this.selected].seconds = v
        else points[this.selected].value[j] = v / factor
        this.commit(points, this.selected)
      }
      label.append(input)
      byId('pointValues').append(label)
    })
    ;(byId('removePoint') as HTMLButtonElement).disabled = this.path.length <= 1
    ;(byId('addPoint') as HTMLButtonElement).disabled =
      this.path.length >= maxPoints
    ;(byId('earlier') as HTMLButtonElement).disabled = this.selected === 0
    ;(byId('later') as HTMLButtonElement).disabled =
      this.selected === this.path.length - 1
  }
  references(arm: Arm, task: Task) {
    const key = arm + '-' + task
    if (key !== this.key) {
      this.live = undefined
      this.dragged = false
      this.arm = arm
      this.task = task
      this.key = key
      this.selected = 0
      this.k = new Kinematics(arms[arm])
      if (this.editing && !this.paths.has(key))
        this.paths.set(key, examplePath(this.k, this.joint))
      if (task === 'drag') this.resetCapture()
      this.panel()
    }
    if (this.editing) return samplePath(this.k, this.joint, this.path)
    if (task === 'drag') return this.capture
  }
  syncScene() {
    const scene = this.app.scene()
    const on = this.task === 'path' || this.task === 'drag'
    scene?.setGizmoEnabled(on)
    byId('targetReadout').hidden = !on
    if (!on) return
    const p =
      this.task === 'path'
        ? (this.path[this.selected].value as Vec3)
        : this.goal
    scene?.setTarget({ p, R: eye3() })
    byId('targetReadout').textContent = '目标  ' + coords(p)
  }

  attach(scene: RobotScene) {
    this.syncScene()
    scene.onTargetChange(({ p }, moving) => {
      if (scene !== this.app.scene() || !['path', 'drag'].includes(this.task))
        return
      const target = bounded(p)
      if (!moving && !this.dragged) return
      if (moving && !this.dragged) this.app.pause()
      this.dragged = moving
      byId('targetReadout').textContent = '目标  ' + coords(target)
      if (this.task === 'path') {
        if (moving) {
          const inputs = byId('pointValues').querySelectorAll('input')
          target.forEach((x, i) => (inputs[i].value = (1000 * x).toFixed(2)))
        } else {
          const points = structuredClone(this.path)
          points[this.selected].value = target
          this.commit(points, this.selected)
        }
        return
      }
      this.goal = target
      if (moving && !this.live) {
        const { method, cfg, params } = this.app.settings()
        this.capture = this.capture.slice(0, this.app.index() + 1)
        if (this.capture.length >= 2401) this.capture = this.capture.slice(0, 1)
        this.live = stepper(
          this.k,
          'drag',
          method,
          cfg,
          this.k.home.slice(),
          params,
          [],
        )
        this.capture.forEach((ref, i) => this.live!(ref, i))
        this.elapsed = 0
        scene.setTrailEnabled(true)
      }
      if (!moving) this.finish()
    })
  }

  tick(seconds: number) {
    if (!this.live) return
    if (this.capture.length >= 2401) {
      byId('stamp').textContent = '24 s · 已录满'
      return
    }
    this.elapsed += Math.min(seconds, 0.1)
    const scene = this.app.scene()
    while (this.elapsed >= dt && this.capture.length < 2401) {
      const ref = follow(this.capture.at(-1)!, this.goal)
      const frame = this.live(ref, this.capture.length)
      this.capture.push(ref)
      this.elapsed -= dt
      scene?.setQ(frame.q)
      byId('xyz').textContent = 'TCP  ' + coords(frame.p)
      byId('stamp').textContent = frame.t.toFixed(2) + ' s'
    }
  }
  private finish() {
    if (!this.live) return
    this.live = undefined
    this.app.scene()?.setTrailEnabled(false)
    const at = this.capture.length - 1
    // Replay the release and settling segment through every selected controller.
    for (let i = 0; i < 850; i++) {
      const next = follow(this.capture.at(-1)!, this.goal)
      this.capture.push(next)
      if (
        i > 120 &&
        Math.hypot(...next.v) < 1e-5 &&
        Math.hypot(...next.target.map((x, j) => x - this.goal[j])) < 1e-5
      )
        break
    }
    this.app.refresh(at, true)
  }
}
