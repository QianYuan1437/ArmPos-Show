import { md } from './markdown'
import { guide } from './guide'
import { cart, joints, labTasks } from './engine'
import { experiments } from './experiments'

const pages = import.meta.glob('../../docs/theory/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>
export function lessonHTML(m: string) {
  const [task, others] = experiments[m]
  const isJoint = joints.includes(m)
  const menu = (ids: string[]) =>
    ids
      .map(
        (id) =>
          `<a href="#guide/${id}" class="${id === m ? 'active' : ''}">${guide[id][0]}</a>`,
      )
      .join('')
  const params = isJoint
    ? '关节目标 r 和关节测量 q 均以 rad 表示，e = r − q。'
    : '位置任务取世界系雅可比的前三行。位姿任务把旋转误差 Log(Rᵣ Rᵀ) 和世界系角速度纳入计算，并将角分量与雅可比对应行同乘姿态权重（默认 0.2 m/rad）。u 由参考速度加 K 倍任务误差得到。'
  const text = md.render(pages['../../docs/theory/' + m + '.md'])
  return `<div class="title"><a href="#guide" class="more">← 全部算法</a><span class="tag">${isJoint ? '关节空间' : '笛卡尔空间'} · ${m}</span></div>
 <div class="reader">
 <div class="contents card"><h3>关节空间</h3>${menu(joints)}<h3>笛卡尔空间</h3>${menu(cart)}</div>
 <div class="paper card">
 <div class="line actions"><button class="primary" id="tryPair">对比实验 · ${labTasks[task]} →</button><button id="tryOne">单独演练</button></div>
 <details><summary>符号与共同参数</summary><p>${params} v 是待积分的关节指令速度。每 10 ms 将其限制在速度、加速度和制动区间内，累加为绝对位置指令 c。伺服模型按一阶响应更新 q。</p><p>各算法独立设置增益和专用系数。伺服时间常数、速度比例和加速度上限由同场算法共享。下表为初始值。理论分析中的理想模型用于解释趋势，仿真还包含限幅与滞后。</p></details>
 ${text}
 <div class="pair"><p>${[m, ...others].map((id) => guide[id][0]).join(' · ')}</p><button class="primary" id="tryAgain">在同一轨迹上对比 →</button></div>
 <div class="links"><a href="#qa/method/${m}">相关运控问答 →</a> · <a href="https://github.com/QianYuan1437/ArmPos-Show/blob/main/armpos/control.py">Python 控制器 ↗</a> · <a href="https://github.com/QianYuan1437/ArmPos-Show/blob/main/site/src/engine.ts">浏览器实现 ↗</a></div>
 </div></div>`
}
