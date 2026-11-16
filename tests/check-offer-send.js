/* 玩家主动发起礼数的正向链校验：认输 / 求和 / 招降 三条，各自走完
   「发起 → 对手裁决 → 应允进结算 或 拒绝回一句」。
   此前 check-offer 的 31 项全在验面板本身（冷却、余量、置灰、秒刷），
   check-aiask 验的是反向路径（对手先开口），点下去之后会怎样一次没测。
   随机数按用例钉死：0.5 落在应允区间且避开抽风，0.99 落在拒绝区间。 */
const path = require('path');
const H = require('./harness.js');
const { wx } = H.makeWx();
global.wx = wx;
const { ok, title, done } = H;
const ROOT = H.ROOT;

const Play = require(path.join(ROOT, 'screens/play.js'));

const BLACK = 1, WHITE = 2;

function makeApp() {
  const a = {
    toasts: [],
    invalidate: function () {},
    toast: function (t) { a.toasts.push(t); },
    back: function () { a.backed = true; },
    home: function () {},
    last: function () { return a.toasts[a.toasts.length - 1] || ''; }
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

/* 黑白棋标准开局四子：d4/e5 白，d5/e4 黑。形势值 0，三策略各落在不同区间 */
function reversiOpen(p) {
  const bd = new Array(64).fill(0);
  bd[3 * 8 + 3] = WHITE;
  bd[4 * 8 + 4] = WHITE;
  bd[4 * 8 + 3] = BLACK;
  bd[3 * 8 + 4] = BLACK;
  return p.engine.restore({ n: 4, bd: bd, turn: BLACK, last: -1, u: 3, t: 6, h: [], hb: 4 });
}

/* 围棋灌盘：黑多则我大优，白多则我大劣。空点还多，落子不受阻 */
function goBoard(p, blackN, whiteN) {
  const N = 13, b = new Array(N * N).fill(0);
  let placed = 0;
  for (let i = 0; i < N * N && placed < blackN; i++) { b[i] = BLACK; placed++; }
  placed = 0;
  for (let i = N * N - 1; i >= 0 && placed < whiteN; i--) {
    if (b[i] === 0) { b[i] = WHITE; placed++; }
  }
  return p.engine.restore({
    n: 40, N: N, b: b.join(''), t: BLACK, p: 0, l: -1,
    u: 3, ht: 6, hs: [], hb: 40, cm: 0, ca: 0
  });
}

/* 钉死随机数：agree 先掷一次抽风、再掷一次裁决，两次都取同一个值 */
function withRandom(v, fn) {
  const orig = Math.random;
  Math.random = function () { return v; };
  try { fn(); } finally { Math.random = orig; }
}

(function () {

  /* ---- 一、认输：对手受降 ---- */
  title('认输 · 对手受降');
  {
    const { app, p } = boot('reversi', 'black');
    ok(reversiOpen(p) !== false, '盘面灌入成功');
    const before = p.offerLeft.resign;

    withRandom(0.5, function () { p.doOffer('resign'); });

    ok(p.offerLeft.resign === before - 1, '认输扣一次余量', String(p.offerLeft.resign));
    ok(!!p.over, '受降即终局');
    ok(!!p.over && p.over.result === 'lose', '认输判负', p.over ? p.over.result : 'null');
    ok(!!p.over && p.over.title.indexOf('此局已弃') >= 0, '标题为此局已弃', p.over ? p.over.title : '');
    ok(!!p.over && p.over.why === '认输', '终局缘由记为认输', p.over ? String(p.over.why) : '');
  }

  /* ---- 二、招降：形势不够，必被拒 ---- */
  title('招降 · 形势不够被拒');
  {
    const { app, p } = boot('reversi', 'black');
    reversiOpen(p);
    const before = p.offerLeft.surrender;

    withRandom(0.99, function () { p.doOffer('surrender'); });

    ok(!p.over, '被拒后继续对局');
    ok(p.offerLeft.surrender === before - 1, '被拒也扣一次', String(p.offerLeft.surrender));
    ok(app.last().indexOf('不应') >= 0, '给出被拒提示', app.last());
    ok(p.offerLast.surrender > 0, '记下发起时刻，进入冷却');
  }

  /* ---- 三、求和：形势不窄，按档位拒绝 ---- */
  title('求和 · 档位拒绝');
  {
    const { app, p } = boot('reversi', 'black');
    reversiOpen(p);

    withRandom(0.99, function () { p.doOffer('draw'); });

    ok(!p.over, '被拒后继续');
    ok(app.last().indexOf('不允') >= 0, '求和被拒的措辞', app.last());
    ok(p.offerLeft.draw === 2, '扣一次余量', String(p.offerLeft.draw));
  }

  /* ---- 四、求和：档位应允 ---- */
  title('求和 · 档位应允');
  {
    const { p } = boot('reversi', 'black');
    reversiOpen(p);

    withRandom(0.1, function () { p.doOffer('draw'); });

    ok(!!p.over, '应允即终局');
    ok(!!p.over && p.over.result === 'draw', '判和', p.over ? p.over.result : 'null');
    ok(!!p.over && p.over.title.indexOf('双方罢兵') >= 0, '标题为双方罢兵', p.over ? p.over.title : '');
    ok(!!p.over && p.over.why === '求和', '缘由记为求和', p.over ? String(p.over.why) : '');
  }

  /* ---- 五、围棋大优：招降应允 ---- */
  title('围棋 · 大优招降得胜');
  {
    const { p } = boot('go', 'black');
    ok(goBoard(p, 30, 3) !== false, '盘面灌入成功');
    const s = p.engine.strength();
    ok(s > 0.4, '形势够到招降线', s.toFixed(3));

    withRandom(0.5, function () { p.doOffer('surrender'); });

    ok(!!p.over, '应允即终局');
    ok(!!p.over && p.over.result === 'win', '招降判胜', p.over ? p.over.result : 'null');
    ok(!!p.over && p.over.title.indexOf('对手归降') >= 0, '标题为对手归降', p.over ? p.over.title : '');
  }

  /* ---- 六、围棋大劣：认输必受降（不掷概率） ---- */
  title('围棋 · 大劣认输必受降');
  {
    const { p } = boot('go', 'black');
    ok(goBoard(p, 3, 30) !== false, '盘面灌入成功');
    ok(p.engine.strength() < -0.288, '已过对手受降线', p.engine.strength().toFixed(3));

    withRandom(0.99, function () { p.doOffer('resign'); });

    ok(!!p.over && p.over.result === 'lose', '仍判负', p.over ? p.over.result : 'null');
    ok(!!p.over && p.over.title.indexOf('此局已弃') >= 0, '标题为此局已弃', p.over ? p.over.title : '');
  }

  /* ---- 七、余量用尽 ---- */
  title('余量用尽');
  {
    const { app, p } = boot('reversi', 'black');
    reversiOpen(p);
    p.offerLeft.draw = 0;

    withRandom(0.5, function () { p.doOffer('draw'); });

    ok(!p.over, '不发起、不终局');
    ok(app.last().indexOf('礼数已尽') >= 0, '提示余量已尽', app.last());
    ok(p.offerLeft.draw === 0, '余量不再递减', String(p.offerLeft.draw));
  }

  /* ---- 八、冷却中再发起 ---- */
  title('冷却中再发起');
  {
    const { app, p } = boot('reversi', 'black');
    reversiOpen(p);
    p.offerLast.draw = Date.now();     /* 刚发起过一次 */

    withRandom(0.5, function () { p.doOffer('draw'); });

    ok(!p.over, '冷却中不裁决');
    ok(app.last().indexOf('稍候再议') >= 0, '提示还需等待', app.last());
    ok(p.offerLeft.draw === 3, '冷却中不扣次', String(p.offerLeft.draw));
  }

  /* ---- 九、终局后不再受理 ---- */
  title('终局后不受理');
  {
    const { p } = boot('reversi', 'black');
    reversiOpen(p);
    withRandom(0.5, function () { p.doOffer('resign'); });
    ok(!!p.over, '先认输终局');
    const left = p.offerLeft.surrender;

    withRandom(0.5, function () { p.doOffer('surrender'); });
    ok(p.offerLeft.surrender === left, '终局后再点不扣次', String(p.offerLeft.surrender));
    ok(p.over.result === 'lose', '终局结论不被改写', p.over.result);
  }

  done();
})();
