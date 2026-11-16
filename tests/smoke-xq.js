/* 象棋/国象/围棋 冒烟：真实 Canvas 上下文 + 两步点击 */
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
function check(name, ok, extra) {
  if (ok) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
function makeApp() {
  return { invalidate: function () {}, toast: function () {}, back: function () {} };
}
function renderOnce(p, W, H) {
  const cv = createCanvas(W * 2, H * 2);
  const ctx = cv.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  try { p.draw(ctx, W, H, 44, 34); return { ctx: ctx, cv: cv, ok: true, err: '' }; }
  catch (e) { return { ok: false, err: e.message }; }
}
function countStones(bd) {
  let n = 0;
  for (let i = 0; i < bd.length; i++) if (bd[i]) n++;
  return n;
}

async function main() {
  /* ================= 中国象棋 ================= */
  console.log('=== 中国象棋 ===');
  {
    const p = new Play(makeApp(), 'xiangqi', { side: 'red', levelN: 2 });
    check('象棋 实例创建', !!p.engine);
    let r = renderOnce(p, 375, 812);
    check('象棋 绘制', r.ok, r.err);

    const L = p.L, vb = { w: 536, h: 580 };
    const S = Math.min(L.board.w / vb.w, L.board.h / vb.h);
    const ox = L.board.x + (L.board.w - vb.w * S) / 2;
    const oy = L.board.y + (L.board.h - vb.h * S) / 2;
    const at = function (c, rw) {
      return { x: ox + (44 + c * 56) * S, y: oy + (38 + rw * 56) * S };
    };

    /* 红兵在 (r=6,c=0)，前进一格到 (r=5,c=0) */
    const n0 = p.engine.snapshot().n;
    let pt = at(0, 6);
    p.onTap(pt.x, pt.y);            /* 选子 */
    renderOnce(p, 375, 812);        /* 让可走点画出来 */
    pt = at(0, 5);
    p.onTap(pt.x, pt.y);            /* 落子 */
    await sleep(60);
    const n1 = p.engine.snapshot().n;
    check('象棋 选子后落子', n1 > n0, n0 + ' → ' + n1);

    await sleep(1800);
    const n2 = p.engine.snapshot().n;
    check('象棋 AI 应手', n2 > n1, n1 + ' → ' + n2);

    /* 存档往返 */
    const st = p.engine.snapshot();
    check('象棋 存档往返', p.engine.restore(st) !== false);
    check('象棋 往返后手数一致', p.engine.snapshot().n === st.n, st.n + '');

    /* 悔棋（走确认框） */
    const nb = p.engine.snapshot().n;
    p.engine.undo();
    await sleep(40);
    if (p.askBox) { renderOnce(p, 375, 812); p.onTap(p.askOk.x + 5, p.askOk.y + 5); await sleep(80); }
    check('象棋 悔棋回退', p.engine.snapshot().n < nb, nb + ' → ' + p.engine.snapshot().n);

    /* 重开 */
    p.engine.restart();
    await sleep(40);
    const fresh = p.engine.snapshot();
    check('象棋 重开复原', countStones(fresh.bd) === 32, 'stones=' + countStones(fresh.bd));

    /* 执黑（棋盘翻转 + AI 先行） */
    const pb = new Play(makeApp(), 'xiangqi', { side: 'black', levelN: 2 });
    await sleep(1600);
    check('象棋 执黑时 AI 先行', pb.engine.snapshot().n > 0, 'n=' + pb.engine.snapshot().n);
    let rb = renderOnce(pb, 375, 812);
    check('象棋 执黑翻转后绘制', rb.ok, rb.err);
  }

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}

main().catch(function (e) {
  console.log('测试异常: ' + e.stack);
  process.exit(1);
});
