import questions from './questions.json'
import { guide } from './guide'

export { questions }
export type Question = (typeof questions)[number]
export type Mark = 'review' | 'known'
export type Marks = Map<string, Mark>

export const chapters = [
  [
    'A',
    '位置伺服与采样',
    '分清参考、指令和测量，算出一个周期后该发给机械臂的角度。',
    'c_{k+1}=c_k+\\Delta t\\,v_k',
    '速度限幅后再积分。100 Hz 下，每拍 10 ms。',
  ],
  [
    'B',
    '路径与时间规划',
    '从路点生成平滑的参考，估算缩短运动时间的代价。',
    's(x)=10x^3-15x^4+6x^5',
    '归一化时间从 0 变到 1。固定路径时，参考峰值加速度与段时长的平方成反比。',
  ],
  [
    'C',
    '反馈与前馈',
    '区分运动中的滞后与停止后的偏差，判断应该调整哪一项。',
    'v=K(r-q)+k_f\\dot r',
    '准确前馈补偿理想恒速运动，比例反馈纠正残余误差。',
  ],
  [
    'D',
    '滑模与预测控制',
    '理解边界层的作用，判断预瞄、速度代价和平滑权重如何改变指令。',
    'T_{\\rm preview}=N\\Delta t',
    '预瞄只对已知的未来参考有效。默认 20 拍对应 200 ms。',
  ],
  [
    'E',
    '末端运动与雅可比',
    '从关节运动推到工具中心点，辨别位置、姿态和任务速度。',
    '\\dot p=J_p(q)\\dot q',
    '雅可比描述当前位形附近的瞬时映射，末端移动后需更新。',
  ],
  [
    'F',
    '奇异性与阻尼',
    '沿奇异方向观察速度放大，比较截断、固定阻尼和自适应阻尼。',
    'g(\\sigma)=\\frac{\\sigma}{\\sigma^2+\\lambda^2}',
    '正阻尼压低弱方向的速度，也会牺牲该方向的跟踪精度。',
  ],
  [
    'G',
    '冗余与关节约束',
    '区分零空间运动、限位权重和硬边界，理解 QP 的速度分配。',
    'N=I-J^+J',
    '精确伪逆下，沿零空间的运动不改变当前任务速度。裁剪后要重新检查。',
  ],
  [
    'H',
    '实验分析与排障',
    '结合误差、触限和时间轴定位跟踪问题，判断实验结论的适用范围。',
    'e_{\\rm RMS}=\\sqrt{\\frac1n\\sum_i e_i^2}',
    '按同一时间窗口比较相同量纲的误差。终值小不保证运动段跟得好。',
  ],
] as const

export const byId = new Map(questions.map((q) => [q.id, q]))
export const key = 'armpos.qa.v1'
export function readMarks(raw: string | null): Marks {
  const marks: Marks = new Map()
  try {
    for (const [id, mark] of Object.entries(JSON.parse(raw || '{}'))) {
      if (byId.has(id) && (mark === 'review' || mark === 'known'))
        marks.set(id, mark)
    }
  } catch {
    /* Ignore malformed local data. */
  }
  return marks
}

export function match(pool: Question[], query: string, level: number) {
  const terms = query.toLowerCase().trim().split(/\s+/)
  return pool.filter((q) => {
    if (level && q.level !== level) return false
    const chapter = chapters.find((c) => c[0] === q.id[0])!
    const words = [
      q.id,
      chapter[1],
      guide[q.method][0],
      q.method,
      q.title,
      q.answer,
      q.pitfall,
    ]
      .join(' ')
      .toLowerCase()
    return terms.every((term) => words.includes(term))
  })
}
