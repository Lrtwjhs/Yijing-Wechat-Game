/* 弈境五棋冒烟：在 Node 里用真实 Canvas 上下文跑引擎与壳，不是只看语法 */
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

/* 壳需要的 app 桩 */
function makeApp() {
  let dirty = 0;
  return {
    invalidate: function () { dirty++; },
    toast: function () {},
    back: function () { this.backed = true; },
    get dirty() { return dirty; },
    openGame: function () {}
  };
}

/* 在给定屏宽下渲染一屏，返回 {ctx, W, H} */
function renderOnce(screen, W, H) {
  const cv = createCanvas(W * 2, H * 2);
  const ctx = cv.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  screen.draw(ctx, W, H, 44, 34);
  return { ctx: ctx, W: W, H: H, cv: cv };
}

async function testGame(id, side, tapFn, expectStones) {
  const app = makeApp();
  const p = new Play(app, id, { side: side, levelN: 3 });
  check(id + ' 实例创建', !!p.engine);

  /* 三档屏幕各画一屏 */
  const sizes = [[320, 568], [375, 812], [430, 932]];
  for (let i = 0; i < sizes.length; i++) {
    let ok = true;
    try { renderOnce(p, sizes[i][0], sizes[i][1]); } catch (e) { ok = false; console.log('    绘制异常: ' + e.message); }
    check(id + ' 绘制 ' + sizes[i][0] + 'x' + sizes[i][1], ok);
  }

  const L = p.L;
  check(id + ' 棋盘矩形合法', !!L && L.board.w > 100 && L.board.h > 100,
    'board=' + (L ? Math.round(L.board.w) + 'x' + Math.round(L.board.h) : 'null'));

  /* 落一手 */
  const before = p.engine.snapshot();
  const n0 = before.n;
  const pt = tapFn(L);
  p.onTap(pt.x, pt.y);
  await sleep(60);
  const mid = p.engine.snapshot();
  check(id + ' 玩家落子生效', mid.n > n0, n0 + ' → ' + mid.n);

  /* 等 AI 应手 */
  await sleep(1400);
  const after = p.engine.snapshot();
  check(id + ' AI 应手', after.n > mid.n, mid.n + ' → ' + after.n);
  if (expectStones) check(id + ' 盘面棋子数合理', countStones(after.bd) >= expectStones, 'stones=' + countStones(after.bd));

  /* 存档往返 */
  const snap = p.engine.snapshot();
  const okRestore = p.engine.restore(snap) !== false;
  check(id + ' 存档往返', okRestore);
  const again = p.engine.snapshot();
  check(id + ' 存档后手数一致', again.n === snap.n, snap.n + ' / ' + again.n);

  /* 悔棋 */
  const nBeforeUndo = p.engine.snapshot().n;
  p.engine.undo();
  await sleep(40);
  /* 悔棋走二次确认：浮层按钮矩形在绘制时算，故先画一屏再点确定 */
  if (p.askBox) {
    renderOnce(p, 375, 812);
    p.onTap(p.askOk.x + 5, p.askOk.y + 5);
    await sleep(80);
  }
  const nAfterUndo = p.engine.snapshot().n;
  check(id + ' 悔棋回退', nAfterUndo < nBeforeUndo, nBeforeUndo + ' → ' + nAfterUndo);

  /* 重开 */
  p.engine.restart();
  await sleep(40);
  const fresh = p.engine.snapshot();
  check(id + ' 重开清盘', countStones(fresh.bd) <= 4, 'stones=' + countStones(fresh.bd));

  /* 礼数：认输必被裁决（不崩即可） */
  let offerOk = true;
  try { p.engine.offer('resign'); } catch (e) { offerOk = false; console.log('    礼数异常: ' + e.message); }
  check(id + ' 礼数裁决不崩', offerOk);

  /* 再画一屏，确认带浮层时也能画 */
  let ok2 = true;
  try { renderOnce(p, 375, 812); } catch (e) { ok2 = false; console.log('    浮层绘制异常: ' + e.message); }
  check(id + ' 浮层态绘制', ok2);
}

function countStones(bd) {
  let n = 0;
  for (let i = 0; i < bd.length; i++) if (bd[i]) n++;
  return n;
}

async function main() {
  console.log('=== 五子棋 ===');
  await testGame('gomoku', 'black', function (L) {
    return { x: L.board.x + L.board.w * 0.5, y: L.board.y + L.board.h * 0.5 };
  }, 2);

  console.log('\n=== 黑白棋 ===');
  await testGame('reversi', 'black', function (L) {
    /* 初始四子占 (3,3)(3,4)(4,3)(4,4)，黑先的合法点是 (2,3)：夹住 (3,3) 白子到 (4,3) 黑子 */
    return { x: L.board.x + (3 + 0.5) / 8 * L.board.w, y: L.board.y + (2 + 0.5) / 8 * L.board.h };
  }, 5);

  console.log('\n=== 黑白棋执白（AI 先行）===');
  const app2 = makeApp();
  const pw = new Play(app2, 'reversi', { side: 'white', levelN: 2 });
  await sleep(1200);
  const sw = pw.engine.snapshot();
  check('黑白棋执白时 AI 先行', countStones(sw.bd) > 4, 'stones=' + countStones(sw.bd));

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}

main().catch(function (e) {
  console.log('测试脚本异常: ' + e.stack);
  process.exit(1);
});
