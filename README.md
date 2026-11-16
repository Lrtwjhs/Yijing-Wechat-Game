# 弈境 · 微信小游戏版（yijing-wechat）

从 App 版（`D:/Trae Work/yijing-apk`，WebView 套壳网页）迁移。**当前形态：微信小游戏 + Canvas 2D 全自绘 + 单机 AI 对弈**。

- 小程序 AppID：`wx7aea2b90476adc22`
- 工程类型：`compileType: game`
- 当前版本：v0.3.0（五棋功能 + UI 双迁移，待真机确认墨量与手感）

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
├── theme.js                五套主题色板（暖米/天青/竹绿/素白/玄墨）与字体族
├── core/
│   ├── ui.js               圆角矩形、字距文本、阴影、缓动
│   ├── page.js             三页共用件：页头（返回/题名/pill/图标组）、卡行、贴底落款
│   ├── about.js            关于与版本沿革浮层（朱印点击进）
│   ├── confirm.js          通用二次确认浮层（改名/删除/离开/归返共用）
│   ├── store.js            账号、战绩、存档收口（原 Users / Stats / Save）
│   ├── hist.js             终局流水 yj_hist_v1（只写不读，为将来复盘留底）
│   ├── changelog.js        版本沿革数据（App 版 js/changelog.js 原样迁入）
│   ├── lexicon.js          词库（verses 1450 / duiyun 1101 / xiehouyu 520）
│   ├── svgpath.js          SVG path 解析与 Canvas 重放（国象棋子剪影用）
│   ├── icons.js            五棋图标矢量路径
│   ├── games.js            五棋注册表
│   ├── sound.js            音效（wx.createWebAudioContext，噪声+带通+低频嗒）
│   ├── share.js            转发（wx.onShareAppMessage，标题一处常量）
│   ├── weave.js            主题纹样层：五套 SVG pattern 的 Canvas 移植 + 离屏缓存
│   └── weave-data.js       纹样图元数据（由 tools/weave-gen.js 从 App 原 SVG 生成）
├── screens/
│   ├── home.js             首页：标题、五棋卡片、朱印、落款（Canvas）
│   ├── users.js            用户页：账号列表、新建/改名/删除
│   ├── levels.js           难度页：五档选择
│   ├── sortition.js        执子页：执黑/执白
│   └── play.js             通用对局壳：五棋共用顶栏、信息条、棋盘区、按钮、浮层、存档
├── engine/
│   ├── rank.js             档位换算与落子节奏（原 YJ_RANK / YJ_TEMPO）
│   ├── respond.js          礼数裁决与性格表（原 ai_offer + ai_respond）
│   ├── persona.js          对手台词层（原 ai_persona.js，1071 行原样迁入）
│   ├── open.js             开局手气 YJ_OPEN
│   ├── gomoku-core.js      五子棋引擎（纯计算，App 版原样提取；含 3~5 档分层搜索 aiDeep）
│   ├── gomoku.js           五子棋插件层（绘制、悔棋、提示、礼数、存档；1~2 档静态、3~5 档分层）
│   ├── reversi.js          黑白棋（规则/AI 取 App 版 6-563 行）
│   ├── go.js               围棋（原 start 150-1644 行改造成 create）
│   ├── xiangqi.js          中国象棋（规则/AI 取 App 版 5-956 行）
│   └── chess.js            国际象棋（规则/AI 取 App 版 5-1042 行）
├── adapt/                  旧版页面适配层
├── legacy/                 v0.1.0 小程序结构存档，不参与打包
├── tests/                  离屏渲染校验（@napi-rs/canvas + mock wx），不参与打包
│   ├── run-all.js          一把跑完（npm test）
│   ├── harness.js          mock wx、2 倍画布、断言计数
│   └── check-*.js smoke-*.js   24 个脚本 / 517 项
├── tools/
│   └── dev.js              命令行驱动开发者工具（开项目/编译出码/读日志），不参与打包
└── docs/                   工作日志
```

## 二·五、命令行驱动开发者工具

前提：**微信开发者工具已打开**（本机路径 `D:\Program Files (x86)\Tencent\微信web开发者工具`，可用环境变量 `YJ_IDE_CLI` 覆盖），且「设置 → 安全设置 → 服务端口」为开、账号已登录。

```bash
node tools/dev.js status    # IDE 端口、登录状态
node tools/dev.js open      # 把本项目开到 IDE 里，不用手点导入
node tools/dev.js build     # 编译 + 出真机预览码 _preview/qr.png + 报包体积
node tools/dev.js log 20    # 最近日志里的错误行
node tools/dev.js quit      # 关闭 IDE
```

`build` 兼作编译门禁：编译不过会打印原因并返回非零退出码，比在 IDE 里肉眼看控制台可靠。实测本版包体积 1.06 MB，占主包上限 4 MB 的 27%。

**注意**：`tools/` 已加入 `project.config.json` 的 `packOptions.ignore`。不放进去的话，工具脚本会被小游戏编译器当成游戏代码打包并报 `SyntaxError`——这是踩过的坑。

已知边界：`miniprogram-automator` 对**小游戏**不适用（能 connect，但 `screenshot` / `evaluate` / `callWxMethod` 全部超时，小游戏无 AppService 页面上下文），所以模拟器里的点按与截图无法自动化，这部分只能人眼看或上真机。

## 三、已实现（v0.3.0）

- 小游戏工程可被开发者工具以真实 AppID 导入
- 首页：内嵌京華老宋体标题「弈境」、副标题、五棋卡片（全部已开放）、朱印与作者印、诗句落款，三档屏幕尺寸自适应；朱印进「关于」
- 用户页 / 难度页 / 执子页：页头（返回 + 题名 + 英文 + 档位 pill + 图标组）、卡片行、贴底落款（诗句与版权固定在下沿）
- 关于浮层：印章 + 题名 + 五行情信 + 跋语；版本沿革页（折叠条目、可滚动、左上返回）
- 通用对局壳：顶栏档位切换、信息条、棋盘区、状态行、动态按钮条、结果浮层、二次确认、竖排菜单、存档续局、礼数面板（含「AI · 余策」）
- 对手台词：气泡胶囊 + 甩向 AI 名的尾巴；开局招呼、AI 长考（3s / 6.5s 两句）、玩家长考陪话（按档位 25s~90s）、拐点/关键点/平淡/情绪闲话（30s 一拍）、礼数开口与回应
- 对手主动礼数：`respond.tick` 每 30 秒评估，发起即开口 → 气泡走完再弹确认 → 应下结算 / 不允续弈
- **五种棋均可实际对弈**，规则与 AI 全部沿用 App 版原逻辑（未改写算法）：

| 棋种 | 棋盘 | 特色操作 | AI |
|---|---|---|---|
| 五子棋 | 15 路 | 悔棋、提示 | 五档：1~2 静态启发，3~5 分层 alpha-beta（VCF 定杀 / 逐层加深 / 大乘送杀核验） |
| 黑白棋 | 8×8 | 悔棋、提示 | 五档 + 开局库，合法点提示 |
| 围棋 | 9/13/19 路 | 悔棋、提示、停一手、形势判断、改路数 | L1 启发式 / L2~L5 MCTS |
| 中国象棋 | 9×10 | 悔棋、提示 | 五档 + 开局库 |
| 国际象棋 | 8×8 | 悔棋、提示 | 五档 + 开局库 |

- 五种棋共通：五档性格（入微/求索/登临/观游/大乘）、落子节奏随档位（0.50→0.30 秒 ±15%）、礼数裁决（认输/求和/招降）、一局三悔六提示、`wx.setStorageSync` 存档
- 触摸判定：位移超过 12px 视为滑动，不触发点击
- 按压反馈：照 App 版 `:active` 口径，卡片/档位行/执子行 `.978`、朱印 `.94`、归返钮 `.93`、礼数行 `.982`，130ms 收放；音效与返回钮垫底色、控条收到纸色、版本号压到 `.62`
- 主题纹样：五套（暖米弧笔 / 素白松枝 / 天青波纹同心圆 / 竹绿竹节叶 / 玄墨金线结点）满页平铺，各带一层纸色对角遮罩（左上实、右下透）；天青另有顶部釉光。图元由 App 的 `<svg class="weave">` 逐字提取，Canvas 端首次用到时渲进离屏画布缓存

## 四、已验证 / 未验证

已验证（无 GUI，`@napi-rs/canvas` 真实 2D 上下文 + mock `wx`）：

| 项 | 结果 |
|---|---|
| 校验总计 | **517 项全过**（24 个脚本，`npm test` 一把跑完；单个也可 `node tests/xxx.js`） |
| 分项 | 五子+黑白 29 / 五子棋档位 28 / 象棋 10 / 国象 10 / 围棋 17 / 页面流 40 / 关于 21 / 长考与陪话 21 / 对手礼数 22 / 续弈 16 / 用户页 21 / 离开对局 16 / 礼数面板 31 / 称呼 14 / 执子页 11 / 战绩记账 9 / 换肤提示 9 / 按压反馈 31 / 触摸链路 11 / 终局流水 30 / 生命周期 11 / 音效提示 19 / 转发 12 / 纹样 78 |
| 五棋「落子 → AI 应手 → 手数递增」 | 五种棋均通过 |
| 存档往返（局面 + 手数 + 悔棋栈 + 双方礼数余量 + 情绪） | 五种棋均一致 |
| 悔棋回退、重开清盘 | 五种棋均通过 |
| 执白/执黑时 AI 先行、棋盘翻转绘制 | 五种棋均通过 |
| 围棋停一手、形势判断浮层、改路数 | 通过 |
| 落款贴底（667/812/926 三档） | 三页差 0.0px |
| 盘面釉光与内压边（像素差核对 App 版） | 素白/天青/玄墨均对齐 |
| 终局记账（同局不重复、再来一局复位、访客不记） | 通过 |
| 终局流水（字段齐、容量截断、坏档兜底、删号连带清） | 通过 |
| 按压反馈（强度曲线、像素级位移与底色、拖动即收） | 通过 |
| 切后台落档（`wx.onHide`） | 通过 |

**未验证**：未在微信开发者工具模拟器与真机运行过。字体在 Android 上需靠内嵌 `yj-title.ttf` 生效，实际墨量需真机确认。

## 五、功能对照

App 版逐项对照见 [`docs/yijing-功能对照表.md`](docs/yijing-功能对照表.md)。

## 六、下一步

1. 开发者工具导入 → 模拟器逐棋确认排版与字体墨量
2. 按压手感（`:active` 缩放）、复盘回放、音效细化
3. 包体控制：小游戏首包上限 4MB，`lexicon.js` 141KB 已计入
