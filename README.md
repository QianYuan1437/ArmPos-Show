# ArmPos-Show · 机械臂运动层位置控制

[三维演练场](https://qianyuan1437.github.io/ArmPos-Show/) · [算法手册](https://qianyuan1437.github.io/ArmPos-Show/#guide) · [基准测试](https://qianyuan1437.github.io/ArmPos-Show/#bench) · [数学模型与复现协议](docs/methods.md)

在 Franka Panda（7 轴）和珞石 xMate SR3-C（6 轴）上对比 **13 种位置控制方法**。每个控制周期接收实测关节角与参考轨迹，返回下一周期的**绝对关节位置指令** `q_cmd`，单位为 rad。笛卡尔位置和位姿任务也经运动学映射到同一接口。

本项目沿用 [RC-Show](https://github.com/QianYuan1437/RC-Show) 的双臂模型、统一任务和在线演练思路。Python 与浏览器分别计算闭环，使用同一组运动学参数。仿真用一阶位置伺服近似机器人内部跟踪响应，不计算力矩、接触力或刚体动力学。无需 GPU。

[![Panda 在空间八字轨迹上运行阻尼最小二乘，右侧可修改伺服滞后及指令限制](docs/playground.png)](https://qianyuan1437.github.io/ArmPos-Show/)

## 先试三个实验

1. 选择 **关节空间 → 五次多项式 MoveJ**，分别运行 P、速度前馈和 MPC。观察加入参考速度与未来轨迹后，误差峰值如何变化。
2. 选择 **关节空间 → 伺服偏置扰动**，对比超前补偿与速度前馈。前者依赖伺服模型，后者使用实测位置反馈。
3. 切换到 **SR3-C → 笛卡尔空间 → 近奇异起步**，对比伪逆、自适应阻尼与 QP。拖动速度和加速度上限，观察触限占比与路径偏差。

## 方法索引

| 空间 | 方法 | Python 标识 |
| --- | --- | --- |
| 关节反馈 | 比例、带微分滤波与抗饱和的 PID | `p`、`pid` |
| 轨迹跟踪 | 速度前馈 + P、一阶伺服超前补偿 | `ff`、`lead` |
| 鲁棒与预测 | 边界层滑模、20 步预瞄 MPC | `sliding`、`mpc` |
| 微分逆运动学 | 归一化雅可比转置、伪逆、阻尼最小二乘 | `transpose`、`pinv`、`dls` |
| 奇异与冗余处理 | 自适应阻尼、关节限位加权、零空间关节居中 | `adaptive`、`weighted`、`null` |
| 约束优化 | 速度、加速度与制动边界内的二次规划 | `qp` |

## 快速开始

使用 Python 3.12 和 uv。在仓库根目录执行以下命令。

```bash
uv sync --locked --python 3.12
uv run pytest -q
uv run python -m armpos.bench --robot panda --task movej --traces
uv run python -m armpos.bench --out site/public/data
```

第三条命令将单任务指标和逐帧记录写入 `results/`。第四条命令刷新站点的全部 [CSV](site/public/data/benchmark.csv) 与 [JSON](site/public/data/benchmark.json)。关节任务有 `step / movej / wave / bias`，笛卡尔任务有 `line / circle / eight / pose / singular`。

### 在自己的仿真中调用

```python
from armpos import Config, Controller, Robot, servo, trajectory

arm = Robot("panda")
cfg = Config(dt=0.01, gain=8.0, lag=0.035)
q = arm.home.copy()
ctrl = Controller(arm, "dls", cfg, q0=q)
refs = trajectory(arm, "circle", cfg.dt)
for ref in refs[:-1]:
    q_cmd = ctrl.step(q, ref)
    q = servo(arm, cfg, q, q_cmd)
p, R, J = arm.fk(q)
print("Final TCP [m]", p)
```

`Controller` 保存上次指令、速度及反馈状态。每轮实验从初始测量值新建实例。自定义输入使用 `Reference(target, velocity, orientation=None, preview=None)`，各字段的形状与单位见[接口说明](docs/methods.md)。`singular` 使用特殊初态，复现实验时可直接调用 `armpos.bench.simulate`。

### 启动网站

```bash
cd site
npm ci
npm test
npm run build
npm run browser
npm run dev
```

使用 Node.js 22 或更高版本。`npm run browser` 用本机 Chrome 或 Edge 测试构建产物，可用环境变量 `CHROME_PATH` 指定浏览器。演练场在浏览器本地重算 501 个采样点，支持拖动时间轴、暂停、变速、旋转视角和导出当前参数下的 CSV。基准页使用 Python 默认参数结果。

## 如何解读结果

在默认 Panda MoveJ 仿真中，P 的全程关节误差 RMS 为 36.774 mrad，速度前馈 + P 为 1.115 mrad，预瞄 MPC 为 0.069 mrad。MPC 已知后续 200 ms 参考轨迹及伺服时间常数，阶跃任务允许它提前动作。比较时需考虑各算法可获得的信息。所有结果仅适用于这里的仿真模型，未做实机验证，未建模自碰撞、环境碰撞、通信抖动或负载变化。

## 代码与许可

- [armpos/](armpos/) 包含运动学、轨迹、控制器、指令限制和基准运行器。
- [site/src/](site/src/) 包含 TypeScript 闭环、三维视图和算法手册。
- [tests/](tests/) 与 [site/test/](site/test/) 分别验证参考模型、约束、跟踪行为、跨语言指标和浏览器交互。
- 代码采用 [MIT](LICENSE)。机器人参数、网格及参考代码的来源与许可见 [NOTICE.md](NOTICE.md)。
