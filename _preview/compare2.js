/* 红框处（存档弹窗）对照稿 · Material 式 redline
   左栏 = 小游戏代码当前渲染（render-impl.js 调真实 drawReader）
   右栏 = 设计稿 HTML 实际渲染（定版-存档.png，浏览器截图）
   两栏同一缩放、卡片顶对齐；尺寸线以各自卡片顶为原点。 */
const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const D = __dirname;
const DPR = 2;
const T = require(path.join(D, '..', 'theme.js'));

const IMPL = { W: 330, H: 482, TITLE: 38, SUB: 60, TAB: 86, HEAD: 101, PAGER: 402, CLOSE: 464 };
const REF = { W: 339, H: 506, TITLE: 40, SUB: 64, TAB: 90, HEAD: 105, PAGER: 411, CLOSE: 467 };
const ACC = '#2F6FB2', RED = '#C93A2C';
const ROWH = 52, GAP = 5;

function dim(ctx, x, y1, y2, label, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y1); ctx.lineTo(x, y2);
  ctx.moveTo(x - 3, y1); ctx.lineTo(x + 3, y1);
  ctx.moveTo(x - 3, y2); ctx.lineTo(x + 3, y2);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = T.sans(9.5, 400);
  ctx.fillText(label, x + 5, (y1 + y2) * 0.5);
  ctx.textBaseline = 'alphabetic';
}

(async function () {
  const impl = await loadImage(path.join(D, '实现-存档.png'));
  const ref = await loadImage(path.join(D, '定版-存档.png'));

  const pad = 24, gap = 30, slotW = 390, head = 124, capH = 26;
  const Wd = pad * 2 + slotW * 2 + gap;
  const Hd = head + capH + REF.H + 34;

  const cv = createCanvas(Wd * DPR, Hd * DPR);
  const ctx = cv.getContext('2d');
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = '#EFEBE2';
  ctx.fillRect(0, 0, Wd, Hd);

  /* 页头：版本 / 变更 / 口径 */
  ctx.textAlign = 'left';
  ctx.fillStyle = T.ink;
  ctx.font = T.serif(14, 700);
  ctx.fillText('对比 · 存档弹窗（红框处 = 分页行）', pad, 28);
  ctx.textAlign = 'right';
  ctx.font = T.serif(11, 400);
  ctx.fillStyle = T.ink2;
  ctx.fillText('改前 → 目标 v4 · 2026-11-19', Wd - pad, 28);

  ctx.textAlign = 'left';
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  ctx.fillText('变更（页脚）：分页基线 末行+21 → +26 · 箭头 ⌀28 → ⌀24 · 箭头与字 14 → 12 · 卡高 482 → 506 · 卡宽 330 → 339', pad, 50);
  ctx.fillText('已定未改（保留）：副题 ↔ 页签 26 · 页签 ↔ 首行 10 · 行距 5', pad, 68);
  ctx.fillText('注：设计稿卡片定高 506，取消下面比内容多留 25，「取消底 → 卡底」左 18 / 右 39；去掉这 25 就是 14', pad, 86);
  ctx.fillText('口径：px @375 宽；纵向以各自卡片顶为原点；蓝 = 已定未改，红 = 本次改动', pad, 104);

  const cy0 = head + capH;
  const lx = pad, rx = pad + slotW + gap;

  ctx.drawImage(impl, 45, 330, 660, 964, lx, cy0, IMPL.W, IMPL.H);
  ctx.drawImage(ref, rx, cy0, REF.W, REF.H);

  ctx.fillStyle = T.ink;
  ctx.font = T.serif(12, 700);
  ctx.textAlign = 'center';
  ctx.fillText('代码当前（改前）', lx + IMPL.W * 0.5, head + 16);
  ctx.fillText('设计稿 HTML（目标）', rx + REF.W * 0.5, head + 16);

  /* 尺寸线 */
  const lineL = lx + IMPL.W + 14, lineR = rx + REF.W + 14;
  const lastBottom = function (g) { return g.HEAD + 4 * (ROWH + GAP) + ROWH; };

  for (const [x, g] of [[lineL, IMPL], [lineR, REF]]) {
    dim(ctx, x, cy0 + g.TITLE, cy0 + g.SUB, String(g.SUB - g.TITLE), ACC);
    dim(ctx, x, cy0 + g.SUB, cy0 + g.TAB, String(g.TAB - g.SUB), ACC);
    dim(ctx, x, cy0 + lastBottom(g), cy0 + g.PAGER, String(g.PAGER - lastBottom(g)), RED);
    dim(ctx, x, cy0 + g.CLOSE, cy0 + g.H, String(g.H - g.CLOSE), RED);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = T.ink2;
  ctx.font = T.sans(10.5, 400);
  ctx.fillText('箭头直径与字间距在图上不另画水平尺寸线：左 ⌀28 / 间距 14，右 ⌀24 / 间距 12', pad, Hd - 12);

  fs.writeFileSync(path.join(D, '对比-存档-读取.png'), cv.toBuffer('image/png'));
  console.log('对比-存档-读取.png', Wd, Hd);
})();
