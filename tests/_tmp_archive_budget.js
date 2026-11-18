/* 临时：量存档页纵向预算 */
const path = require('path');
const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  loadFont: function () { return ''; },
  vibrateShort: function () {},
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};
const ROOT = path.join(__dirname, '..');
const Store = require(path.join(ROOT, 'core/store.js'));
const Archive = require(path.join(ROOT, 'screens/archive.js'));
const u = Store.add('T布局').user;
const app = { invalidate: function () {}, toast: function () {}, back: function () {} };
[[375, 812, 44, 34], [390, 844, 47, 34], [360, 780, 24, 16]].forEach(function (s) {
  const A = new Archive(app, u.id);
  const L = A.layout(s[0], s[1], s[2], s[3]);
  console.log(s[0] + 'x' + s[1], 'listTop', L.listTop.toFixed(1), 'pager', L.pagerY.toFixed(1),
    'foot', L.foot.lineTop.toFixed(1), 'pagerBottom', (L.pagerY + 13).toFixed(1));
});
