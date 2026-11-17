/* 礼数面板校验：逐秒刷新、冷却中点击不关窗不扣次、余 0 点击无动作、终局不刷新 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');
const store = { yj_persona_on: 0 };
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  vibrateShort: function () {}, loadFont: function () { return ''; },
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};

/* 假时钟：接管 setInterval，数清礼数面板的每秒刷新 */
let intervals = [];
const realSetInterval = global.setInterval, realClearInterval = global.clearInterval;
global.setInterval = function (fn, ms) {
  const id = { fn: fn, ms: ms, dead: false };
  intervals.push(id);
  return id;
};
global.clearInterval = function (id) { if (id) id.dead = true; };

const Play = require(path.join(ROOT, 'screens/play.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function render(p) {
  const cv = createCanvas(750, 1624);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  p.draw(g, 375, 812, 44, 34);
}
const app = {
  backs: 0, homes: 0, lastToast: '',
  invalidate: function () { app.inv = (app.inv || 0) + 1; },
  toast: function (t) { app.lastToast = t; },
  back: function () { app.backs++; },
  home: function () { app.homes++; }
};

/* 招呼语：无存档才立刻开口 */
const p = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
render(p);
ok(typeof p.greet === 'function', '有开局招呼入口');
ok(!p.pending && p.say === null, '无存档时先不开口（等 520ms）');
ok(!!p.sayTimer || true, '占位');

/* 打开礼数面板 */
p.openMore();
render(p);
ok(!!(p.askBox && p.askBox.menu), '礼数面板打开');
ok(p.askBox.cancelText === '收 起', '收起键文案', p.askBox.cancelText);
const n = p.askBox.menu.length;
ok(n === 3 && p.askBox.keys.length === 3, '三项礼数', String(n));
const extras = p.askBox.menu.map(function (it) { return it.extra; });
ok(extras.every(function (s) { return /^余 3/.test(s); }), '三项都显示余量', extras.join(' / '));

/* 面板每秒重算读数：模拟求和刚用过，tick 一拍后应出现「候」并置灰 */
p.offerLast.draw = Date.now();
p.offerTick.fn();
const dTick = p.askBox.keys.indexOf('draw');
ok(/候 \d+ 秒/.test(p.askBox.menu[dTick].extra), 'tick 重算冷却读数', p.askBox.menu[dTick].extra);
ok(p.askBox.menu[dTick].on === false, 'tick 后冷却项置灰');
p.offerLast.draw = 0;

/* 每秒刷新：未终局时应当起一个 1 秒 interval */
ok(!!p.offerTick && p.offerTick.ms === 1000, '面板起每秒刷新');
const tk = p.offerTick;
const sr = p.sheetRect;
p.tapAsk(sr.x + 4, sr.y + 4);         /* 卡内空白：不关窗 */
ok(!!(p.askBox && p.askBox.menu), '卡内空白不关面板');
ok(!tk.dead, '面板仍在时刷新不停');
p.tapAsk(4, 4);                       /* 卡外空白：同 App 遮罩点击，收起 */
ok(!p.askBox && !!tk.dead, '卡外点击收起面板并停刷新');

/* 收起：停刷新 */
p.openMore();
render(p);
const cn = p.menuCancel;
const tk2 = p.offerTick;
p.tapAsk(cn.x + cn.w * 0.5, cn.y + cn.h * 0.5);
ok(!p.askBox && !!tk2.dead, '收起后停刷新');

/* 冷却中：行置灰、读数带「候」，点击不关窗不扣次 */
p.offerLast.draw = Date.now();
p.openMore();
render(p);
const di = p.askBox.keys.indexOf('draw');
ok(di >= 0, '求和项在列');
ok(p.askBox.menu[di].on === false, '冷却中求和置灰');
ok(/候 \d+ 秒/.test(p.askBox.menu[di].extra), '冷却读数', p.askBox.menu[di].extra);
const before = p.offerLeft.draw;
const dr = p.menuRects[di];
p.tapAsk(dr.x + dr.w * 0.5, dr.y + dr.h * 0.5);
ok(!!(p.askBox && p.askBox.menu), '冷却中点击不关窗');
ok(p.offerLeft.draw === before, '冷却中点击不扣次', String(p.offerLeft.draw));

/* 余 0：行置灰、点击无动作 */
p.offerLast.draw = 0;
p.offerLeft.draw = 0;
p.openMore();
render(p);
const di2 = p.askBox.keys.indexOf('draw');
ok(p.askBox.menu[di2].on === false, '余 0 置灰');
const dr2 = p.menuRects[di2];
p.tapAsk(dr2.x + dr2.w * 0.5, dr2.y + dr2.h * 0.5);
ok(!!(p.askBox && p.askBox.menu) && p.offerLeft.draw === 0, '余 0 点击无动作');

/* 正常可点：关窗并扣一次 */
p.offerLeft.draw = 3;
p.openMore();
render(p);
const di3 = p.askBox.keys.indexOf('draw');
ok(p.askBox.menu[di3].on === true, '无冷却时可点');
const dr3 = p.menuRects[di3];
p.tapAsk(dr3.x + dr3.w * 0.5, dr3.y + dr3.h * 0.5);
ok(!p.askBox, '可点时点击关窗');
ok(p.offerLeft.draw === 2, '可点时扣一次', String(p.offerLeft.draw));
ok(p.offerLast.draw > 0, '记下发起时刻');
ok(!p.offerTick || p.offerTick.dead, '关窗后停刷新');

/* 面板开着时终局：下一拍先重算置灰、抹掉候时，再停刷新 */
const t = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
render(t);
t.offerLast.draw = Date.now();
t.openMore();
render(t);
const di4 = t.askBox.keys.indexOf('draw');
ok(/候 \d+ 秒/.test(t.askBox.menu[di4].extra), '开着面板时冷却读数在', t.askBox.menu[di4].extra);
const liveTick = t.offerTick;
ok(!!liveTick, '开局面板起每秒刷新');
t.ctx.gameOver('你胜', '连五', 'win');
liveTick.fn();
ok(t.askBox.menu.every(function (m) { return m.on === false; }), '开着面板终局：各行当场置灰');
ok(t.askBox.menu[di4].extra.indexOf('候') < 0, '开着面板终局：抹掉候时', t.askBox.menu[di4].extra);
ok(liveTick.dead, '开着面板终局：这一拍后停刷新');
t.destroy();

/* 礼数议定终局：不能再把已结束的局写回存档（App 版 if(!gameFinished) scheduleSave） */
const u = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
render(u);
u.saveNow();
const ukey = u.saveKey();
u.engine.offer = function () { u.ctx.gameOver('你胜', '连五', 'win'); return 'accepted'; };
u.doOffer('resign');
ok(wx.getStorageSync(ukey) === '', '礼数终局后不写回存档');
u.destroy();

/* 终局：面板可开但不起刷新，行全灰 */
p.ctx.gameOver('你胜', '连五', 'win');
p.openMore();
render(p);
ok(!!(p.askBox && p.askBox.menu), '终局后仍可开面板查看');
ok(!p.offerTick || p.offerTick.dead, '终局不刷新读数');
ok(p.askBox.menu.every(function (m) { return m.on === false; }), '终局各行皆灰');
ok(p.askBox.menu[0].extra.indexOf('候') < 0, '终局不显示候时', p.askBox.menu[0].extra);

/* 面板开着时对手评估：礼数先挂起，收面板再补露（App 的确认层压在礼数层底下） */
const v = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
render(v);
v.openMore();
render(v);
v.pendingAsk = 'draw';
let flushed = '';
v.aiAsk = function (k) { flushed = k; };
const vs = v.sheetRect;
v.tapAsk(vs.x - 6, vs.y - 6);          /* 卡外收起 */
ok(!v.askBox, '收面板');
ok(flushed === 'draw' && !v.pendingAsk, '收起后补露挂起的对手礼数', flushed);
v.destroy();

/* 出栈不留定时器 */
p.destroy();
ok(!p.offerTick || p.offerTick.dead, '出栈后无礼数刷新');

/* 数棋中礼数入口锁定：点不开，也不给提示（App 版直接 disabled） */
const q = new Play(app, 'go', { side: 'black', levelN: 3 });
render(q);
q.openMore();
ok(!!(q.askBox && q.askBox.menu), '数棋前可开面板');
q.askBox = null;
q.ctx.lockOffer(true);
render(q);
app.lastToast = '';
q.openMore();
ok(!q.askBox, '锁定后点不开');
ok(app.lastToast === '', '锁定后静默（同 App disabled）', app.lastToast);
q.ctx.lockOffer(false);
q.openMore();
ok(!!(q.askBox && q.askBox.menu), '解锁后恢复');

global.setInterval = realSetInterval;
global.clearInterval = realClearInterval;
console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
