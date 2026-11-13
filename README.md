# 弈境 · 微信小游戏版（yijing-wechat）

从 App 版（`D:/Trae Work/yijing-apk`，WebView 套壳网页）迁移。**当前形态：微信小游戏 + Canvas 2D 全自绘 + 单机 AI 对弈**。

- 小程序 AppID：`wx7aea2b90476adc22`
- 工程类型：`compileType: game`
- 当前版本：v0.2.0

## 一、为什么是小游戏而不是小程序

AppID `wx7aea2b90476adc22`（弈境棋类游戏）在微信后台的类型是**小游戏**（`gameApp: true`），不是小程序。这决定了两件事：

1. 「小程序」导入页的 AppID 下拉永远为空——该账号下没有小程序类型 AppID 可列。
2. 「小游戏」导入页要求目录里有 `game.js` / `game.json`，而 v0.1.0 是 `app.json` + `pages/*.wxml` 的标准小程序结构，检测不到小游戏入口文件，同样卡住。

原 `touristappid`（游客模式）在新版开发者工具中已不能导入、不能预览、不能真机，因此 v0.1.0 的小程序结构在这台机器上是**打不开的死路**。v0.2.0 因此整体转为小游戏结构。

| 项 | 小程序（v0.1.0） | 小游戏（v0.2.0） |
|---|---|---|
| 入口 | `app.js` + `app.json` | `game.js` + `game.json` |
| 界面 | WXML + WXSS，系统导航栏 | 单 Canvas 全自绘，无 DOM/CSS |
| 页面栈 | `wx.navigateTo` | 自管屏幕栈 |
| 画布 | `createSelectorQuery` 取节点 | `wx.createCanvas()` 上屏画布 |
| 事件 | `bindtap` | `wx.onTouchStart/Move/End` + 自算命中 |
| 样式 | rpx / flex | `u = 屏宽 / 750` 换算后 Canvas 绘制 |

## 二、目录结构

```
yijing-wechat/
├── game.js                 入口：画布/DPR、屏幕栈、触摸分发、主循环、toast
├── game.json               小游戏配置（竖屏、隐藏状态栏）
├── project.config.json     compileType: game + 真实 AppID
├── theme.js                素白色板与字体族
├── core/ui.js              圆角矩形、字距文本、阴影、缓动
├── screens/
│   ├── home.js             首页：标题、五棋卡片、落款（Canvas）
│   └── play.js             对局屏：棋盘、落子、AI、难度、重开、返回
├── engine/
│   ├── gomoku-core.js      五子棋引擎（纯计算，App 版原样提取）
│   └── open.js             开局手气 YJ_OPEN
├── legacy/                 v0.1.0 小程序结构存档，不参与打包
└── docs/                   工作日志
```

## 三、已实现（v0.2.0）

- 小游戏工程可被开发者工具以真实 AppID 导入
- 首页：宋体标题「弈境」、副标题、五棋卡片（四棋标「待迁移」）、诗句落款，三档屏幕尺寸自适应
- 对局屏：15 路棋盘（径向渐变棋子、星位、最后一手标记）、吸附落子、禁落已占点
- 三档 AI（入微/求索/登临，点击顶栏右侧循环切换）、开局手气、五连判胜、满盘和棋、重开、自绘返回键
- 触摸判定：位移超过 12px 视为滑动，不触发点击

## 四、已验证 / 未验证

已验证（无 GUI，mock 2D 上下文）：

| 项 | 结果 |
|---|---|
| `node --check` 7 个文件 | 全通过 |
| 首页三档屏幕绘制（320/375/430 宽） | 无异常 |
| 对局屏三档屏幕绘制 | 无异常 |
| 棋盘尺寸与位置 | 375 屏宽下 343px 见方，不越界 |
| 点卡片进对局 / 点待迁移棋种给提示 | 通过 |
| 落子 → AI 应手 → 已占点不重复 | 通过 |
| 难度循环、返回键命中 | 通过 |
| 引擎 40 手自动对下 | 40 子、无空着无非法、19ms |
| 五连判胜 / 四连不判胜 | 通过 |

**未验证**：未在微信开发者工具模拟器与真机运行过。字体在 Android 上无 Songti SC，会回落到系统 serif，实际观感需真机确认。

## 五、下一步

1. 开发者工具导入 → 模拟器确认排版与字体
2. 存档（`wx.setStorageSync` 接 `engine` 局面）
3. 4/5 档 AI（分片搜索防卡顿）
4. 其余四棋迁移：围棋 → 象棋 → 国象 → 黑白棋
5. 主题系统、音效（`wx.createInnerAudioContext`）、复盘回放、AI 台词气泡
6. 包体控制：小游戏首包上限 4MB，`lexicon.js` 141KB 若接入需注意
