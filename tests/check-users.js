/* 用户页：改名二次确认 + 删除确认（自绘浮层）全链路校验 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');
const store = { yj_persona_on: 1 };
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  vibrateShort: function () {}, loadFont: function () { return ''; },
  showModal: function () { throw new Error('不该再用系统弹窗'); },
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};
const Store = require(path.join(ROOT, 'core/store.js'));
const Users = require(path.join(ROOT, 'screens/users.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const app = {
  invalidate: function () {}, toast: function (t) { app.lastToast = t; },
  back: function () {}, openLevels: function () {}
};
function render(p) {
  const cv = createCanvas(750, 1624);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  p.draw(g, 375, 812, 44, 34);
  return cv;
}

/* 造两个账号 */
Store.add('一苇杭之');
Store.add('临江听雨');
const list = Store.list();
ok(list.length === 2, '先有两个账号', String(list.length));
const uid = list[0].id;

const p = new Users(app, 'gomoku');
render(p);
ok(!p.confirm.on(), '进页面无浮层');

/* ---- 改名：开浮层 → 提交 → 确认框 ---- */
p.openForm('edit', uid);
render(p);
ok(!!p.form && p.form.mode === 'edit', '编辑浮层已开');
p.form.value = '新名字';
p.submitForm();
render(p);
ok(!p.form, '提交后关掉编辑浮层');
ok(p.confirm.on(), '弹出自绘二次确认');
ok(p.confirm.box.title === '改 名', '标题对', p.confirm.box.title);
ok(p.confirm.box.okText === '确认改名' && p.confirm.box.cancelText === '取消', '两键文案对');
ok(p.confirm.box.primary === true, '确认改名为主色');
ok(Store.find(uid).name === '一苇杭之', '未确认前名字没变');

/* 取消 → 名字不变 */
p.confirm.box.onCancel && p.confirm.box.onCancel();
p.confirm.close();
render(p);
ok(Store.find(uid).name === '一苇杭之', '取消后名字仍不变');
ok(!p.confirm.on(), '取消后关窗');

/* 再来一次，这次确认（走真实点击命中） */
p.openForm('edit', uid);
p.form.value = '新名字';
p.submitForm();
ok(p.confirm.on(), '再次弹确认');
render(p);
const rOk = p.confirm.rOk;
p.confirm.tap(rOk.x + rOk.w * 0.5, rOk.y + rOk.h * 0.5);
render(p);
ok(Store.find(uid).name === '新名字', '确认后名字已改', Store.find(uid).name);
ok(!p.confirm.on(), '确认后关窗');

/* 名字没改：不多问 */
p.openForm('edit', uid);
p.form.value = '新名字';
p.submitForm();
ok(!p.confirm.on(), '名字没变则不弹确认');
ok(!p.form, '也不留编辑浮层');

/* ---- 删除：确认框 → 确认后移除 ---- */
const before = Store.list().length;
p._confirmDelete(uid);
render(p);
ok(p.confirm.on(), '删除弹自绘确认');
ok(p.confirm.box.title === '删 除 账 户' && p.confirm.box.okText === '删除', '删除文案对');
ok(p.confirm.box.danger === true, '删除键标朱');
render(p);
const rDel = p.confirm.rOk;
p.confirm.tap(rDel.x + rDel.w * 0.5, rDel.y + rDel.h * 0.5);
render(p);
ok(Store.list().length === before - 1, '确认后账号已删', before + ' → ' + Store.list().length);

/* ---- 点击命中外层：不误触底层 ---- */
const p2 = new Users(app, 'gomoku');
render(p2);
p2._confirmDelete(Store.list()[0].id);
render(p2);
const scrolled = p2.scroll;
p2.onTap(10, 400);            /* 点浮层外 */
ok(p2.confirm.on(), '点浮层外不关窗');
ok(p2.scroll === scrolled, '浮层期间不滚动');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
