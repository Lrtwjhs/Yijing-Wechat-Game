/* 长考 / 玩家长考计时校验：用假时钟快进，验证节奏与句数上限 */
const path = require('path');
const ROOT = require('path').join(__dirname, '..');

/* ---- 假时钟 ---- */
let NOW = 1700000000000;
const realST = global.setTimeout, realCT = global.clearTimeout;
let fake = true;
const timers = [];
let seq = 1;
global.setTimeout = function (fn, ms) {
  if (!fake) return realST(fn, ms);
  const t = { id: seq++, fn: fn, ms: ms || 0, at: NOW };
  timers.push(t);
  return t.id;
};
global.clearTimeout = function (id) {
  const i = timers.findIndex(function (t) { return t.id === id; });
  if (i >= 0) { timers.splice(i, 1); return; }
  realCT(id);
};
const realNow = Date.now;
Date.now = function () { return NOW; };

/* 推进时间并执行到期定时器（不含 setInterval，故 sayTicker 不会打扰） */
function flush(dt) {
  const target = NOW + dt;
  let guard = 0;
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
    if (++guard > 400) throw new Error('flush 循环失控');
  }
  NOW = target;
}
function pending() { return timers.map(function (t) { return t.ms; }); }

/* ---- wx / app ---- */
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
const p = new Play(app, 'gomoku', { side: 'black', levelN: 1 });
ok(!!p.engine, '对局页建起');

/* 只留长考 / 陪话的定时器，丢掉开局招呼与 30 秒节拍 */
flush(600);
p.say = null;
timers.length = 0;

/* ---- AI 长考 ---- */
p.ctx.thinking(true);
const d1 = pending();
ok(d1.length === 1 && d1[0] === 3000, 'AI 思考起手 3 秒后才开口', JSON.stringify(d1));
flush(2900);
ok(!p.say, '未满 3 秒不冒话');
flush(200);
const s1 = p.say && p.say.text;
ok(!!s1, '满 3 秒说第一句', s1);
p.say = null;
flush(4000);
ok(!p.say, '两句之间 6.5 秒内不催');
flush(4000);
const s2 = p.say && p.say.text;
ok(!!s2, '隔 6.5 秒（±20%）说第二句', s2);
p.say = null;
flush(30000);
ok(!p.say, '单回合至多两句，之后不再打扰');

/* ---- 思考收声 ---- */
p.ctx.thinking(false);
ok(pending().length === 0, '一落子立刻收声，无遗留定时器');

/* ---- 玩家长考（入微：25 秒起话、至多三句） ---- */
p.ctx.status('AI 思考中');       /* 先离开玩家回合，让下一手能重新起计时 */
ok(p.waitOn === false, '转到 AI 回合即停玩家长考');
p.ctx.status('轮到你落子 · 黑棋');
const d2 = pending();
ok(d2.length === 1 && d2[0] >= 22500 && d2[0] <= 27500, '玩家回合首句 25 秒（±10%）', JSON.stringify(d2));
const first = d2[0];
p.say = null;
flush(first - 100);
ok(!p.say, '不到点不陪话');
flush(200);
const w1 = p.say && p.say.text;
ok(!!w1, '到时陪一句', w1);
p.say = null;

/* 同一回合重复上报 status，不重置计时、不新增定时器 */
const before = pending().slice();
p.ctx.status('轮到你落子 · 黑棋');
ok(JSON.stringify(pending()) === JSON.stringify(before), '同一手重复上报不重置计时');

/* 入微档第二句在 25 秒 + 45 秒(±15%) ≈ 63~77 秒，窗口必须盖住上界 */
flush(60000);
const w2 = p.say && p.say.text;
ok(!!w2, '第二句陪话', w2);

/* 玩家落子即收声 */
p.say = null;
p.ctx.tap('place');
ok(pending().length === 0, '玩家落子后陪话全停');

/* ---- 轮到 AI 也停 ---- */
p.ctx.tap('place');                 /* 手数会变，下一手才算新回合 */
p.ctx.status('轮到你落子 · 黑棋');
ok(pending().length === 1, '重新轮到玩家时再起计时');
p.ctx.status('AI 思考中');
ok(pending().length === 0 || pending().every(function (v) { return v === 3000; }),
  '转到 AI 回合即停玩家长考');

/* ---- 结算收尾 ---- */
p.ctx.thinking(true);
p.ctx.status('轮到你落子 · 黑棋');
p.ctx.gameOver('你胜', '连五', 'win');
const rest = pending().filter(function (v) { return v !== 900; });
ok(rest.length === 0, '结算后长考与陪话都收');
ok(pending().length === 1, '只留终局那一句的 900ms 等待');
flush(900);
ok(!!p.say && !!p.say.text, '终局一句按时说出', p.say && p.say.text);

p.destroy();
ok(pending().length === 0, '出栈后无遗留定时器');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
Date.now = realNow;
process.exit(fail ? 1 : 0);
