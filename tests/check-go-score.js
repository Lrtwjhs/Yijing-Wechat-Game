/* 围棋数子校验：终局进数棋、点棋块标死子、完成数棋出胜负、贴目计入、
   数棋期间禁离场禁礼数、完成后解锁。此前只验过「能画能点」，数子一次都没走完。
   盘面刻意取小且可手算：黑两子围住角上一目，白一子在远处孤悬。 */
const path = require('path');
const H = require('./harness.js');
const { wx } = H.makeWx();
global.wx = wx;
const { ok, title, done } = H;
const ROOT = H.ROOT;

const Play = require(path.join(ROOT, 'screens/play.js'));

const N = 13, VS = 600;
const BLACK = 1, WHITE = 2, KOMI = 7.5;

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

/* 每例都从干净存档起步：同键的档会让本屏弹续弈浮层，把点击全吞掉 */
function boot() {
  const keys = wx.getStorageInfoSync().keys || [];
  for (let i = 0; i < keys.length; i++) wx.removeStorageSync(keys[i]);
  const app = makeApp();
  const p = new Play(app, 'go', { side: 'black', levelN: 1 });
  const s = H.screen();
  p.draw(s.g, H.W, H.H, 44, 34);
  return { app: app, p: p, s: s };
}

/* 黑 0,1 与 1,0 夹住角上 0,0（黑地 1），白 6,6 与 6,8 各自孤悬。
   黑 2 子 + 角地 1 = 3；白 2 子 + 0 地 + 贴目 7.5 = 9.5。
   白两子不相邻是有意的：若白只剩一子，标死后整盘空域只邻黑，全算黑地（169 子），
   那就不是「标死一子」而是「清空白棋」，算不出可读的差值。 */
function board14() {
  const b = new Array(N * N).fill(0);
  b[0 * N + 1] = BLACK;
  b[1 * N + 0] = BLACK;
  b[6 * N + 6] = WHITE;
  b[6 * N + 8] = WHITE;
  return b;
}

/* 灌一个「已停过一手」的局面：再停一手即双方连停，进数棋 */
function load(p, passes) {
  const b = board14();
  return p.engine.restore({
    n: 40, N: N, b: b.join(''), t: BLACK, p: passes, l: -1,
    u: 3, ht: 6, hs: [], hb: 0, cm: 0, ca: 0
  });
}

/* 格 → 屏幕坐标：margin = VS/(N+1)，cell = (VS-2margin)/(N-1)，与引擎 draw 同式 */
function goXY(p, c, r) {
  const b = p.L.board;
  const margin = VS / (N + 1);
  const cell = (VS - 2 * margin) / (N - 1);
  const S2 = Math.min(b.w / VS, b.h / VS);
  const ox = b.x + (b.w - VS * S2) * 0.5;
  const oy = b.y + (b.h - VS * S2) * 0.5;
  return {
    x: ox + (margin + c * cell) * S2,
    y: oy + (margin + r * cell) * S2
  };
}

function tapGo(p, c, r) {
  const q = goXY(p, c, r);
  p.onTap(q.x, q.y);
}

/* 走完数棋，返回 {title, sub}。点「完成数棋」先弹一句「收枰点目」，须应下才数 */
function finishScore(p) {
  p.draw(H.screen().g, H.W, H.H, 44, 34);   /* 数棋后按钮换成「完成数棋」，重画才有新 L */
  const doneBtn = p.L.btns.filter(function (b) { return b.id === 'done'; })[0];
  ok(!!doneBtn, '数棋时控条只剩完成数棋', p.L.btns.map(function (b) { return b.label; }).join('/'));
  if (doneBtn) p.onBtn('done');
  ok(!!p.askBox, '完成数棋先问一句');
  ok(!!p.askBox && p.askBox.title === '收枰点目', '确认框为收枰点目', p.askBox ? p.askBox.title : '');
  ok(!!p.askBox && p.askBox.okText === '数棋', '确认键文案', p.askBox ? p.askBox.okText : '');
  if (p.askBox && p.askBox.onOk) p.askBox.onOk();
  return p.over || {};
}

(function () {
  /* ---- 一、停一手进数棋 ---- */
  title('停一手进数棋');
  {
    const { p } = boot();
    ok(load(p, 1) !== false, '灌入「已停一手」的局面');
    ok(p.L.btns.some(function (b) { return b.id === 'pass'; }), '控条有停一手');

    p.onBtn('pass');
    ok(!!p.leaveLocked, '数棋期间禁离场');
    ok(p.leaveLockMsg.indexOf('数棋') >= 0, '禁足提示说明原因', p.leaveLockMsg);
    ok(!!p.offerLocked, '数棋期间禁发起礼数');
    ok(String(p.tip).indexOf('数棋') >= 0, '状态行切到数棋', p.tip);

    /* 数棋时点空点不该落子 */
    const before = p.engine.moves();
    tapGo(p, 3, 3);
    ok(p.engine.moves() === before, '数棋点空点不落子', String(p.engine.moves()));
    ok(String(p.tip).indexOf('已有棋子') < 0, '也不报落子提示');
  }

  /* ---- 二、手算：黑 3 · 白 8.5，落后者为黑 ---- */
  title('数子结果（不标死子）');
  {
    const { p } = boot();
    load(p, 1);
    p.onBtn('pass');
    const over = finishScore(p);

    ok(!!over.result, '数棋完成即终局');
    ok(over.result === 'lose', '执黑落后判负', over.result);
    ok(over.title.indexOf('落后 6.5 子') >= 0, '落后 6.5 子（3 - 9.5）', over.title);
    ok(over.sub.indexOf('黑 3') >= 0, '黑 3 子目', over.sub);
    ok(over.sub.indexOf('白 9.5') >= 0, '白 9.5（2 子 + 贴目 7.5）', over.sub);
    ok(over.sub.indexOf('7.5') >= 0, '贴目在旁注里', over.sub);
    ok(!p.leaveLocked, '终局后解除禁足');
    ok(!p.offerLocked, '终局后解除礼数锁');
  }

  /* ---- 三、标白子为死子：白少一子，差距收窄 ---- */
  title('标死子');
  {
    const { p } = boot();
    load(p, 1);
    p.onBtn('pass');
    tapGo(p, 6, 6);                     /* 点白子标死 */
    const over = finishScore(p);

    ok(over.sub.indexOf('白 8.5') >= 0, '标死后白少一子', over.sub);
    ok(over.title.indexOf('落后 5.5 子') >= 0, '差距由 6.5 收到 5.5', over.title);
  }

  /* ---- 四、标了再取消：结果回到原样（toggle 生效） ---- */
  title('标死子可取消');
  {
    const { p } = boot();
    load(p, 1);
    p.onBtn('pass');
    tapGo(p, 6, 6);
    tapGo(p, 6, 6);                     /* 再点一次取消 */
    const over = finishScore(p);

    ok(over.sub.indexOf('白 9.5') >= 0, '取消后白又回 9.5', over.sub);
    ok(over.title.indexOf('落后 6.5 子') >= 0, '差距回到 6.5', over.title);
  }

  /* ---- 五、数棋中「形势」不与数子打架 ---- */
  title('数棋中形势被忽略');
  {
    const { p } = boot();
    load(p, 1);
    p.onBtn('pass');
    const tip = p.tip;
    p.onBtn('analysis');
    ok(p.tip === tip, '数棋中点形势不插话', String(p.tip));
    ok(!p.askBox, '也不弹浮层');
  }

  /* ---- 六、未停过手时不能直接进数棋 ---- */
  title('单次停一手不进数棋');
  {
    const { p } = boot();
    load(p, 0);
    p.onBtn('pass');
    ok(!p.leaveLocked, '只停一手不锁离场');
    ok(p.L.btns.some(function (b) { return b.id === 'pass'; }), '控条仍是常规按钮');
  }

  done();
})();
