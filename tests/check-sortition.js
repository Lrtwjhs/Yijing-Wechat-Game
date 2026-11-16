/* 执子页校验：归返大厅先问一句、取消不归返、点一方开局 */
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
const Sortition = require(path.join(ROOT, 'screens/sortition.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function render(s) {
  const cv = createCanvas(750, 1624);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  s.draw(g, 375, 812, 44, 34);
}
let played = null;
const app = {
  backs: 0, homes: 0, inv: 0,
  invalidate: function () { app.inv++; },
  toast: function () {},
  back: function () { app.backs++; },
  home: function () { app.homes++; },
  openPlay: function (g, lv, side) { played = { g: g, lv: lv, side: side }; }
};

const s = new Sortition(app, 'gomoku', 3);
render(s);
const home = s.hits.filter(function (h) { return h.type === 'home'; })[0];
ok(!!home, '有归返大厅圆钮');
s.onTap(home.x + home.w * 0.5, home.y + home.h * 0.5);
render(s);
ok(s.confirm.on(), '点归返弹确认');
ok(s.confirm.box.title === '离开执子', '标题', s.confirm.box.title);
ok(s.confirm.box.msg === '正在选择执子，确认要归返大厅？', '文案', s.confirm.box.msg);
ok(s.confirm.box.okText === '确认' && s.confirm.box.cancelText === '取消', '两键文案');
ok(app.homes === 0, '未确认不归返');

/* 取消 */
const no = s.confirm.rNo;
s.onTap(no.x + no.w * 0.5, no.y + no.h * 0.5);
render(s);
ok(!s.confirm.on() && app.homes === 0, '取消后不归返');

/* 确认 */
s.onTap(home.x + home.w * 0.5, home.y + home.h * 0.5);
render(s);
const yes = s.confirm.rOk;
s.onTap(yes.x + yes.w * 0.5, yes.y + yes.h * 0.5);
ok(app.homes === 1, '确认后归返一次', String(app.homes));

/* 点一方：直接开局 */
render(s);
const side = s.hits.filter(function (h) { return h.type === 'side'; })[0];
ok(!!side, '有执子行');
s.onTap(side.x + side.w * 0.5, side.y + side.h * 0.5);
ok(played && played.g === 'gomoku' && played.lv === 3 && played.side === side.side, '点行开局',
  played && (played.g + '/' + played.lv + '/' + played.side));

/* 浮层期间不穿透：确认开着时点执子行不应开局 */
played = null;
render(s);
s.onTap(home.x + home.w * 0.5, home.y + home.h * 0.5);
render(s);
s.onTap(side.x + side.w * 0.5, side.y + side.h * 0.5);
ok(played === null && s.confirm.on(), '浮层期间不穿透');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
