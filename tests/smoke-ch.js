/* 国际象棋冒烟 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');

const ROOT = require('path').join(__dirname, '..');
const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  vibrateShort: function () {},
  loadFont: function () { return ''; },
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};
const T = require(path.join(ROOT, 'theme.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

let pass = 0, fail = 0;
function check(n, ok, ex) {
  if (ok) { pass++; console.log('PASS  ' + n + (ex ? '  ' + ex : '')); }
  else { fail++; console.log('FAIL  ' + n + (ex ? '  ' + ex : '')); }
}
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
function renderOnce(p, W, H) {
  const cv = createCanvas(W * 2, H * 2);
  const ctx = cv.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  try { p.draw(ctx, W, H, 44, 34); return { ok: true, err: '' }; }
  catch (e) { return { ok: false, err: e.message, cv: cv, ctx: ctx }; }
}
function stones(bd) { let n = 0; for (let i = 0; i < bd.length; i++) if (bd[i]) n++; return n; }

(async function () {
  console.log('=== 国际象棋 ===');
  const p = new Play({ invalidate: function () {}, toast: function () {}, back: function () {} }, 'chess', { side: 'white', levelN: 2 });
  check('国象 实例创建', !!p.engine);
  let r = renderOnce(p, 375, 812);
  check('国象 绘制', r.ok, r.err);

  const L = p.L, VB = 504;
  const S = Math.min(L.board.w / VB, L.board.h / VB);
  const ox = L.board.x + (L.board.w - VB * S) / 2;
  const oy = L.board.y + (L.board.h - VB * S) / 2;
  const at = function (c, rw) {
    return { x: ox + (20 + c * 58 + 29) * S, y: oy + (20 + rw * 58 + 29) * S };
  };

  /* e2-e4：白兵 (r=6,c=4) → (r=4,c=4) */
  const n0 = p.engine.snapshot().n;
  let pt = at(4, 6);
  p.onTap(pt.x, pt.y);
  renderOnce(p, 375, 812);
  pt = at(4, 4);
  p.onTap(pt.x, pt.y);
  await sleep(80);
  const n1 = p.engine.snapshot().n;
  check('国象 白兵推进', n1 > n0, n0 + ' → ' + n1);

  await sleep(1800);
  const n2 = p.engine.snapshot().n;
  check('国象 AI 应手', n2 > n1, n1 + ' → ' + n2);

  const st = p.engine.snapshot();
  check('国象 存档往返', p.engine.restore(st) !== false);
  check('国象 往返后手数一致', p.engine.snapshot().n === st.n, st.n + '');

  const nb = p.engine.snapshot().n;
  p.engine.undo();
  await sleep(40);
  if (p.askBox) { renderOnce(p, 375, 812); p.onTap(p.askOk.x + 5, p.askOk.y + 5); await sleep(80); }
  check('国象 悔棋回退', p.engine.snapshot().n < nb, nb + ' → ' + p.engine.snapshot().n);

  p.engine.restart();
  await sleep(40);
  const fresh = p.engine.snapshot();
  check('国象 重开复原', stones(fresh.bd) === 32, 'stones=' + stones(fresh.bd));

  /* 执黑：棋盘翻转 + AI 先行 */
  const pb = new Play({ invalidate: function () {}, toast: function () {}, back: function () {} }, 'chess', { side: 'black', levelN: 2 });
  await sleep(1600);
  check('国象 执黑时 AI 先行', pb.engine.snapshot().n > 0, 'n=' + pb.engine.snapshot().n);
  const rb = renderOnce(pb, 375, 812);
  check('国象 执黑翻转后绘制', rb.ok, rb.err);

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.log('异常: ' + e.stack); process.exit(1); });
