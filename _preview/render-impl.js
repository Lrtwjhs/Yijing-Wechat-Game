/* 「实现预览」——不再手绘版式，直接调用小游戏自己的 Play.prototype.drawReader / drawFull，
   所以这张图就是代码真实渲染出来的样子（数值来自 play.js 的 SHEET）。 */
const path = require('path');
const fs = require('fs');
const { createCanvas } = require('@napi-rs/canvas');

const ROOT = path.join(__dirname, '..');
const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  getStorageInfoSync: function () { return { keys: Object.keys(store) }; },
  loadFont: function () { return ''; }
};

const T = require(path.join(ROOT, 'theme.js'));
const UI = require(path.join(ROOT, 'core/ui.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

const W = 375, H = 812, DPR = 2;

function bg(ctx) {
  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);
  UI.fillRoundRect(ctx, 16, 44, W - 32, 34, 17, T.card);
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
  ctx.strokeStyle = T.line;
  ctx.beginPath();
  ctx.moveTo(16, H - 86);
  ctx.lineTo(W - 16, H - 86);
  ctx.stroke();
}

function shot(file, draw) {
  const cv = createCanvas(W * DPR, H * DPR);
  const ctx = cv.getContext('2d');
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  bg(ctx);
  draw(ctx);
  fs.writeFileSync(path.join(__dirname, file), cv.toBuffer('image/png'));
  console.log(file);
}

const DAY = [['2026-11-19 21:07', 0], ['2026-11-18 19:42', 1], ['2026-11-17 15:26', 2],
  ['2026-11-16 10:03', 3], ['2026-11-15 22:48', 4]];
function ts(i) { return new Date(2026, 10, 19 - i, 21, 7).getTime(); }

const FAIL = [
  { game: 'gomoku', side: 'black', mv: 23, lv: 3, ts: ts(0) },
  { game: 'go', side: 'white', mv: 88, lv: 4, ts: ts(1) },
  { game: 'chess', side: 'white', mv: 41, lv: 2, ts: ts(2) },
  { game: 'xiangqi', side: 'red', mv: 36, lv: 5, ts: ts(3) },
  { game: 'gomoku', side: 'white', mv: 57, lv: 1, ts: ts(4) }
];
function fake(cfg) {
  const p = Object.create(Play.prototype);
  p.askT = function () { return 1; };
  p.reader = { page: 0, tab: 'auto' };
  p.full = cfg.full || null;
  p.readerList = function () { return cfg.rows || []; };
  p.fullList = function () { return cfg.rows || []; };
  return p;
}

/* 存档 · 读取 */
shot('实现-存档.png', function (ctx) {
  fake({ rows: FAIL }).drawReader(ctx, W, H);
});

/* 存储已满 · 甲：存档触发 */
shot('实现-存储已满-甲.png', function (ctx) {
  fake({ rows: FAIL, full: { ctx: 'saves', tab: 'auto', page: 0, busy: false } }).drawFull(ctx, W, H);
});

/* 存储已满 · 乙：终局触发（最近） */
shot('实现-存储已满-乙.png', function (ctx) {
  const done = FAIL.map(function (it, i) { return Object.assign({}, it, { n: it.mv, res: ['win', 'lose', 'win', 'draw', 'lose'][i] }); });
  fake({ rows: done, full: { ctx: 'done', tab: 'recent', page: 0, busy: false } }).drawFull(ctx, W, H);
});

/* 存储已满 · 丙：删除中（置灰） */
shot('实现-存储已满-丙.png', function (ctx) {
  fake({ rows: FAIL.slice(1), full: { ctx: 'saves', tab: 'auto', page: 0, busy: true } }).drawFull(ctx, W, H);
});
