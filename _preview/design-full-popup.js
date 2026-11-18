/* 「存储已满」弹窗 · 设计图（只画预览，不进小游戏包）
   与 screens/play.js 的「读取存档」弹窗同几何：卡宽 min(88%,340)、圆角 22、
   行卡 52 高/6 行距、右侧胶囊 40×22；把「读档」换成一枚朱红「删除」。
   两种来路各出一张：
     甲 存档触发 —— 列表取「存档中」的自动 / 手动；
     乙 终局触发 —— 列表取「已终局」的最近 / 存谱。 */
const path = require('path');
const fs = require('fs');
const { createCanvas } = require('@napi-rs/canvas');

const ROOT = path.join(__dirname, '..');
const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  loadFont: function () { return ''; }
};

const T = require(path.join(ROOT, 'theme.js'));
const UI = require(path.join(ROOT, 'core/ui.js'));
const Rank = require(path.join(ROOT, 'engine/rank.js'));

const W = 375, H = 812, DPR = 2;

/* 版式常量（卡头 101 / 行距 5 两版相同，只对比页脚）；加 --old 出改前的页脚（96/16/14/56） */
const OLD = process.argv.indexOf('--old') >= 0;
const SUB_Y = 60;
const TAB_Y = 86;
const HEAD_H = 101;
const ROW_GAP = 5;
/* 页脚区：改前 = 代码原样 96/16/14/56；改后 = 设计稿实测 91/21/12/52 */
const BOT_H = OLD ? 96 : 91;
const PY_OFF = OLD ? 16 : 21;
const ARROW_R = OLD ? 14 : 12;
const GAP_P = OLD ? 14 : 12;
const CLOSE_OFF = OLD ? 56 : 52;
const SUF = OLD ? '-旧版' : '';

function bg(ctx) {
  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);

  /* 顶栏 + 信息条的轮廓：只交代「这是一局对弈的上面」，不画细节 */
  UI.fillRoundRect(ctx, 16, 44, W - 32, 34, 17, T.card);
  ctx.font = T.serif(13, 700);
  ctx.fillStyle = T.ink;
  ctx.textAlign = 'left';
  UI.drawSpacedText(ctx, '对 弈 中', 32, 66, 1.5, 'left');

  /* 棋盘 */
  const bx = 18, by = 150, bw = W - 36;
  UI.fillRoundRect(ctx, bx, by, bw, bw, 10, '#FBF6E9');
  const pad = bw * 0.055, cell = (bw - pad * 2) / 14;
  ctx.strokeStyle = '#E3D9C3';
  ctx.lineWidth = 1;
  for (let i = 0; i < 15; i++) {
    ctx.beginPath();
    ctx.moveTo(bx + pad + i * cell, by + pad);
    ctx.lineTo(bx + pad + i * cell, by + bw - pad);
    ctx.moveTo(bx + pad, by + pad + i * cell);
    ctx.lineTo(bx + bw - pad, by + pad + i * cell);
    ctx.stroke();
  }
  const stones = [[6, 6, '#2B2B2B'], [7, 7, '#2B2B2B'], [8, 7, '#F7F4EC'], [6, 7, '#F7F4EC'], [7, 6, '#2B2B2B']];
  for (let i = 0; i < stones.length; i++) {
    ctx.beginPath();
    ctx.arc(bx + pad + stones[i][0] * cell, by + pad + stones[i][1] * cell, cell * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = stones[i][2];
    ctx.fill();
    ctx.strokeStyle = 'rgba(43,43,43,.25)';
    ctx.stroke();
  }

  /* 底部控条 */
  UI.strokeRoundRect(ctx, 16, H - 76, (W - 32 - 20) / 3, 38, 10, T.line, 1);
  UI.strokeRoundRect(ctx, 16 + (W - 32 - 20) / 3 + 10, H - 76, (W - 32 - 20) / 3, 38, 10, T.line, 1);
  UI.strokeRoundRect(ctx, 16 + ((W - 32 - 20) / 3 + 10) * 2, H - 76, (W - 32 - 20) / 3, 38, 10, T.line, 1);
  ctx.strokeStyle = T.line;
  ctx.beginPath();
  ctx.moveTo(16, H - 86);
  ctx.lineTo(W - 16, H - 86);
  ctx.stroke();

  ctx.fillStyle = 'rgba(36,32,26,.34)';
  ctx.fillRect(0, 0, W, H);
}

function pill(ctx, x, y, w, h, label, gray) {
  UI.fillRoundRect(ctx, x, y, w, h, h * 0.5, gray ? '#F4F1E9' : T.accentSoft);
  UI.strokeRoundRect(ctx, x, y, w, h, h * 0.5, gray ? '#E2DBCB' : T.accentLine, 1);
  ctx.font = T.serif(11, 400);
  ctx.fillStyle = gray ? '#B8B0A1' : T.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function arrow(ctx, x, y, dir, on, rr) {
  ctx.save();
  if (!on) ctx.globalAlpha = 0.3;
  UI.strokeRoundRect(ctx, x - rr, y - 4 - rr, rr * 2, rr * 2, rr, T.line, 1);
  ctx.strokeStyle = T.gold;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const d = dir;
  ctx.moveTo(x - d * 3, y - 4);
  ctx.lineTo(x + d * 3, y - 4 + 4);
  ctx.lineTo(x - d * 3, y - 4 + 8);
  ctx.stroke();
  ctx.restore();
}

function draw(ctx, cfg) {
  bg(ctx);

  const cw = Math.min(W * 0.88, 340);
  const rowCount = Math.max(1, Math.min(5, cfg.rows.length));
  const ch = HEAD_H + rowCount * (52 + ROW_GAP) + BOT_H;
  const cx = (W - cw) * 0.5;
  const cy = Math.max(58, (H - ch) * 0.5);

  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.24)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();

  /* 标题 / 副题 */
  ctx.textAlign = 'center';
  ctx.font = T.serif(18, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '存 储 已 满', cx + cw * 0.5, cy + 38, 4, 'center');
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, cfg.sub, cx + cw * 0.5, cy + SUB_Y, 0.8, 'center');

  /* 与设计稿对齐：页签基线 86，列表首行 101，行距 5 */
  const tabY = cy + TAB_Y;
  let tx = cx + cw * 0.5 - 58;
  for (let i = 0; i < cfg.tabs.length; i++) {
    const on = i === 0;
    ctx.font = T.serif(11.5, on ? 700 : 400);
    ctx.fillStyle = on ? T.ink : T.ink2;
    UI.drawSpacedText(ctx, cfg.tabs[i], tx + 28, tabY, 2, 'center');
    if (on) {
      ctx.fillStyle = T.gold;
      ctx.fillRect(tx + 8, tabY + 5, 40, 2);
    }
    tx += 60;
  }

  /* 列表行 */
  const rowH = 52, gap = ROW_GAP;
  let ry = cy + HEAD_H;
  for (let i = 0; i < cfg.rows.length && i < 5; i++) {
    const it = cfg.rows[i];
    UI.fillRoundRect(ctx, cx + 16, ry, cw - 32, rowH, 11, '#FFFDF8');
    UI.strokeRoundRect(ctx, cx + 16, ry, cw - 32, rowH, 11, T.line, 1);
    UI.fillRoundRect(ctx, cx + 16, ry + 10, 3, rowH - 20, 1.5, cfg.bar);

    ctx.textAlign = 'left';
    ctx.font = T.kai(15, 400);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, it.name, cx + 30, ry + 21, 1.5, 'left');
    ctx.font = T.sans(9.5, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, it.line, cx + 30, ry + 38, 0, 'left');

    pill(ctx, cx + cw - 16 - 12 - 40, ry + (rowH - 22) * 0.5, 40, 22, '删除', cfg.busy);
    ry += rowH + gap;
  }

  /* 页码 */
  /* 分页：末行下沿 +10，24 高；取消 38 高，距卡底 14 */
  const py = ry + PY_OFF;
  ctx.textAlign = 'center';
  ctx.font = T.serif(10.5, 400);
  ctx.fillStyle = T.ink2;
  const pageTxt = '共 ' + cfg.total + ' 局 · 第 1 / ' + cfg.pages + ' 页';
  UI.drawSpacedText(ctx, pageTxt, cx + cw * 0.5, py, 0.6, 'center');
  const tw = UI.measureSpaced(ctx, pageTxt, 0.6);
  const rr = ARROW_R, gp = GAP_P;
  arrow(ctx, cx + cw * 0.5 - tw * 0.5 - gp - rr, py, -1, false, rr);
  arrow(ctx, cx + cw * 0.5 + tw * 0.5 + gp + rr, py, 1, true, rr);

  /* 放弃存储：玉青细边 + 玉字（重试期间置灰） */
  const by = cy + ch - CLOSE_OFF;
  UI.strokeRoundRect(ctx, cx + 16, by, cw - 32, 38, 11, cfg.busy ? '#E2DBCB' : T.jadeLine, 1);
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = cfg.busy ? '#B8B0A1' : T.jade;
  UI.drawSpacedText(ctx, '放 弃 存 储', cx + cw * 0.5, by + 24, 3, 'center');
  ctx.textAlign = 'left';
}

function render(file, cfg) {
  const cv = createCanvas(W * DPR, H * DPR);
  const ctx = cv.getContext('2d');
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  draw(ctx, cfg);
  const out = file.replace('.png', SUF + '.png');
  fs.writeFileSync(path.join(__dirname, out), cv.toBuffer('image/png'));
  console.log(out);
}

render('存储已满-甲-存档.png', {
  sub: '删 几 局 旧 档 · 腾 出 位 置',
  tabs: ['自 动', '手 动'],
  bar: '#E8B54B',
  total: 8,
  pages: 2,
  rows: [
    { name: '五子棋', line: '执黑 · 23 手 · ' + Rank.nameOf(3) + '境 · 2026-11-19 21:07' },
    { name: '围棋', line: '执白 · 88 手 · ' + Rank.nameOf(4) + '境 · 2026-11-18 19:42' },
    { name: '国际象棋', line: '执白 · 41 手 · ' + Rank.nameOf(2) + '境 · 2026-11-17 15:26' },
    { name: '中国象棋', line: '执红 · 36 手 · ' + Rank.nameOf(5) + '境 · 2026-11-16 10:03' },
    { name: '五子棋', line: '执白 · 57 手 · ' + Rank.nameOf(1) + '境 · 2026-11-15 22:48' }
  ]
});

render('存储已满-乙-终局.png', {
  sub: '删 几 局 旧 谱 · 腾 出 位 置',
  tabs: ['最 近', '存 谱'],
  bar: '#E98F7A',
  total: 11,
  pages: 3,
  rows: [
    { name: '围棋', line: '胜 · 执黑 · 188 手 · ' + Rank.nameOf(4) + '境 · 2026-11-19 21:07' },
    { name: '五子棋', line: '负 · 执白 · 34 手 · ' + Rank.nameOf(3) + '境 · 2026-11-18 19:42' },
    { name: '国际象棋', line: '胜 · 执白 · 62 手 · ' + Rank.nameOf(2) + '境 · 2026-11-17 15:26' },
    { name: '中国象棋', line: '和 · 执红 · 51 手 · ' + Rank.nameOf(5) + '境 · 2026-11-16 10:03' },
    { name: '围棋', line: '负 · 执白 · 203 手 · ' + Rank.nameOf(1) + '境 · 2026-11-15 22:48' }
  ]
});

/* 删除确认后：信息条「删除成功」，删除键与放弃存储置灰，稍后重试 */
render('存储已满-丙-删除中.png', {
  sub: '删 几 局 旧 档 · 腾 出 位 置',
  tabs: ['自 动', '手 动'],
  bar: '#E8B54B',
  total: 7,
  pages: 2,
  busy: true,
  rows: [
    { name: '围棋', line: '执白 · 88 手 · ' + Rank.nameOf(4) + '境 · 2026-11-18 19:42' },
    { name: '国际象棋', line: '执白 · 41 手 · ' + Rank.nameOf(2) + '境 · 2026-11-17 15:26' },
    { name: '中国象棋', line: '执红 · 36 手 · ' + Rank.nameOf(5) + '境 · 2026-11-16 10:03' },
    { name: '五子棋', line: '执白 · 57 手 · ' + Rank.nameOf(1) + '境 · 2026-11-15 22:48' }
  ]
});

/* ---------- 读取存档：同一几何，右侧换玉青「读档」，底部「取 消」 ---------- */
function drawReader(ctx, cfg) {
  bg(ctx);
  const cw = Math.min(W * 0.88, 340);
  const ch = HEAD_H + 5 * (52 + ROW_GAP) + BOT_H;
  const cx = (W - cw) * 0.5;
  const cy = Math.max(58, (H - ch) * 0.5);

  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.24)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.font = T.serif(18, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '存 档', cx + cw * 0.5, cy + 38, 4, 'center');
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '选 一 局 续 弈', cx + cw * 0.5, cy + SUB_Y, 0.8, 'center');

  const tabs = ['自 动', '手 动'];
  const tabY = cy + TAB_Y;
  let tx = cx + cw * 0.5 - 58;
  for (let i = 0; i < tabs.length; i++) {
    const on = i === 0;
    ctx.font = T.serif(11.5, on ? 700 : 400);
    ctx.fillStyle = on ? T.ink : T.ink2;
    UI.drawSpacedText(ctx, tabs[i], tx + 28, tabY, 2, 'center');
    if (on) {
      ctx.fillStyle = T.gold;
      ctx.fillRect(tx + 8, tabY + 5, 40, 2);
    }
    tx += 60;
  }

  const rowH = 52, gap = ROW_GAP;
  let ry = cy + HEAD_H;
  for (let i = 0; i < cfg.rows.length; i++) {
    const it = cfg.rows[i];
    UI.fillRoundRect(ctx, cx + 16, ry, cw - 32, rowH, 11, '#FFFDF8');
    UI.strokeRoundRect(ctx, cx + 16, ry, cw - 32, rowH, 11, T.line, 1);
    UI.fillRoundRect(ctx, cx + 16, ry + 10, 3, rowH - 20, 1.5, '#E8B54B');

    ctx.textAlign = 'left';
    ctx.font = T.kai(15, 400);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, it.name, cx + 30, ry + 21, 1.5, 'left');
    ctx.font = T.sans(9.5, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, it.line, cx + 30, ry + 38, 0, 'left');

    const pw = 40, ph = 22;
    const px = cx + cw - 16 - 12 - pw;
    const py0 = ry + (rowH - ph) * 0.5;
    UI.fillRoundRect(ctx, px, py0, pw, ph, 11, T.jadeSoft);
    UI.strokeRoundRect(ctx, px, py0, pw, ph, 11, T.jadeLine, 1);
    ctx.textAlign = 'center';
    ctx.font = T.serif(11, 400);
    ctx.fillStyle = T.jade;
    ctx.fillText('读档', px + pw * 0.5, py0 + ph * 0.5 + 4);
    ctx.textAlign = 'left';
    ry += rowH + gap;
  }

  /* 分页：末行下沿 +10，24 高；取消 38 高，距卡底 14 */
  const py = ry + PY_OFF;
  ctx.textAlign = 'center';
  ctx.font = T.serif(10.5, 400);
  ctx.fillStyle = T.ink2;
  const pageTxt = '共 ' + cfg.total + ' 局 · 第 1 / ' + cfg.pages + ' 页';
  UI.drawSpacedText(ctx, pageTxt, cx + cw * 0.5, py, 0.6, 'center');
  const tw = UI.measureSpaced(ctx, pageTxt, 0.6);
  const rr = ARROW_R, gp = GAP_P;
  arrow(ctx, cx + cw * 0.5 - tw * 0.5 - gp - rr, py, -1, false, rr);
  arrow(ctx, cx + cw * 0.5 + tw * 0.5 + gp + rr, py, 1, true, rr);

  const by = cy + ch - CLOSE_OFF;
  UI.strokeRoundRect(ctx, cx + 16, by, cw - 32, 38, 11, T.line, 1);
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '取 消', cx + cw * 0.5, by + 24, 3, 'center');
  ctx.textAlign = 'left';
}

function renderReader(file, cfg) {
  const cv = createCanvas(W * DPR, H * DPR);
  const ctx = cv.getContext('2d');
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawReader(ctx, cfg);
  const out = file.replace('.png', SUF + '.png');
  fs.writeFileSync(path.join(__dirname, out), cv.toBuffer('image/png'));
  console.log(out);
}

renderReader('存档-读取.png', {
  total: 12,
  pages: 3,
  rows: [
    { name: '五子棋', line: '执黑 · 23 手 · ' + Rank.nameOf(3) + '境 · 2026-11-19 21:07' },
    { name: '围棋', line: '执白 · 88 手 · ' + Rank.nameOf(4) + '境 · 2026-11-18 19:42' },
    { name: '国际象棋', line: '执白 · 41 手 · ' + Rank.nameOf(2) + '境 · 2026-11-17 15:26' },
    { name: '中国象棋', line: '执红 · 36 手 · ' + Rank.nameOf(5) + '境 · 2026-11-16 10:03' },
    { name: '五子棋', line: '执白 · 57 手 · ' + Rank.nameOf(1) + '境 · 2026-11-15 22:48' }
  ]
});
