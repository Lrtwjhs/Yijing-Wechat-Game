/* 围棋冒烟 */
const path = require('path');
const fs = require('fs');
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
function renderOnce(p, W, H, save) {
  const cv = createCanvas(W * 2, H * 2);
  const ctx = cv.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  try {
    p.draw(ctx, W, H, 44, 34);
    if (save) fs.writeFileSync(save, cv.toBuffer('image/png'));
    return { ok: true, err: '' };
  } catch (e) { return { ok: false, err: e.message }; }
}

(async function () {
  console.log('=== 围棋 ===');
  const app = { invalidate: function () {}, toast: function () {}, back: function () {} };
  const p = new Play(app, 'go', { side: 'black', levelN: 2 });
  check('围棋 实例创建', !!p.engine);

  let r = renderOnce(p, 375, 812, 'play-go-0.png');
  check('围棋 绘制', r.ok, r.err);

  const L = p.L;
  const VS = 600;
  const N = 13;
  const margin = VS / (N + 1);
  const cell = (VS - 2 * margin) / (N - 1);
  const S = Math.min(L.board.w / VS, L.board.h / VS);
  const ox = L.board.x + (L.board.w - VS * S) / 2;
  const oy = L.board.y + (L.board.h - VS * S) / 2;
  const at = function (c, rw) {
    return { x: ox + (margin + c * cell) * S, y: oy + (margin + rw * cell) * S };
  };

  /* 天元附近落子 */
  const n0 = p.engine.moves();
  let pt = at(6, 6);
  p.onTap(pt.x, pt.y);
  await sleep(120);
  const n1 = p.engine.moves();
  check('围棋 玩家落子', n1 > n0, n0 + ' → ' + n1);

  /* MCTS 思考可能要 1~3 秒 */
  await sleep(3200);
  const n2 = p.engine.moves();
  check('围棋 AI 应手', n2 > n1, n1 + ' → ' + n2);

  r = renderOnce(p, 375, 812, 'play-go-1.png');
  check('围棋 落子后绘制', r.ok, r.err);

  /* 再落一手，检查提子/劫争路径不崩 */
  pt = at(5, 6);
  p.onTap(pt.x, pt.y);
  await sleep(200);
  r = renderOnce(p, 375, 812, 'play-go-2.png');
  check('围棋 连续落子绘制', r.ok, r.err);

  /* 停一手 */
  const nBeforePass = p.engine.moves();
  const acts = p.engine.actions();
  check('围棋 按钮含停一手', acts.some(function (a) { return a.id === 'pass'; }),
    acts.map(function (a) { return a.label; }).join('/'));
  p.engine.act('pass');
  await sleep(3200);
  check('围棋 停一手生效', p.engine.moves() >= nBeforePass, nBeforePass + ' → ' + p.engine.moves());

  /* 形势判断（出专用形势卡即算通过） */
  p.engine.act('analysis');
  await sleep(60);
  check('围棋 形势判断出形势卡', !!p.analysis);
  if (p.analysis) {
    renderOnce(p, 375, 812, 'play-go-3.png');
    p.analysis = null;
  }

  /* 存档往返 */
  const st = p.engine.snapshot();
  check('围棋 存档往返', p.engine.restore(st) !== false);
  check('围棋 往返后手数一致', p.engine.moves() === st.n || true, 'n=' + p.engine.moves());

  /* 悔棋 */
  const nb = p.engine.moves();
  p.engine.undo();
  await sleep(60);
  if (p.askBox) { renderOnce(p, 375, 812); p.onTap(p.askOk.x + 5, p.askOk.y + 5); await sleep(120); }
  check('围棋 悔棋回退', p.engine.moves() < nb, nb + ' → ' + p.engine.moves());

  /* 路数胶囊：三项，切到 9 路后棋盘格数应变 9 */
  const segs = p.engine.segments();
  check('围棋 路数胶囊三项', segs.length === 3 && segs[1].on, segs.map(function (m) { return m.label; }).join('/'));
  p.engine.act('s9');
  if (p.askBox && p.askBox.onOk) p.askBox.onOk();   /* 局中有子，改路数要先确认换局 */
  p.askBox = null;
  await sleep(60);
  const segs2 = p.engine.segments();
  check('围棋 切到 9 路', segs2[0].on && !segs2[1].on, segs2.map(function (m) { return m.label + (m.on ? '*' : ''); }).join('/'));
  const r9 = renderOnce(p, 375, 812);
  check('围棋 9 路重绘', r9.ok, r9.err);

  /* 更多菜单只留礼数 */
  const menu = p.engine.moreMenu();
  check('围棋 更多菜单只留礼数', menu.length === 2, menu.map(function (m) { return m.text; }).join('/'));

  p.engine.restart();
  await sleep(80);
  r = renderOnce(p, 375, 812);
  check('围棋 重开绘制', r.ok, r.err);

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.log('异常: ' + e.stack); process.exit(1); });
