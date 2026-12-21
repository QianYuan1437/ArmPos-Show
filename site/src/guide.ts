export const guide: Record<string, [string, string, string]> = {
  p: [
    '比例反馈 P',
    String.raw`v=K e`,
    '位置误差越大，指令变化越快。将增益调低，观察多轴正弦跟踪中的相位滞后。',
  ],
  pid: [
    '抗饱和 PID',
    String.raw`v=K e+K_i I+K_d D`,
    '误差微分经过低通滤波。饱和时冻结使饱和加剧的积分分量，适合观察阶跃后的恢复过程。',
  ],
  ff: [
    '速度前馈 + P',
    String.raw`v=k_f\dot r+K e`,
    '用参考速度补足匀速段所需的运动，再由位置误差修正偏差。对比 P 的 MoveJ 曲线。',
  ],
  lead: [
    '位置超前补偿',
    String.raw`v=\dot r+K(r+\beta k_\ell\dot r-c)`,
    '按一阶伺服时间常数估算超前量，反馈上一条位置指令 c。没有实测误差校正，可用偏置任务检查局限。',
  ],
  sliding: [
    '边界层滑模',
    String.raw`v=\dot r+\tfrac{K}{2}e+\eta\,\mathrm{sat}(e/\phi)`,
    '在大误差区增加固定幅值的纠偏，小误差区平滑切换。比较偏置扰动撤销后的误差。',
  ],
  mpc: [
    '预瞄 MPC',
    String.raw`\min_U \,\|Q-R\|^2+\rho\|U\|^2+\mu\|\Delta U\|^2`,
    '默认预瞄未来 20 个采样点，滚动求解无约束二次代价，首步再限幅。阶跃前可提前运动，增益越大速度惩罚越小。',
  ],
  transpose: [
    '雅可比转置',
    String.raw`v=\frac{\gamma J^\top u}{\max(\epsilon,\|J\|_F^2)}`,
    '用转置将任务空间修正映射到各关节，计算简单。不同方向的响应速度取决于机械臂位形。',
  ],
  pinv: [
    '伪逆分解速率',
    String.raw`v=J^+u`,
    '用奇异值分解求最小范数解。接近奇异位形时，弱方向上的小误差可能导致较大的关节速度。',
  ],
  dls: [
    '阻尼最小二乘 DLS',
    String.raw`v=J^\top(JJ^\top+\lambda^2 I)^{-1}u`,
    '在跟踪误差与关节速度之间折中。默认阻尼 λ = 0.025，适合作为笛卡尔轨迹的比较基线。',
  ],
  adaptive: [
    '自适应阻尼 DLS',
    String.raw`\lambda=\lambda_0+\lambda_a\max(0,1-(\sigma_{\min}/\sigma_0)^2)`,
    '最小奇异值越小，阻尼越强。使用近奇异起步任务，观察抑制弱方向速度放大时的跟踪代价。',
  ],
  weighted: [
    '加权最小二乘',
    String.raw`\min_v\,\|Jv-u\|^2+\lambda^2 v^\top Wv`,
    '越靠近关节限位，速度权重越高。该软惩罚可将运动分配给其他关节，硬边界由统一限幅器保证。',
  ],
  null: [
    '零空间姿态优化',
    String.raw`v=J^\#u+(I-J^+J)z`,
    '在阻尼主任务上叠加指向关节中位的零空间速度。可对比 Panda 同一路径下的肘部运动。',
  ],
  qp: [
    '约束二次规划 QP',
    String.raw`\min_{l\le v\le b}\,\|Jv-u\|^2+\lambda^2\|v-z\|^2`,
    '将位置制动、速度和加速度边界直接写入优化。某关节受限时，其余关节仍可协同减小误差。',
  ],
}
