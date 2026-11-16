/* 玩家称呼校验：信息条与状态文案随账号名走，访客一律「你」 */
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
const Store = require(path.join(ROOT, 'core/store.js'));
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
  return g;
}
const app = { invalidate: function () {}, toast: function () {}, back: function () {}, home: function () {} };

/* 访客 */
Store.setActive('');
const g1 = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
ok(g1.you === '你' && g1.youCap === '你', '访客称呼为「你」');
ok(g1.tip.indexOf('轮到你') === 0, '访客首句', g1.tip);
g1.ctx.status('轮到你落子 · 黑棋');
ok(g1.tip === '轮到你落子 · 黑棋', '访客文案不替换', g1.tip);

/* 登录 */
Store.add('一苇杭之');
const u = Store.list()[0];
Store.setActive(u.id);
const g2 = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
ok(g2.you === '一苇杭之', '登录称呼取账号名', g2.you);
ok(g2.tip.indexOf('轮到一苇杭之') === 0, '登录首句带名字', g2.tip);
g2.ctx.status('轮到你落子 · 黑棋');
ok(g2.tip === '轮到一苇杭之落子 · 黑棋', '状态文案「你」换成名字', g2.tip);
g2.ctx.status('AI 思考中');
ok(g2.tip === 'AI 思考中', '不含「你」的文案原样保留', g2.tip);

/* 信息条左槽取名字 */
render(g2);
ok(g2.youCap === '一苇杭之', '信息条用全名');

/* 超长名截断（7 字上限内不截；超 7 字截成六字加省略） */
ok(Store.short('一二三四五六七八') === '一二三四五六…', '超 7 字截成六字加省略', Store.short('一二三四五六七八'));

/* 计时开关：只在回合文案上切换 */
const w = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
w.ctx.status('AI 思考中');
ok(w.waitOn === false, 'AI 思考中不收计时');
w.ctx.status('轮到你落子 · 黑棋');
ok(w.waitOn === true, '轮到玩家起计时');
w.ctx.status('弈境献计 · 请自斟酌');
ok(w.waitOn === true, '献计之后仍属玩家回合');
w.ctx.status('被将军 · 速作应对');
ok(w.waitOn === true, '被将军仍属玩家回合');
w.ctx.status('收枰点目');
ok(w.waitOn === true, '其它文案不打断计时');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
