/* 国际象棋升变校验：兵到底线真的变后、吃子升变同样成立、升变能直接成杀，
   以及「升变后 AI 照常应手」。此前五个冒烟脚本只点到「能下一手」，升变一次都没走过。 */
const path = require('path');
const H = require('./harness.js');
const { wx } = H.makeWx();
global.wx = wx;
const { ok, title, done } = H;
const ROOT = H.ROOT;

const Play = require(path.join(ROOT, 'screens/play.js'));

/* 棋子编码与引擎一致：P1 N2 B3 R4 Q5 K6；白 +1 黑 -1，bd 索引 = rw*8 + c，rw 自上而下 */
const P = 1, Q = 5, R = 4, K = 6;
const WHITE = 1, BLACK = -1;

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

/* 建屏并画一次：棋盘的 box 在 engine.draw 里才定下，点击坐标全靠它。
   先清存档：同一 side 的存档键相同，不清则上一个用例的档会让本屏弹续弈浮层，
   后续点击全被浮层吞掉（这一坑在首轮把「吃子升变」整段带崩过）。 */
function boot(side) {
  const keys = wx.getStorageInfoSync().keys || [];
  for (let i = 0; i < keys.length; i++) wx.removeStorageSync(keys[i]);
  const app = makeApp();
  const p = new Play(app, 'chess', { side: side, levelN: 1 });
  const s = H.screen();
  p.draw(s.g, H.W, H.H, 44, 34);
  return { app: app, p: p, s: s };
}

/* AI 应手是 setTimeout + 搜索，快档也要 0.5 秒上下；轮询等，别拍一个数 */
function waitFor(fn, ms) {
  const until = Date.now() + ms;
  return new Promise(function (resolve) {
    (function tick() {
      if (fn() || Date.now() > until) return resolve(fn());
      setTimeout(tick, 40);
    })();
  });
}

/* 盘面 → 存档结构（restore 只认这些字段，其余走默认） */
function state(bd, mineTurn) {
  return {
    n: 20, bd: bd, cast: 0, ep: -1, half: 0,
    turn: mineTurn ? 1 : 0, last: -1, u: 3, t: 6,
    h: [], hb: 20, rk: [1]
  };
}

/* 格 → 屏幕坐标。引擎内 PAD=20、CELL=58、VB=504，与 draw 里一致；
   执黑时整盘 180° 翻转，视觉格与 bd 索引要对调 */
function sqXY(p, c, r, flip) {
  const b = p.L.board;
  const PAD = 20, CELL = 58, VB = PAD * 2 + CELL * 8;
  const S2 = Math.min(b.w / VB, b.h / VB);
  const ox = b.x + (b.w - VB * S2) * 0.5;
  const oy = b.y + (b.h - VB * S2) * 0.5;
  const vc = flip ? 7 - c : c, vr = flip ? 7 - r : r;
  return {
    x: ox + (PAD + (vc + 0.5) * CELL) * S2,
    y: oy + (PAD + (vr + 0.5) * CELL) * S2
  };
}

function tapCell(p, c, r, flip) {
  const q = sqXY(p, c, r, flip);
  p.onTap(q.x, q.y);
}

const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

(async function () {

  /* ---- 一、白兵推底线 ---- */
  title('白兵推底线');
  {
    const { p } = boot('white');
    const bd = new Array(64).fill(0);
    bd[8] = P;      /* 白兵 a7：rw=1、c=0，再进一步即底线 */
    bd[63] = K;     /* 白王 h1 */
    bd[4] = -K;     /* 黑王 e8 */
    ok(p.engine.restore(state(bd, true)) !== false, '盘面灌入成功');
    ok(p.engine.snapshot().bd[8] === P, '白兵在 a7', 'bd[8]=' + p.engine.snapshot().bd[8]);

    tapCell(p, 0, 1, false);       /* 点兵 */
    tapCell(p, 0, 0, false);       /* 点 a8 */
    const after = p.engine.snapshot();
    ok(after.bd[0] === WHITE * Q, '升变为白后', 'bd[a8]=' + after.bd[0]);
    ok(after.bd[8] === 0, '兵的原位已空', 'bd[a7]=' + after.bd[8]);
    ok(after.n === 21, '手数 +1', String(after.n));
    ok(!p.over, '未误判终局');

    await waitFor(function () { return p.engine.snapshot().n >= 22; }, 4000);
    const later = p.engine.snapshot();
    ok(later.n >= 22, '升变后 AI 照常应手', '手数 ' + later.n);
    ok(later.bd[0] === WHITE * Q, 'AI 应手没动升变出来的后', 'bd[a8]=' + later.bd[0]);
  }

  /* ---- 二、黑兵推底线（执黑，整盘翻转） ---- */
  title('黑兵推底线');
  {
    const { p } = boot('black');
    const bd = new Array(64).fill(0);
    bd[48] = -P;    /* 黑兵 a2：rw=6、c=0，黑方前进方向与白方相反 */
    bd[63] = -K;    /* 黑王 h1 */
    bd[4] = K;      /* 白王 e8 */
    ok(p.engine.restore(state(bd, true)) !== false, '盘面灌入成功');

    tapCell(p, 0, 6, true);        /* 视觉在下方，翻转后点 */
    tapCell(p, 0, 7, true);
    const after = p.engine.snapshot();
    ok(after.bd[56] === BLACK * Q, '黑兵升为黑后', 'bd[a1]=' + after.bd[56]);
    ok(after.bd[48] === 0, '黑兵原位已空', 'bd[a2]=' + after.bd[48]);
  }

  /* ---- 三、吃子升变：兵斜吃底线车并升后 ---- */
  title('吃子升变');
  {
    const { p } = boot('white');
    const bd = new Array(64).fill(0);
    bd[9] = P;      /* 白兵 b7 */
    bd[0] = -R;     /* 黑车 a8 */
    bd[63] = K;     /* 白王 h1 */
    bd[4] = -K;     /* 黑王 e8 */
    p.engine.restore(state(bd, true));

    tapCell(p, 1, 1, false);       /* 点兵 b7 */
    tapCell(p, 0, 0, false);       /* 斜吃 a8 */
    const after = p.engine.snapshot();
    ok(after.bd[0] === WHITE * Q, '吃子后升变为后', 'bd[a8]=' + after.bd[0]);
    ok(after.bd[9] === 0, '兵离开 b7', 'bd[b7]=' + after.bd[9]);
    ok(after.n === 21, '手数 +1', String(after.n));
  }

  /* ---- 四、升变直接成杀 ---- */
  title('升变成杀');
  {
    const { p } = boot('white');
    const bd = new Array(64).fill(0);
    bd[9] = P;      /* 白兵 b7 */
    bd[10] = K;     /* 白王 c7：护住 b8，黑王吃不得 */
    bd[0] = -K;     /* 黑王 a8 */
    p.engine.restore(state(bd, true));

    tapCell(p, 1, 1, false);       /* b7 */
    tapCell(p, 1, 0, false);       /* b8，升后并将死 */
    ok(!!p.over, '升变后立即终局');
    ok(!!p.over && p.over.result === 'win', '判我方胜', p.over ? p.over.result : 'null');
    ok(!!p.over && p.over.title.indexOf('破阵擒王') >= 0, '标题为破阵擒王', p.over ? p.over.title : '');
    ok(p.engine.snapshot().bd[1] === WHITE * Q, '成杀那一手是后', 'bd[b8]=' + p.engine.snapshot().bd[1]);
  }

  /* ---- 五、非法升变：目标格被己方占住则不成着 ---- */
  title('非法落点');
  {
    const { p } = boot('white');
    const bd = new Array(64).fill(0);
    bd[8] = P;      /* 白兵 a7 */
    bd[0] = R;      /* a8 被自家车占着 */
    bd[63] = K;
    bd[4] = -K;
    p.engine.restore(state(bd, true));

    tapCell(p, 0, 1, false);
    tapCell(p, 0, 0, false);
    const after = p.engine.snapshot();
    ok(after.bd[8] === P, '兵未移动');
    ok(after.bd[0] === R, '己方车未变');
    ok(after.n === 20, '手数未变', String(after.n));
  }

  done();
})();
