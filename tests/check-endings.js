/* 四棋终局校验：此前四个冒烟脚本都只跑到「画一屏、点两步」，终局分支一次没触发过。
   这里把国象的子力不足 / 逼和 / 五十回合、象棋的将死、黑白棋的双方无子逐一走通，
   断言的不是「没崩」，而是 ctx.gameOver 收到的标题、副题与胜负标签。 */
const path = require('path');
const H = require('./harness.js');
const { wx } = H.makeWx();
global.wx = wx;
const { ok, title, done } = H;
const ROOT = H.ROOT;

const Play = require(path.join(ROOT, 'screens/play.js'));

/* 国象：P1 N2 B3 R4 Q5 K6，白 +1 黑 -1 */
const CP = 1, CN = 2, CQ = 5, CK = 6;
const WHITE = 1, BLACK = -1;
/* 象棋：K1 A2 B3 N4 R5 C6 P7，红 +1 黑 -1 */
const XR = 5, XK = 1;
const RED = 1;

function makeApp() {
  const a = {
    toasts: [],
    invalidate: function () {},
    toast: function (t) { a.toasts.push(t); },
    back: function () { a.backed = true; },
    home: function () {}
  };
  return a;
}

function boot(id, side) {
  const keys = wx.getStorageInfoSync().keys || [];
  for (let i = 0; i < keys.length; i++) wx.removeStorageSync(keys[i]);
  const app = makeApp();
  const p = new Play(app, id, { side: side, levelN: 1 });
  const s = H.screen();
  p.draw(s.g, H.W, H.H, 44, 34);
  return { app: app, p: p, s: s };
}

/* ---- 国象坐标 ---- */
function chessXY(p, c, r) {
  const b = p.L.board, PAD = 20, CELL = 58, VB = PAD * 2 + CELL * 8;
  const S2 = Math.min(b.w / VB, b.h / VB);
  const ox = b.x + (b.w - VB * S2) * 0.5;
  const oy = b.y + (b.h - VB * S2) * 0.5;
  return { x: ox + (PAD + (c + 0.5) * CELL) * S2, y: oy + (PAD + (r + 0.5) * CELL) * S2 };
}
function cTap(p, c, r) { const q = chessXY(p, c, r); p.onTap(q.x, q.y); }

/* ---- 象棋坐标：交叉点，命中取最近点 ---- */
function xqXY(p, c, r) {
  const b = p.L.board, PX = 44, PY = 38, CELL = 56;
  const VW = PX * 2 + CELL * 8, VH = PY * 2 + CELL * 9;
  const S2 = Math.min(b.w / VW, b.h / VH);
  const ox = b.x + (b.w - VW * S2) * 0.5;
  const oy = b.y + (b.h - VH * S2) * 0.5;
  return { x: ox + (PX + c * CELL) * S2, y: oy + (PY + r * CELL) * S2 };
}
function xTap(p, c, r) { const q = xqXY(p, c, r); p.onTap(q.x, q.y); }

function chessState(bd, half) {
  return { n: 30, bd: bd, cast: 0, ep: -1, half: half || 0, turn: 1, last: -1, u: 3, t: 6, h: [], hb: 30, rk: [1] };
}

(function () {
  /* ================= 国象 ================= */

  /* ---- 子力不足：王 + 一马 对 王 ---- */
  title('国象 · 子力不足判和');
  {
    const { p } = boot('chess', 'white');
    const bd = new Array(64).fill(0);
    bd[63] = CK;          /* 白王 h1 */
    bd[62] = CN;          /* 白马 g1 */
    bd[4] = -CK;          /* 黑王 e8 */
    ok(p.engine.restore(chessState(bd, 0)) !== false, '盘面灌入成功');

    cTap(p, 6, 7);        /* 点马 g1 */
    cTap(p, 5, 5);        /* 马到 f3 */
    ok(!!p.over, '走完即判终局');
    ok(!!p.over && p.over.result === 'draw', '判和', p.over ? p.over.result : 'null');
    ok(!!p.over && p.over.sub.indexOf('子力不足') >= 0, '副题说明子力不足', p.over ? p.over.sub : '');
  }

  /* ---- 逼和：黑王被困死却未被将军 ---- */
  title('国象 · 逼和');
  {
    const { p } = boot('chess', 'white');
    const bd = new Array(64).fill(0);
    bd[0] = -CK;          /* 黑王 a8 */
    bd[10] = CQ;          /* 白后 c7：锁住 a7 / b7 / b8，但够不着 a8 */
    bd[18] = CK;          /* 白王 c6 */
    ok(p.engine.restore(chessState(bd, 0)) !== false, '盘面灌入成功');
    ok(p.engine.snapshot().bd[0] === -CK, '黑王在 a8');

    cTap(p, 2, 2);        /* 点白王 c6 */
    cTap(p, 3, 2);        /* 让到 d6，把黑方交给 checkEnd */
    ok(!!p.over, '黑方无子可动即终局');
    ok(!!p.over && p.over.sub.indexOf('逼和') >= 0, '副题为逼和', p.over ? p.over.sub : '');
    ok(!!p.over && p.over.result === 'draw', '逼和判和', p.over ? p.over.result : 'null');
  }

  /* ---- 五十回合未吃子 ---- */
  title('国象 · 五十回合');
  {
    const { p } = boot('chess', 'white');
    const bd = new Array(64).fill(0);
    bd[63] = CK;
    bd[60] = CQ;          /* 留个后，免得先撞上「子力不足」 */
    bd[4] = -CK;
    bd[7] = -CQ;
    ok(p.engine.restore(chessState(bd, 100)) !== false, '盘面灌入成功（half=100）');

    cTap(p, 7, 7);        /* 点白王 h1 */
    cTap(p, 6, 7);        /* 走到 g1 */
    ok(!!p.over, '半回合满百即终局');
    ok(!!p.over && p.over.sub.indexOf('50 回合') >= 0, '副题说明五十回合', p.over ? p.over.sub : '');
    ok(!!p.over && p.over.result === 'draw', '判和', p.over ? p.over.result : 'null');
  }

  /* ================= 象棋 ================= */

  /* ---- 将死：双车锁死九宫 ---- */
  title('象棋 · 将死');
  {
    const { p } = boot('xiangqi', 'red');
    const bd = new Array(90).fill(0);
    bd[4] = -XK;                    /* 黑将 e10（r=0,c=4） */
    bd[0] = XR;                     /* 红车 a10：车照将 */
    bd[1 * 9 + 1] = XR;             /* 红车 b9：控住 r=1 行，堵 e9 */
    bd[9 * 9 + 3] = XK;             /* 红帅 d1：不摆 e 列，免得飞将 */
    ok(p.engine.restore({
      n: 30, bd: bd, turn: RED, last: -1, u: 3, t: 6,
      half: 0, h: [], hb: 30, rk: [1]
    }) !== false, '盘面灌入成功');

    xTap(p, 3, 9);        /* 点红帅 d1 */
    xTap(p, 3, 8);        /* 让到 d2，把黑方交给 checkEnd */
    ok(!!p.over, '黑方无子可动即终局');
    ok(!!p.over && p.over.result === 'win', '判我方胜', p.over ? p.over.result : 'null');
    ok(!!p.over && p.over.title.indexOf('一定乾坤') >= 0, '标题为一定乾坤', p.over ? p.over.title : '');
    ok(!!p.over && p.over.sub.indexOf('无子可动') >= 0, '副题说明无子可动', p.over ? p.over.sub : '');
  }

  /* ================= 黑白棋 ================= */

  /* ---- 满盘 32:32 —— 双方无子可下 ---- */
  title('黑白棋 · 满盘和棋');
  {
    const { p } = boot('reversi', 'black');
    const bd = new Array(64).fill(0);
    for (let i = 0; i < 64; i++) bd[i] = i < 32 ? 1 : 2;   /* 上半黑、下半白，各 32 */
    ok(p.engine.restore({
      n: 60, bd: bd, turn: 1, last: -1, u: 3, t: 6, h: [], hb: 60
    }) !== false, '盘面灌入成功');
    ok(!!p.over, '双方无着即终局');
    ok(!!p.over && p.over.result === 'draw', '判和', p.over ? p.over.result : 'null');
    ok(!!p.over && p.over.sub === '黑 32 · 白 32', '副题为 32 比 32', p.over ? p.over.sub : '');
  }

  /* ---- 只剩两个死点：双方都不能落 ---- */
  title('黑白棋 · 残盘无着');
  {
    const { p } = boot('reversi', 'black');
    const bd = new Array(64).fill(1);    /* 全黑 */
    bd[0] = 0;
    bd[1] = 0;                           /* 左上两个空格，八邻全是黑，谁都夹不到 */
    ok(p.engine.restore({
      n: 62, bd: bd, turn: 1, last: -1, u: 3, t: 6, h: [], hb: 62
    }) !== false, '盘面灌入成功');
    ok(!!p.over, '无着可下即终局');
    ok(!!p.over && p.over.result === 'win', '黑 62 比 0 判胜', p.over ? p.over.result : 'null');
    ok(!!p.over && p.over.title.indexOf('翻覆乾坤') >= 0, '标题为翻覆乾坤', p.over ? p.over.title : '');
    ok(!!p.over && p.over.sub === '黑 62 · 白 0', '副题为 62 比 0', p.over ? p.over.sub : '');
  }

  done();
})();
