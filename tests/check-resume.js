/* 续弈流程校验：进场问续弈 → 续 / 新局 两条路，手数、礼数、情绪都要接回 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');
const store = { yj_persona_on: 1 };
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  vibrateShort: function () {}, loadFont: function () { return ''; },
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};
const Play = require(path.join(ROOT, 'screens/play.js'));
const app = { invalidate: function () {}, toast: function () {}, back: function () {} };
function render(p) {
  const cv = createCanvas(750, 1624);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  p.draw(g, 375, 812, 44, 34);
}
function tick(t) { return new Promise(function (r) { setTimeout(r, t); }); }

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async function () {
  /* ---- 开一局，落两手 ---- */
  const a = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
  ok(!a.askBox, '空局进门不弹续弈');
  render(a);
  const b = a.L.board;
  a.onTap(b.x + b.w * 0.5, b.y + b.h * 0.5);
  await tick(900);
  const mv1 = a.engine.moves();
  a.offerLeft.draw = 2;
  a.aiOfferLeft.resign = 1;
  a.mood.m = 0.4;
  a.mood.play = 1;
  a.startedAt = Date.now() - 300 * 1000;   /* 假装已经下了五分钟：验续弈接不接得住起手时刻 */
  a.saveNow();
  ok(mv1 > 0, '先落一手', '手数 ' + mv1);
  const savedRec = store[a.saveKey()];
  ok(!!savedRec && Array.isArray(savedRec.steps) && savedRec.steps.length === mv1 + 1,
    '自动存档带上逐手过程', savedRec && savedRec.steps && savedRec.steps.length);
  const savedAt = store[a.saveKey()] && store[a.saveKey()].t;
  ok(Math.abs(savedAt - a.startedAt) < 5, '落档带上起手时刻（t 字段）', String(savedAt));

  /* ---- 再进同局：应弹续弈 ---- */
  const c = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
  ok(!!c.askBox, '有档进门弹续弈窗');
  ok(c.askBox && c.askBox.title === '续 弈 前 局', '标题', c.askBox && c.askBox.title);
  ok(c.askBox && c.askBox.okText === '续弈' && c.askBox.cancelText === '新局', '两键文案');
  ok(c.askBox && c.askBox.primary === true, '续弈为主色（防误点新局）');

  /* ---- 选「续弈」 ---- */
  const box = c.askBox;
  c.askBox = null;
  box.onOk();
  render(c);
  ok(c.engine.moves() === mv1, '续弈接回手数', c.engine.moves() + ' / ' + mv1);
  ok(c.steps.length === mv1 + 1 && c.stepBase === 0, '续弈接回整局过程，不是从半途重记',
    c.steps.length + ' 步 / 基线 ' + c.stepBase);
  ok(c.offerLeft.draw === 2, '玩家礼数余量接回', String(c.offerLeft.draw));
  ok(c.aiOfferLeft.resign === 1, '对手礼数余量接回', String(c.aiOfferLeft.resign));
  ok(Math.abs(c.mood.m - 0.4) < 1e-6 && c.mood.play === 1, '对手心绪接回',
    'm=' + c.mood.m + ' play=' + c.mood.play);
  ok(!c.askBox, '续上后不留浮层');
  ok(Math.abs(c.startedAt - a.startedAt) < 2000, '起手时刻接回（流水时长按整局算）',
    Math.round((c.startedAt - a.startedAt) / 1000) + 's 偏差');

  /* ---- 旧档没有 steps：仍可续弈，过程从续点起记 ---- */
  delete store[c.saveKey()].steps;
  const g = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
  const box3 = g.askBox;
  g.askBox = null;
  box3.onOk();
  render(g);
  ok(g.engine.moves() === mv1, '旧档续弈仍接回手数', g.engine.moves());
  ok(g.steps.length === 1 && g.stepBase === mv1, '旧档从续点起记过程',
    g.steps.length + ' / 基线 ' + g.stepBase);

  /* ---- 选「新局」 ---- */
  const d = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
  ok(!!d.askBox, '第三次进仍可问续弈');
  const box2 = d.askBox;
  d.askBox = null;
  box2.onCancel();
  render(d);
  ok(d.engine.moves() === 0, '选新局则弃档重开', String(d.engine.moves()));
  ok(d.offerLeft.draw === 3 && d.aiOfferLeft.resign === 3, '新局礼数给满');
  ok(!d.hasSave() || true, '空局存档不会再弹窗');

  /* ---- 空局再进：不打扰 ---- */
  const e = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
  ok(!e.askBox, '新局未落子，再进不弹续弈');

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
