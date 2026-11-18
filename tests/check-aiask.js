/* 对手主动发起礼数：全链路校验（开口 → 弹窗 → 应下/不允 → 结算） */
const path = require('path');
const ROOT = require('path').join(__dirname, '..');

let NOW = 1700000000000;
const timers = [];
let seq = 1;
global.setTimeout = function (fn, ms) {
  const t = { id: seq++, fn: fn, ms: ms || 0, at: NOW };
  timers.push(t);
  return t.id;
};
global.clearTimeout = function (id) {
  const i = timers.findIndex(function (t) { return t.id === id; });
  if (i >= 0) timers.splice(i, 1);
};
const realNow = Date.now;
Date.now = function () { return NOW; };
function flush(dt) {
  const target = NOW + dt;
  for (;;) {
    let pick = -1, best = Infinity;
    for (let i = 0; i < timers.length; i++) {
      const due = timers[i].at + timers[i].ms;
      if (due <= target && due < best) { best = due; pick = i; }
    }
    if (pick < 0) break;
    const t = timers.splice(pick, 1)[0];
    NOW = Math.max(NOW, t.at + t.ms);
    t.fn();
  }
  NOW = target;
}

const store = { yj_persona_on: 1 };
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  vibrateShort: function () {}, loadFont: function () { return ''; },
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};
const Play = require(path.join(ROOT, 'screens/play.js'));
const Persona = require(path.join(ROOT, 'engine/persona.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const app = { invalidate: function () {}, toast: function () {}, back: function () {} };

Persona.setOn(true);
const p = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
flush(600);
p.say = null;
timers.length = 0;

/* ---- 对手求和 ---- */
const before = p.aiOfferLeft.draw;
p.ctx.aiAsk('draw');
ok(p.say && p.say.text, '对手发起礼数先开口', p.say && p.say.text);
ok(p.aiOfferLeft.draw === before - 1, '对手余策扣一次', before + ' → ' + p.aiOfferLeft.draw);
ok(!p.askBox, '气泡未走完不弹窗');
flush(p.say.dur + 50);
ok(!!p.askBox, '气泡展示完才弹窗');
ok(p.askBox && p.askBox.title === '对 手 求 和', '标题对', p.askBox && p.askBox.title);
ok(p.askBox && p.askBox.okText === '允和', '确认键「允和」');
ok(p.askBox && p.askBox.cancelText === '再战', '取消键「再战」');

/* ---- 不允：回一句、继续对局 ---- */
p.say = null;
let called = null;
p.askBox.onCancel = function () { called = 'cancel'; p.afterReply('draw', false); };
p.askBox.onCancel();
ok(called === 'cancel', '取消键走到 onCancel');
ok(p.say && p.say.text, '拒绝后回一句', p.say && p.say.text);
flush(p.say.dur + 50);
ok(!p.over, '拒绝后不结算，继续对局');

/* ---- 同一种礼数冷却中不再发起 ---- */
timers.length = 0;
const left2 = p.aiOfferLeft.draw;
p.aiAsk('draw');
ok(p.aiOfferLeft.draw === left2, '冷却中不再扣余量', String(p.aiOfferLeft.draw));

/* ---- 应下：结算 ---- */
flush(40000);                             /* 等冷却过去 */
p.say = null;
p.ctx.aiAsk('resign');
flush((p.say ? p.say.dur : 0) + 50);
ok(!!p.askBox && p.askBox.title === '对 手 认 输', '对手认输弹窗', p.askBox && p.askBox.title);
ok(p.askBox && p.askBox.okText === '纳 降', '确认键「纳 降」');
ok(p.askBox && p.askBox.cancelText === '再 战', '取消键「再 战」');
p.askBox.onOk();
ok(!!p.say, '应下后先回一句', p.say && p.say.text);
flush((p.say ? p.say.dur : 0) + 50);
ok(!!p.over, '应下后结算');
ok(p.over && p.over.result === 'win', '对手认输 → 玩家胜', p.over && p.over.title);

/* ---- 结算后不再发起 ---- */
p.askBox = null;
const left3 = p.aiOfferLeft.surrender;
p.aiAsk('surrender');
ok(p.aiOfferLeft.surrender === left3, '结算后不再发起礼数');

p.destroy();
ok(timers.length === 0, '出栈后无遗留定时器');

/* ---- 台词作铺垫的等待：按字数线性，最多 2400ms ---- */
const holdShort = p.holdOf('一句');
const holdLong = p.holdOf('这是一句用来把字数顶到上限的对手台词样例，恰好二十五个字符长度');
ok(holdShort >= 1900 && holdShort <= 2400, '短句等待在 1.9~2.4 秒', String(holdShort));
ok(holdLong <= 2400, '长句等待封顶 2.4 秒', String(holdLong));
ok(holdLong > holdShort, '字数越多等得越久');

/* ---- 三策略面板：同 App 版，围棋也保留招降，冷却读数逐秒走 ---- */
const g = new Play(app, 'go', { side: 'black', levelN: 3 });
g.say = null;
g.offerLast.surrender = NOW - 5500;
g.openMore();
ok(g.askBox.menu.length === 3 && g.askBox.menu[2].text === '招降',
  '围棋也是三策略', g.askBox.menu.map(function (m) { return m.text; }).join('/'));
ok(g.askBox.keys.length === 3, 'AI·余策三列', String(g.askBox.keys.length));
ok(g.askBox.menu[2].extra === '余 3 · 候 55 秒', '招降冷却读数', g.askBox.menu[2].extra);
NOW += 1000;
g.refreshOfferMenu();
ok(g.askBox.menu[2].extra === '余 3 · 候 54 秒', '冷却每秒递减', g.askBox.menu[2].extra);
g.stopOfferTick();
NOW += 55000;
g.refreshOfferMenu();
ok(g.askBox.menu[2].on === true && g.askBox.menu[2].extra === '余 3',
  '冷却归零恢复可点', g.askBox.menu[2].extra + ' on=' + g.askBox.menu[2].on);
g.destroy();

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
Date.now = realNow;
process.exit(fail ? 1 : 0);
