---
name: ArmPos
colors:
  surface: '#f3f6f7'
  surface-container-lowest: '#ffffff'
  surface-container: '#f2f6f6'
  on-surface: '#192e35'
  on-surface-variant: '#546970'
  primary: '#16695f'
  on-primary: '#ffffff'
  primary-container: '#e2f3ee'
  outline-variant: '#d9e3e4'
  inverse-surface: '#1a303a'
  error: '#ad3b25'
typography:
  body:
    fontFamily: "Geist Variable, Noto Sans SC Variable, Microsoft YaHei, sans-serif"
    fontSize: 15px
    lineHeight: 1.6
  readout:
    fontFamily: "Geist Mono Variable, Noto Sans SC Variable, monospace"
    fontSize: 14px
rounded:
  control: 12px
  menu: 14px
  panel: 20px
spacing:
  column-gap: 20px
  max-width: 1320px
---

# ArmPos 设计规范

## 1. 视觉主题与氛围

界面围绕一次机械臂实验组织。让人从左侧三维视图看到运动，在右侧核对控制律和参数，再从下方曲线和统计表读数。手册和基准页沿用相同的导航、术语和单位。

## 2. 颜色和角色

浅灰背景上放置白色面板。深青色用于主要操作、链接和选中状态，浅青色用于选中背景。三维画布使用深蓝灰底、低对比网格和浅色机器人。参考轨迹用虚线，实测轨迹和对比图使用固定的算法配色。目标读数用琥珀色，输入错误用红褐色与文字共同提示。

## 3. 字体与公式

Geist Variable 排英文和数字，Noto Sans SC 排中文，Geist Mono 对齐坐标、时间和统计值。字体由站点提供。公式用 KaTeX 渲染，侧栏放核心控制律，手册展示完整推导。长公式在自身区域横向滚动。单位紧跟数值或坐标轴。

## 4. 组件

白色面板采用 20 px 圆角、1 px 边框和浅阴影。输入和下拉框为 12 px 圆角，支持自定义原生选择器的浏览器使用 14 px 圆角弹层，其余保留系统菜单。保留键盘焦点、原生选择和禁用状态。分段控件用于互斥模式，复选框用于多算法选择。把单算法重置与全局重置分开。

## 5. 布局

页面居中，宽度取 94vw 和 1320 px 中较小值。桌面右列宽 355 px，列间距 20 px。视窗宽度不超过 1000 px 时右列缩至 315 px，800 px 及以下改为单列。小屏允许工具栏换行，给坐标和图表留出完整宽度。

## 6. 动效与后续设计提示

动效用于机械臂运动、时间定位和操作反馈。尊重减少动态效果的系统设置。后续可以用以下提示描述新页面。

- 为 ArmPos 设计双算法回放页。保留深色三维画布和右侧调参栏，同步时间轴，曲线下方对齐 RMS、峰值与终值。
- 为 ArmPos 设计移动版算法详情。先给出控制律，再展示参数与单位、限制和实验入口。用局部滚动展示宽矩阵。

## 7. 应避免的做法

避免渐变装饰、重复嵌套卡片和自动播放的装饰动画。避免只用颜色区分当前算法，避免公式裁切和整页横向滚动。参数改变后须能辨认当前算法及共享条件。

规范依据 [样式表](../site/src/style.css) 和 [演练场](../docs/trajectory.png) 提取，参考 Google Labs 的 [extract-design-md](https://github.com/google-labs-code/stitch-skills/blob/main/plugins/stitch-design/skills/extract-design-md/SKILL.md) 和 [taste-design](https://github.com/google-labs-code/stitch-skills/blob/main/plugins/stitch-utilities/skills/taste-design/SKILL.md)。
