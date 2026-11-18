/* 生命周期与版本号校验：
   1) 版本号只剩 core/page.js 一处定义，首页页脚与关于页取同源；
   2) wx.onHide 会把当前局的存档再落一次（对应 App 版 visibilitychange 的 flushSave）。 */
const path = require('path');
const fs = require('fs');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');

const W = 375, H = 812;
const store = {};
const handlers = {};
let raf = [];
const cv = createCanvas(W * 2, H * 2);
global.wx = {
  createCanvas: () => cv,
  getStorageSync: k => store[k] === undefined ? '' : store[k],
  setStorageSync: (k, v) => { store[k] = v; },
  removeStorageSync: k => { delete store[k]; },
  vibrateShort() {}, loadFont() { return ''; },
  onTouchStart: fn => { handlers.start = fn; },
  onTouchMove: fn => { handlers.move = fn; },
  onTouchEnd: fn => { handlers.end = fn; },
  onTouchCancel: fn => { handlers.cancel = fn; },
  onShow: fn => { handlers.show = fn; },
  onHide: fn => { handlers.hide = fn; },
  onWindowResize: fn => { handlers.resize = fn; },
  getWindowInfo: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 0, bottom: H } })
};
global.requestAnimationFrame = fn => { raf.push(fn); return raf.length; };

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const P = require(path.join(ROOT, 'core/page.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

/* ---- 一、版本号单一来源 ---- */
const homeSrc = fs.readFileSync(path.join(ROOT, 'screens/home.js'), 'utf8');
ok(!/3\.3\.0/.test(homeSrc), '首页不再硬编码版本号');
ok(homeSrc.indexOf('P.VER_LINE') >= 0, '首页取 core/page.js 的 VER_LINE');
const Home = require(path.join(ROOT, 'screens/home.js'));
/* 页脚画的就是 P.VER_LINE：用离屏画布扫像素不便，直接比字符串常量 */
ok(P.VER_LINE === 'Version ' + P.APP_VER + ' ©2026 Lrtwjhs', 'VER_LINE 由 APP_VER 拼成', P.VER_LINE);
ok(Home && typeof Home.draw === 'function', '首页可绘制');

/* ---- 二、onHide 落档 ---- */
require(path.join(ROOT, 'game.js'));
ok(typeof handlers.hide === 'function', 'onHide 已注册');

function frame(n) {
  for (let i = 0; i < (n || 1); i++) {
    const batch = raf; raf = [];
    for (const fn of batch) fn(Date.now());
  }
}
function tap(x, y) {
  handlers.start({ touches: [{ clientX: x, clientY: y }] });
  handlers.end({});
  frame(1);
}

const Users = require(path.join(ROOT, 'screens/users.js'));
const Levels = require(path.join(ROOT, 'screens/levels.js'));
const Sortition = require(path.join(ROOT, 'screens/sortition.js'));
const fakeApp = { invalidate() {}, toast() {}, back() {}, home() {}, openGame() {}, openLevels() {}, openSortition() {}, openPlay() {} };

/* 屏的 hits 是绘制时登记的：拿个离屏画布单独 draw 一次，就能取到同一套坐标 */
function hitsOf(screen, ...layoutArgs) {
  const c2 = createCanvas(W * 2, H * 2);
  const g2 = c2.getContext('2d');
  g2.setTransform(2, 0, 0, 2, 0, 0);
  screen.draw(g2, W, H, 0, 0);
  return screen.hits || [];
}
function center(r) { return { x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 }; }

/* 首页：先出一帧让 hits 就位 */
frame(2);
const HL = Home.layout(W, H, 0, H);
tap(Math.round(HL.cardMX + HL.cardsW * 0.5), Math.round(HL.cardsTop + HL.cardH * 0.5));   /* → 用户页 */

/* 用户页：点访客卡 */
const us = new Users(fakeApp, 'gomoku');
const guest = hitsOf(us).filter(h => h.type === 'guest')[0];
ok(!!guest, '用户页有访客卡');
if (guest) { const c = center(guest); tap(c.x, c.y); }           /* → 难度页 */

/* 难度页：点第 3 档 */
const lv = new Levels(fakeApp, 'gomoku');
const row3 = hitsOf(lv).filter(h => h.type === 'level' && h.n === 3)[0];
ok(!!row3, '难度页有第三档');
if (row3) { const c = center(row3); tap(c.x, c.y); }             /* → 执子页 */

/* 执子页：点第一方 */
const so = new Sortition(fakeApp, 'gomoku', 3);
const side = hitsOf(so).filter(h => h.type === 'side')[0];
ok(!!side, '执子页有两方行');
if (side) { const c = center(side); tap(c.x, c.y); }             /* → 对局 */

frame(2);

/* 打补丁数一次 saveNow */
let saved = 0;
const realSave = Play.prototype.saveNow;
Play.prototype.saveNow = function () { saved++; return realSave.apply(this, arguments); };
handlers.hide();
ok(saved === 1, 'onHide 让当前局落一次档', saved);
const saveKeys = Object.keys(store).filter(k => k.indexOf('yj_auto_v3_') === 0);
ok(saveKeys.length === 1, '存档确实写进了存储', saveKeys.join(','));

saved = 0;
handlers.show();
ok(saved === 0, 'onShow 不写档（只重绘）', saved);

/* 首页时 onHide 不该报错（首页没有 saveNow） */
Play.prototype.saveNow = realSave;

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
