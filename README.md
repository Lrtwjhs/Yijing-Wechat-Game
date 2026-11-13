# 弈境 · 微信小程序版（yijing-wechat）

从 App 版（`D:/AI work/yijing-project`）迁移。**当前形态：原生小程序 + Canvas 2D 自绘 + 单机 AI 对弈**（个人主体可行路径）。

## 一、为什么是这个形态

| 方案 | 可行性 |
|---|---|
| 小程序 + `web-view` 套壳 | ❌ 个人主体不支持 web-view 组件 |
| 小程序 + Canvas 自绘（本方案） | ✅ 个人主体可选「游戏 · 休闲/益智」类目 |
| 内购/虚拟支付 | ❌ 需企业主体 + 版号 |

合规要点（提交前逐项确认）：
1. 类目选 **游戏 → 休闲/益智**，**不要选棋牌**（棋牌必须版号，无豁免）
2. 需要 **软著**（或电子版权认证）+ **内容自查报告** + **ICP 备案**
3. 只做单机 AI 对弈，**不做联机、排行榜、内购**（降低游戏化判定风险）
4. 广告变现（IAA）需流量主，门槛：独立访客 UV ≥ 1000
5. 建议提交前向微信客服确认「单机棋类 AI 对弈」的类目归属

## 二、目录结构

```
yijing-wechat/
├── app.js / app.json / app.wxss     全局入口与素白色板
├── project.config.json              appid 需替换为你自己的（当前 touristappid）
├── sitemap.json
├── engine/
│   ├── gomoku-core.js               五子棋引擎（原 gomoku.js 1~739 行原样提取，纯计算）
│   └── open.js                      开局手气 YJ_OPEN（原 shell.js 124~156 行移植）
├── pages/
│   ├── home/                        首页：五棋列表（五子可玩，其余待迁移）
│   └── play/                        对局页：Canvas 棋盘 + 落子 + AI + 判胜 + 重开
└── render/ adapt/                   预留：通用渲染器 / wx 能力适配层
```

## 三、已实现（v0.1.0）

- 五子棋 15 路完整对弈：Canvas 2D 自绘盘底/格线/星位/棋子（径向渐变）、最后一手标记
- 落子吸附（半格阈值）、禁落已占点、终局锁盘
- AI 三档难度（入微/求索/登临，顶栏点击切换），引擎为 App 版原样提取
- 开局手气（每局首手随机化）、五连判胜、棋盘满和棋、重开一局
- 素白配色与 App 版对齐（盘底 #FCF8F0 / 格线 #D96A2B / 竹青按钮 #4F6B5E）

## 四、已验证

- `node --check` 全部通过
- 引擎 60 手自动对下无异常，耗时 29 ms（lv2）
- 五连判胜逻辑单测通过
- **未在微信开发者工具/真机运行**：需要你导入项目并在 IDE 里预览（我无法代跑 GUI）

## 五、下一步

1. 存档（wx.setStorageSync 适配层，替代 localStorage）
2. 4/5 档 AI（原 `aiSearchAsync` 的分片搜索，或改 Worker 防卡顿）
3. 其余四棋迁移（围棋/象棋/国象/黑白棋：各棋切引擎段 + 各自 Canvas 渲染器）
4. 主题系统（五套配色）、音效（wx.createInnerAudioContext）、字体（wx.loadFontFace）
5. 复盘回放、AI 台词气泡（persona 逻辑可整搬，气泡改 Canvas 或 view 绘制）
