# ArmPos-Show · 机械臂运动层位置控制

[多算法同轨迹对比](https://qianyuan1437.github.io/ArmPos-Show/#compare/p) · [三维演练场](https://qianyuan1437.github.io/ArmPos-Show/) · [算法手册](https://qianyuan1437.github.io/ArmPos-Show/#guide) · [运控问答](https://qianyuan1437.github.io/ArmPos-Show/#qa) · [基准测试](https://qianyuan1437.github.io/ArmPos-Show/#bench) · [数学模型与复现协议](docs/methods.md)

在 Franka Panda（7 轴）和珞石 xMate SR3-C（6 轴）上对比 **13 种位置控制方法**。每个控制周期接收实测关节角与参考轨迹，返回下一周期的**绝对关节位置指令** `q_cmd`，单位为 rad。笛卡尔位置和位姿任务也经运动学映射到同一接口。

本项目沿用 [RC-Show](https://github.com/QianYuan1437/RC-Show) 的双臂模型、统一任务和在线演练思路。Python 与浏览器分别计算闭环，使用同一组运动学参数。仿真用一阶位置伺服近似机器人内部跟踪响应，不计算力矩、接触力或刚体动力学。无需 GPU。

[![Panda 跟踪 MoveJ 时 P、速度前馈与 MPC 的对数误差曲线及同步指标](docs/comparison.png)](https://qianyuan1437.github.io/ArmPos-Show/#compare/p)

## 运控知识问答

[进入问答](https://qianyuan1437.github.io/ArmPos-Show/#qa) · [公式速览](https://qianyuan1437.github.io/ArmPos-Show/#qa/map) · [待复习](https://qianyuan1437.github.io/ArmPos-Show/#qa/review)

参考 [Q2A2Control](https://github.com/QianYuan1437/Q2A2Control) 的先修顺序和折叠自测形式，围绕本项目的控制器与仿真实验编写了 8 章 64 题。L1 检查基本概念，L2 侧重推导、估算和排障。先口述思路，展开后核对答案与易错点。遇到陌生概念可回到先修题，也可进入算法手册和演练场。

| 章节 | 可以尝试的问题 |
| --- | --- |
| [01 位置伺服与采样](https://qianyuan1437.github.io/ArmPos-Show/#qa/A) | 为什么位置接口的控制律中还有速度？ |
| [02 路径与时间规划](https://qianyuan1437.github.io/ArmPos-Show/#qa/B) | 段时长减半，峰值加速度如何变化？ |
| [03 反馈与前馈](https://qianyuan1437.github.io/ArmPos-Show/#qa/C) | 速度饱和时，哪些轴该暂停积分？ |
| [04 滑模与预测控制](https://qianyuan1437.github.io/ArmPos-Show/#qa/D) | MPC 为什么在阶跃之前就动作？ |
| [05 末端运动与雅可比](https://qianyuan1437.github.io/ArmPos-Show/#qa/E) | 姿态权重如何影响速度分配？ |
| [06 奇异性与阻尼](https://qianyuan1437.github.io/ArmPos-Show/#qa/F) | 怎样区分截断伪逆和阻尼最小二乘？ |
| [07 冗余与关节约束](https://qianyuan1437.github.io/ArmPos-Show/#qa/G) | 逐轴裁剪与有界 QP 有何差别？ |
| [08 实验分析与排障](https://qianyuan1437.github.io/ArmPos-Show/#qa/H) | 触限多的算法一定更差吗？ |

例如，先做 [D3 预瞄题](https://qianyuan1437.github.io/ArmPos-Show/#qa/D3)，算出阶跃进入预测窗口的时间，再点击「对比实验」验证。搜索会跨章节匹配题目、算法和答案，多个词用空格分隔。选择学习层次后可在匹配结果中连续抽题。

每题可标记「已掌握」或「待复习」，再次点击同一标记即可取消。进度保存在当前浏览器的本地存储中，清除站点数据会移除进度。题库见 [questions.json](site/src/questions.json)，稳定题号用于先修链接与学习进度。

[![运控问答中的先修顺序、公式和自测标记](docs/qa.png)](https://qianyuan1437.github.io/ArmPos-Show/#qa)

## 自己设计一次实验

播放条下方的 **仿真时长** 可精确到 0.01 秒，最长 120 秒。若到 5 秒仍未收敛，点 **+5 秒** 后继续播放，或输入总时长并按回车。参考到达终点后保持不变，所有算法继续闭环运行。倍速只影响回放。详见[仿真时长与收敛观察](docs/playground.md#仿真时长与收敛观察)。

- [拖动三维目标](https://qianyuan1437.github.io/ArmPos-Show/#lab/drag)，观察当前算法实时跟随，松手后在同一段记录上比较多种算法。
- 编辑[空间路点](https://qianyuan1437.github.io/ArmPos-Show/#lab/path)或[关节路点](https://qianyuan1437.github.io/ArmPos-Show/#lab/jointPath)，调整顺序和时长，可用 JSON 保存和导入。
- 查看[操作指南和轨迹文件示例](docs/playground.md)，了解各算法可调参数、拖动记录和数据导出。

## 在同一轨迹上对比算法

打开演练场，选择机械臂、控制空间和轨迹，点击 **多算法对比**。可同时勾选关节空间全部 6 种或笛卡尔空间全部 7 种方法。各方法共享初始位形、参考序列、扰动、伺服参数及指令限制，控制器内部状态独立。

- 点击图例或表格中的算法名，切换三维机械臂与实线曲线。拖动时间轴或点击曲线图，可在同一拍查看各算法的误差和轨迹。
- 下拉切换跟踪误差、最大指令速度或最大指令加速度。位姿任务还支持姿态误差。量级差异大时可勾选**对数轴**。低于 0.001 的数值只在绘图时贴底。
- 在 **当前调参算法** 中分别调整每种方法的增益和专属参数。**重置本项** 只恢复当前方法。共享伺服滑块影响全部方法。**导出 CSV** 保存各算法逐帧结果、参考量和实验参数。基准测试页保留固定默认参数，便于复现。

### 三个可直接运行的实验

1. [MoveJ 上的比例、PID 和前馈](https://qianyuan1437.github.io/ArmPos-Show/#compare/p)。观察运动中段的误差和静止后的终值。还可勾选 MPC，切到对数轴查看小误差。
2. [MPC 在阶跃前如何动作](https://qianyuan1437.github.io/ArmPos-Show/#compare/mpc)。在 0.2 到 0.4 s 拖动时间轴，比较预瞄与仅有当前参考的控制器。
3. [近奇异起步时的三种逆解](https://qianyuan1437.github.io/ArmPos-Show/#compare/pinv)。比较 SR3-C 的伪逆、固定阻尼和自适应阻尼，检查起步误差和指令加速度。

## 方法索引

每篇均包含理论推导、参数默认值与调节影响、适用场景、局限和实验步骤。在线手册与仓库使用同一份 Markdown。

| 关节空间 | 笛卡尔空间 |
| --- | --- |
| [比例反馈 P](docs/theory/p.md) | [归一化雅可比转置](docs/theory/transpose.md) |
| [抗饱和 PID](docs/theory/pid.md) | [伪逆分解速率](docs/theory/pinv.md) |
| [速度前馈 + P](docs/theory/ff.md) | [阻尼最小二乘](docs/theory/dls.md) |
| [位置超前补偿](docs/theory/lead.md) | [自适应阻尼](docs/theory/adaptive.md) |
| [边界层滑模](docs/theory/sliding.md) | [关节限位加权](docs/theory/weighted.md) |
| [预瞄 MPC](docs/theory/mpc.md) | [零空间姿态优化](docs/theory/null.md) |
| | [约束二次规划 QP](docs/theory/qp.md) |

各篇文件名即 Python 算法标识，例如 `dls.md` 对应 `Controller(arm, "dls")`。统一运动学、指令制动边界和指标定义见[实验协议](docs/methods.md)。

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

使用 Node.js 22 或更高版本。`npm run browser` 用本机 Chrome 或 Edge 测试构建产物，可用环境变量 `CHROME_PATH` 指定浏览器。演练场在浏览器本地按 100 Hz 重算轨迹，预设任务默认 5 秒，共 501 个采样点，支持拖动时间轴、暂停、变速、旋转视角和导出当前参数下的 CSV。基准页使用 Python 默认参数结果。

## 如何解读结果

在默认 Panda MoveJ 仿真中，P 的全程关节误差 RMS 为 36.774 mrad，速度前馈 + P 为 1.115 mrad，预瞄 MPC 为 0.069 mrad。MPC 已知后续 200 ms 参考轨迹及伺服时间常数，阶跃任务允许它提前动作。比较时需考虑各算法可获得的信息。所有结果仅适用于这里的仿真模型，未做实机验证，未建模自碰撞、环境碰撞、通信抖动或负载变化。

## 代码与许可

- [armpos/](armpos/) 包含运动学、轨迹、控制器、指令限制和基准运行器。
- [site/src/](site/src/) 包含 TypeScript 闭环、三维视图、算法手册和运控问答。
- [tests/](tests/) 与 [site/test/](site/test/) 分别验证参考模型、约束、跟踪行为、跨语言指标和浏览器交互。
- 代码采用 [MIT](LICENSE)。机器人参数、网格及参考代码的来源与许可见 [NOTICE.md](NOTICE.md)。
