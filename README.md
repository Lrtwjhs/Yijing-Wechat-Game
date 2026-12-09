<p align="center">
  <img src="docs/screenshots/banner.png" alt="弈境 · 五棋对弈" width="100%">
</p>

<h1 align="center">弈境 · 五棋对弈</h1>

<p align="center">
  一款用 Canvas 2D 逐像素手绘界面的微信小游戏<br>
  五子棋 · 黑白棋 · 围棋 · 中国象棋 · 国际象棋 · 单机 AI
</p>

<p align="center">
  <img src="https://img.shields.io/badge/微信小游戏-可运行-07C160?logo=wechat&logoColor=white" alt="微信小游戏">
  <img src="https://img.shields.io/badge/Canvas%202D-全自绘-B8934A" alt="Canvas 2D">
  <img src="https://img.shields.io/badge/AI-纯本地计算-3F6C5B" alt="本地 AI">
  <img src="https://img.shields.io/badge/tests-1476%20passed-2F855A" alt="tests">
  <img src="https://img.shields.io/badge/version-3.3.1%20Beta-B03A2E" alt="version">
</p>

## 一、这是什么

弈境是一款**单机五棋对弈**微信小游戏。它没有使用 WXML / WXSS，整个界面——首页、对局、弹窗、棋盘、棋子、印章、落款——都由 `wx.createCanvas()` 上的 Canvas 2D 逐像素绘制，尺寸按 `u = 屏宽 / 750` 统一换算，一套代码适配不同机型。

五种棋的规则与 AI 全部在本地计算，不联网、不依赖服务端；账号、战绩、存档、棋谱存在 `wx.setStorageSync` 里，可随时续弈或复盘。

- 微信小游戏 AppID：不随文档公开，导入时填你自己的小游戏 AppID 或测试号（`compileType: game`）
- 当前版本：**3.3.1 Beta**
- 适配：竖屏手机，三档屏高（667 / 812 / 926）自动排版

## 二、界面一览

<p align="center">
  <img src="docs/screenshots/home.png" width="24%" alt="首页">
  <img src="docs/screenshots/gomoku.png" width="24%" alt="五子棋对局">
  <img src="docs/screenshots/archive.png" width="24%" alt="棋局存档">
  <img src="docs/screenshots/replay.png" width="24%" alt="复盘回放">
</p>

<p align="center">
  <sub>首页 · 对局 · 棋局存档（已终局 / 最近） · 复盘回放</sub>
</p>

五种棋各有一套棋盘与棋子绘制：

<p align="center">
  <img src="docs/screenshots/gomoku.png" width="19%" alt="五子棋">
  <img src="docs/screenshots/reversi.png" width="19%" alt="黑白棋">
  <img src="docs/screenshots/go.png" width="19%" alt="围棋">
  <img src="docs/screenshots/xiangqi.png" width="19%" alt="中国象棋">
  <img src="docs/screenshots/chess.png" width="19%" alt="国际象棋">
</p>

<p align="center">
  <sub>五子棋 · 黑白棋 · 围棋 · 中国象棋 · 国际象棋</sub>
</p>

## 三、玩法与特性

### 五棋与 AI

| 棋种 | 棋盘 | 操作 | AI |
|---|---|---|---|
| 五子棋 | 15 路 | 悔棋、提示 | 五档：1–2 档静态启发，3–5 档分层 α-β（VCF 定杀 / 逐层加深 / 送杀核验） |
| 黑白棋 | 8 × 8 | 悔棋、提示 | 五档 + 开局库，合法点提示 |
| 围棋 | 9 / 13 / 19 路 | 悔棋、提示、停一手、形势判断、改路数 | L1 启发式，L2–L5 MCTS |
| 中国象棋 | 9 × 10 | 悔棋、提示 | 五档 + 开局库，SEE 裁剪、置换表 |
| 国际象棋 | 8 × 8 | 悔棋、提示 | 五档 + 开局库，SEE 裁剪、置换表 |

五棋共通：

- **五档对手**：入微 / 求索 / 登临 / 观游 / 大乘，每棋一套独立参数，升档有质变能力
- **落子节奏**：按档位补足等待（220–500 ms，±15% 抖动），长考结束不再二次等待
- **性格与台词**：开局招呼、长考陪话、局势拐点、关键手、平淡闲话、礼数应答，按棋种与档位分池
- **礼数**：认输 / 求和 / 招降，双方各三次，AI 会主动发起
- **一局三悔六提示**，AI 思考期间界面仍可点击、滑动

### 存档与复盘

- 自动存档：按「棋种 × 档位 × 执子」各留一局，最多 10 格，终局自动清除
- 手动存档：最多 100 册，终局后仍然保留
- 最近 / 存谱：共用一条快照、两个独立归属，互不挤占；存谱最多 100 局
- 复盘回放：逐手回看，八档倍速，走到边界有提示，播放时同步落子音效
- 存储配额：全局 10 MB，每账号固定 3.1 MB；写不下时就地弹出「存储已满」，删旧档后自动重试

<p align="center">
  <img src="docs/screenshots/levels.png" width="24%" alt="难度页">
  <img src="docs/screenshots/sortition.png" width="24%" alt="执子页">
  <img src="docs/screenshots/archive.png" width="24%" alt="棋局页">
  <img src="docs/screenshots/replay.png" width="24%" alt="复盘页">
</p>

<p align="center">
  <sub>难度（五档） · 执子 · 棋局存档 · 复盘回放</sub>
</p>

### 其他

- **五套主题**：暖米 · 染宣 / 天青 · 听雨 / 竹绿 · 山居 / 素白 · 映雪 / 玄墨 · 夜弈，满页平铺纹样
- **战绩统计**：最近 100 局胜率、胜和负、各棋种胜率条
- **备份与恢复**：三档备份码（精简 / 标准 / 完整），可从剪切板或聊天文件恢复
- **分享卡**：500 × 400 离屏出图（棋面 + 竖排题名 + 手数 / 胜负）
- **按压反馈**：按 App 版 `:active` 口径缩放并搭配音效，拖动即收

## 四、技术实现

```mermaid
flowchart LR
  A[game.js<br/>画布 / 主循环 / 屏幕栈 / 触摸分发] --> B[screens/<br/>首页 · 用户 · 难度 · 执子 · 对局 · 棋局 · 复盘]
  B --> C[engine/<br/>五棋规则与 AI · 档位 · 台词 · 礼数]
  B --> D[core/<br/>UI 绘制 · 存档 · 棋谱 · 备份 · 音效 · 分享]
  D --> E[(wx.setStorageSync)]
```

- **无 DOM 的界面层**：所有控件自行命中测试，位移超过 12px 视为滑动；按压反馈用缩放 + 底色模拟
- **纹样与釉光**：五套 SVG pattern 移植到 Canvas，首次使用时渲进离屏画布缓存
- **字体**：京華老宋体（标题、印章）与楷体（人名）各切子集内嵌，缺字按字体串回落系统宋体
- **AI 不卡主线程**：搜索与送杀核验改为分片让出（16 ms 一片），长考期间主线程单次阻塞 < 100 ms
- **存档结构**：索引 + 一局一 key + 差分；自动档一格一 key；索引与正文均带快照与逐手过程
- **复盘**：逐手快照压缩存储（棋盘压成字符串），回放时只还原、不触发 AI

## 五、本地运行

不需要 npm 依赖，微信开发者工具直接导入即可：

1. 用微信开发者工具「导入项目」，目录选本仓库根目录
2. 类型选**小游戏**，AppID 填你自己的小游戏 AppID（没有就选测试号）
3. 编译运行

> **关于 AppID**：仓库里的 `project.config.json` 保留了一个公开的小游戏 AppID，只为让克隆后能直接编译。AppID 不是密钥（没有 AppSecret 调不了接口），但拿到它就能用开发者工具导入、上传体验版，所以 README 里不再公开，请勿用它上传或发布，正式发布请换成你自己的 AppID。

可选：用命令行驱动开发者工具（需 IDE 已打开、服务端口已开）：

```bash
node tools/dev.js status   # IDE 端口与登录状态
node tools/dev.js open     # 把本项目开到 IDE 里
node tools/dev.js build    # 编译 + 出真机预览码 + 报包体积
node tools/dev.js log 20   # 最近日志里的错误行
```

## 六、测试

`tests/` 下是一套无 GUI 的离屏校验：在 Node 里用 `@napi-rs/canvas` 造真实 2D 上下文、mock 一份 `wx`，直接跑游戏代码。

```bash
cd tests
npm install
npm test          # 46 个脚本、1476 项断言，约 1 分钟
npm run fast      # 排版不变量 + 字体回落 + 胶囊避让，约 3 秒
npm run snap      # 45 屏 × 84 格像素基线，1px 位移即报
npm run shots     # 渲染主屏与浮层墙图，肉眼核对排版
```

覆盖内容：五棋对局与 AI 应手、存档往返、悔棋 / 重开、执黑执白翻转、终局判定、礼数链路、复盘、纹样、字体与状态行、排版不变量、写盘故障注入等。

> 小游戏不支持 `miniprogram-automator` 的页面上下文，模拟器里的点按与截图无法自动化，这部分仍以真机验证为准。

## 七、目录结构

```
yijing-wechat/
├── game.js                入口：画布 / DPR、屏幕栈、触摸分发、主循环、toast
├── game.json              小游戏配置（竖屏、隐藏状态栏）
├── theme.js               五套主题色板与字体族
├── core/                  UI 绘制、页面共用件、存档、棋谱、备份、音效、分享、纹样
├── screens/               首页、用户、难度、执子、对局、棋局、复盘
├── engine/                五棋规则与 AI、档位、性格台词、礼数与开局
├── assets/                京華老宋体与楷体子集
├── adapt/                 旧版页面适配层
├── legacy/                v0.1.0 小程序结构存档，不参与打包
├── tests/                 离屏渲染校验与出图，不参与打包
├── tools/                 开发者工具命令行驱动与字体子集生成，不参与打包
└── docs/                  功能对照、备案指引、存储设计与展示图
```

## 八、版本

当前 **3.3.1 Beta**，近期主要更新：

- 终局「查看战局」：复盘回放、棋局存谱、重开
- 棋局存档页：存档中 / 已终局，自动档与手动档分开
- 存储已满弹窗：就地删旧档、二次确认、删完重试
- 续弈与棋谱带逐手过程，旧档缺过程时明确标注
- 账号页战绩统计、备份与恢复（三档备份码）
- AI 改为补足式落子节奏，主线程分片优化，长考卡顿显著下降

完整版本记录见游戏内「关于 → 版本沿革」与 [core/changelog.js](core/changelog.js)。

## 九、已知限制

- 仅竖屏；横屏未适配
- 单机对弈，无联网对战与排行榜
- 字体为子集，生僻姓名会回落系统宋体
- 小游戏主包上限 4 MB，当前包体约 2.86 MB（71%）

## 十、文档

- [功能对照表](docs/yijing-功能对照表.md)
- [存储与 key 设计](docs/游戏存储和游戏key设计.md)
- [备案指引](docs/yijing-备案指引.md)

---

<p align="center">
  <sub>方寸之间 · 自有天地 —— © 2026 Lrtwjhs</sub>
</p>
