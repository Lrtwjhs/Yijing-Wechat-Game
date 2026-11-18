/* 新旧版对比图 · 带标注（Material 交付稿习惯：版本、变更说明、测量口径、间距标注）
   用法：node _preview/compare.js
   输出：对比-*.png（左旧右新，同一缩放，卡片顶对齐） */
const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const DIR = __dirname;
const W = 375, H = 812, DPR = 2;
const CW = Math.min(W * 0.88, 340);   /* 卡宽 330 */
const ROWH = 52;

const T = require(path.join(DIR, '..', 'theme.js'));
const UI = require(path.join(DIR, '..', 'core', 'ui.js'));

const OLD = { HEAD: 101, GAP: 5, BOT: 96, PY: 16, CLOSE: 56, NAME: '改前（代码原样）' };
const NEW = { HEAD: 101, GAP: 5, BOT: 91, PY: 21, CLOSE: 52, NAME: '改后 v3（设计稿）' };
const TITLE_Y = 38, SUB_Y = 60, TAB_Y = 86, UNDER_Y = 91;
const ACC = '#2F6FB2', RED = '#C93A2C';

const PAIRS = [
  ['存档-读取-旧版.png', '存档-读取.png', '对比-存档-读取.png'],
  ['存储已满-甲-存档-旧版.png', '存储已满-甲-存档.png', '对比-存储已满-甲.png'],
  ['存储已满-乙-终局-旧版.png', '存储已满-乙-终局.png', '对比-存储已满-乙.png'],
  ['存储已满-丙-删除中-旧版.png', '存储已满-丙-删除中.png', '对比-存储已满-丙.png']
];

function geoOf(g, rows) {
  const ch = g.HEAD + rows * (ROWH + g.GAP) + g.BOT;
  const cy = Math.max(58, (H - ch) * 0.5);
  return { ch: ch, cy: cy };
}

/* 竖向尺寸线：两端小横线，数值标在右侧 */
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

function panel(ctx, img, g, ox, oy) {
  const rows = 5;
  const geo = geoOf(g, rows);
  const cardX = (W - CW) * 0.5;
  const mx = 8;
  const sw = CW + mx + 48, sh = geo.ch + mx * 2;

  ctx.fillStyle = '#F2EEE5';
  ctx.fillRect(ox, oy, sw, sh);
  ctx.drawImage(img,
    (cardX - mx) * DPR, (geo.cy - mx) * DPR, sw * DPR, sh * DPR,
    ox, oy, sw, sh);

  /* v 以卡片顶为原点（裁切时四周各留 mx） */
  const Y = function (v) { return oy + mx + v; };
  const lineX = ox + mx + CW + 14;

  dim(ctx, lineX, Y(TITLE_Y), Y(SUB_Y), '22', ACC);
  dim(ctx, lineX, Y(SUB_Y), Y(TAB_Y), '26', ACC);
  dim(ctx, lineX, Y(UNDER_Y), Y(g.HEAD), String(g.HEAD - UNDER_Y),
    g.HEAD - UNDER_Y === 10 ? RED : ACC);
  dim(ctx, lineX, Y(g.HEAD + ROWH), Y(g.HEAD + ROWH + g.GAP), String(g.GAP),
    g.GAP === 5 ? RED : ACC);

  /* 页脚：末行下沿 → 分页文字基线；取消底 → 卡底 */
  const lastBottom = g.HEAD + rows * (ROWH + g.GAP) - g.GAP;
  const baseline = lastBottom + g.GAP + g.PY;
  const closeBottom = geo.ch - g.CLOSE + 38;
  dim(ctx, lineX, Y(lastBottom), Y(baseline), String(g.GAP + g.PY), RED);
  dim(ctx, lineX, Y(closeBottom), Y(geo.ch), String(g.CLOSE - 38), RED);

  /* 标注图例线：卡片右缘 + 版名 */
  ctx.strokeStyle = 'rgba(47,111,178,.35)';
  ctx.beginPath();
  ctx.moveTo(ox + CW + mx + 8, oy);
  ctx.lineTo(ox + CW + mx + 8, oy + geo.ch);
  ctx.stroke();

  ctx.fillStyle = T.ink;
  ctx.font = T.serif(13, 700);
  ctx.textAlign = 'center';
  ctx.fillText(g.NAME, ox + (CW * 0.5 + mx), oy - 8);
  ctx.textAlign = 'left';
}

function head(ctx, cw, name) {
  ctx.fillStyle = T.card;
  ctx.fillRect(0, 0, cw, 92);
  ctx.fillStyle = T.ink;
  ctx.font = T.serif(14, 700);
  UI.drawSpacedText(ctx, name, 20, 28, 1.2, 'left');
  ctx.textAlign = 'right';
  ctx.font = T.serif(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '改前 → 改后 v3', cw - 20, 28, 0.6, 'right');
  ctx.textAlign = 'left';
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  ctx.fillText('卡头与列表未动：标题/副题/页签 38/60/86 · 下划线 91 · 首行 101 · 行 52 + 距 5', 20, 52);
  ctx.fillText('页脚（本次）：分页基线 末行+21 → +26 · 箭头 ⌀28 → ⌀24 · 箭头与字 14 → 12 · 取消距卡底 18 → 14 · 卡高 482 → 477', 20, 70);
  ctx.fillText('口径：px @375 宽；纵向以卡片顶为原点；间距为边到边；红色 = 本次改动', 20, 88);
}

(async function () {
  for (const [a, b, out] of PAIRS) {
    const A = await loadImage(path.join(DIR, a));
    const B = await loadImage(path.join(DIR, b));

    const pw = CW + 8 + 48;
    const g1 = geoOf(OLD, 5), g2 = geoOf(NEW, 5);
    const ph = Math.max(g1.ch, g2.ch) + 16;
    const gap = 26, pad = 20;
    const totalW = pad * 2 + pw * 2 + gap;
    const totalH = 92 + 26 + ph + pad;

    const cv = createCanvas(totalW * DPR, totalH * DPR);
    const ctx = cv.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#EFEBE2';
    ctx.fillRect(0, 0, totalW, totalH);

    head(ctx, totalW, out.replace('.png', '').replace('对比-', '对比 · '));
    panel(ctx, A, OLD, pad, 92 + 26);
    panel(ctx, B, NEW, pad + pw + gap, 92 + 26);

    fs.writeFileSync(path.join(DIR, out), cv.toBuffer('image/png'));
    console.log(out);
  }
})();
