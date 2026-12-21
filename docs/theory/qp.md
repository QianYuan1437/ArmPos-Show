# 约束二次规划 QP

把下一拍可行的关节速度区间写进最小二乘问题，允许未触限的关节重新分担任务。

## 理论推导

设指令速度上限为 V，允许加速度为 A，前一拍速度为 $v_{k-1}$。对每一轴，将速度、加速度和剩余制动距离决定的速度区间取交集，得到下界 l 与上界 b。

```math
\begin{aligned}
l&=\max(-V,v_- - A\Delta t,-v_{\rm stop}^{-}),\\
b&=\min(V,v_- + A\Delta t,v_{\rm stop}^{+}).
\end{aligned}
```

若某方向还有距离 d，按最大减速度用 m 拍停下，要求 $m\Delta t\,v-A\Delta t^2 m(m-1)/2\le d$。程序据此求制动速度。区间从上拍指令位置推算。居中速度 z 则从实测位置 q 和关节中位 h 计算。

```math
\begin{aligned}
z&=k_h(h-q),\quad u=\dot x_r+Ke,\\
\min_{l\le v\le b}\ &\tfrac12\|Jv-u\|^2+\tfrac{\lambda^2}{2}\|v-z\|^2\\
&=\min_{l\le v\le b}\ \tfrac12v^\top H v-g^\top v+\mathrm{const},\\
H&=J^\top J+\lambda^2I,\quad g=J^\top u+\lambda^2z.
\end{aligned}
```

H 正定。无活动边界时解 $Hv=g$。若部分关节被固定在边界，自由轴 F 的方程变为 $H_{FF}v_F=g_F-H_{FA}v_A$。浏览器主动集法反复调整活动轴，使自由轴梯度为零、下界梯度非负、上界梯度非正。Python 用增广矩阵 $\left[\begin{smallmatrix}J\\\lambda I\end{smallmatrix}\right]$ 和目标 $\left[\begin{smallmatrix}u\\\lambda z\end{smallmatrix}\right]$ 求解有界最小二乘。

## 参数与调节

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| K | 8 s⁻¹ | 把任务误差换成纠偏速度 |
| λ | 0.035 | 提高后更偏向居中速度，允许更大任务残差 |
| kₕ | 0.35 s⁻¹ | 居中速度增益，属于软偏好 |
| V、A | 标称速度的 65%，12 rad/s² | 限制指令速度、相邻两拍变化及制动距离 |

## 适用场景与局限

适合多个关节竞争有限速度余量的轨迹。约束只覆盖关节指令，未建模碰撞。即使任务速度不可达，仍会给出可行区间内的折中解。单步最优不保证全程误差最小。

## 对比实验

在空间八字任务中与 DLS、伪逆比较。把速度上限降至 15%、加速度降至 4 rad/s²，再比较触限比例与位置 RMS。注意边界较松时，居中项也会让结果与 DLS 不同。
