/* 离开对局校验：未终局弹确认、终局直走、数棋禁足、归返文案 */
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
}
const app = {
  backs: 0, homes: 0, lastToast: '',
  invalidate: function () {},
  toast: function (t) { app.lastToast = t; },
  back: function () { app.backs++; },
  home: function () { app.homes++; }
};

/* 访客：文案应是访客版 */
Store.setActive('');
const p = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
render(p);
const b = p.L.board;
p.onTap(b.x + b.w * 0.5, b.y + b.h * 0.5);

const backHit = p.hits.filter(function (h) { return h.type === 'back'; })[0];
ok(!!backHit, '有返回命中');
p.onTap(backHit.x + backHit.w * 0.5, backHit.y + backHit.h * 0.5);
render(p);
ok(!!p.askBox, '未终局点返回弹确认');
ok(p.askBox.title === '离开对局', '标题', p.askBox.title);
ok(p.askBox.okText === '离开' && p.askBox.cancelText === '取消', '两键文案');
ok(p.askBox.msg.indexOf('访客不留存档') >= 0, '访客文案', p.askBox.msg);

/* 取消：不离开 */
const box = p.askBox;
p.askBox = null;
render(p);
ok(app.backs === 0, '取消后没离开');

/* 再来一次，走离开 */
p.onTap(backHit.x + backHit.w * 0.5, backHit.y + backHit.h * 0.5);
const rOk = p.askOk;
p.onTap(rOk.x + rOk.w * 0.5, rOk.y + rOk.h * 0.5);
ok(app.backs === 1, '确认后离开一次', String(app.backs));

/* 登录账号：文案换成可续弈版 */
Store.add('一苇杭之');
const u = Store.list()[0];
Store.setActive(u.id);
const p2 = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
render(p2);
const bp = p2.L.board;
p2.onTap(bp.x + bp.w * 0.5, bp.y + bp.h * 0.5);
const bk2 = p2.hits.filter(function (h) { return h.type === 'back'; })[0];
p2.onTap(bk2.x + bk2.w * 0.5, bk2.y + bk2.h * 0.5);
ok(p2.askBox && p2.askBox.msg.indexOf('续弈') >= 0, '登录账号文案提到续弈', p2.askBox && p2.askBox.msg);

/* 归返大厅：前缀 */
p2.askBox = null;
const homeHit = p2.hits.filter(function (h) { return h.type === 'home'; })[0];
ok(!!homeHit, '有归返大厅命中');
p2.onTap(homeHit.x + homeHit.w * 0.5, homeHit.y + homeHit.h * 0.5);
render(p2);
ok(p2.askBox && p2.askBox.msg.indexOf('归返大厅？') === 0, '归返文案带前缀', p2.askBox && p2.askBox.msg);
const hr = p2.askOk;
p2.onTap(hr.x + hr.w * 0.5, hr.y + hr.h * 0.5);
ok(app.homes === 1, '确认后归返一次');

/* 数棋禁足 */
const p3 = new Play(app, 'go', { side: 'black', levelN: 3 });
render(p3);
p3.ctx.lockLeave(true, '正在数棋 · 请先点「完成数棋」定胜负。');
const bk3 = p3.hits.filter(function (h) { return h.type === 'back'; })[0];
p3.onTap(bk3.x + bk3.w * 0.5, bk3.y + bk3.h * 0.5);
ok(!p3.askBox, '禁足时不弹确认');
ok(app.lastToast.indexOf('数棋') >= 0, '禁足给出提示', app.lastToast);
p3.ctx.lockLeave(false);
p3.onTap(bk3.x + bk3.w * 0.5, bk3.y + bk3.h * 0.5);
ok(!!p3.askBox, '解锁后恢复确认');

/* 终局：先收起结算卡（App 版看过棋面才走），再返回不再确认 */
p3.askBox = null;
render(p3);
p3.ctx.gameOver('你胜', '连五', 'win');
render(p3);
const rv = p3.overReview;
p3.onTap(rv.x + rv.w * 0.5, rv.y + rv.h * 0.5);
ok(p3.over && p3.over.hidden, '查看战局收起卡片');
render(p3);
const before = app.backs;
p3.onTap(bk3.x + bk3.w * 0.5, bk3.y + bk3.h * 0.5);
ok(app.backs === before + 1 && !p3.askBox, '终局后返回不再确认');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
