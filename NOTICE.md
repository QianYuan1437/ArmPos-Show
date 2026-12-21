# 来源与变更

本仓库使用 [QianYuan1437/RC-Show，提交 9618e92](https://github.com/QianYuan1437/RC-Show/tree/9618e926ed7b4feb7dc5c9fe1246b86544ace4b5) 的以下内容。

- `site/src/kinematics.ts` 与 `site/src/robotScene.ts` 来自其 `site/docs/.vitepress/theme/lib/`，适配了本项目参数加载、背景、相机、轨迹线与目标点交互。参考代码为 MIT，Copyright (c) 2026 QianYuan1437，许可全文见 [LICENSE](LICENSE)。
- `tests/panda.json`、`tests/sr3.json` 从对应 `fixtures.json` 各提取一组正运动学和几何雅可比对照样本。
- `armpos/models/*.json` 从对应 `robot.json` 提取运动学、关节边界、网格索引和速度限制，删除动力学字段。`site/public/models/*/link*.glb` 为上游已导出的原始网格。
- Franka Panda 来源为 [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie/tree/main/franka_emika_panda)，xMate SR3-C 由 RC-Show 根据珞石机型 URDF 建模。两组模型随附上游 Apache-2.0 许可全文，见 [Panda](site/public/models/panda/LICENSE) 与 [SR3-C](site/public/models/sr3/LICENSE)。参数包中也提供对应许可副本。

站点通过 Fontsource 自托管 [Geist](site/public/licenses/geist.txt)、[Geist Mono](site/public/licenses/geist-mono.txt) 和 [Noto Sans SC](site/public/licenses/noto-sans-sc.txt)。字体均采用 SIL Open Font License 1.1，许可及版权信息随站点发布。
