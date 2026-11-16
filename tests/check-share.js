/* 转发校验：小游戏里不注册 onShareAppMessage，右上角菜单连「转发」都没有。
   这里走真入口（require game.js），确认注册、菜单项、文案都对。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');
const W = 375, H = 812;
const store = {};
const handlers = {};
let raf = [];
let shareMenu = null;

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
  showShareMenu: opt => { shareMenu = opt; },
  onShareAppMessage: fn => { handlers.share = fn; },
  getWindowInfo: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 0, bottom: H } })
};
global.requestAnimationFrame = fn => { raf.push(fn); return raf.length; };

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

require(path.join(ROOT, 'game.js'));
const Share = require(path.join(ROOT, 'core/share.js'));

/* ---- 一、启动即注册 ---- */
ok(typeof handlers.share === 'function', '启动时注册了 onShareAppMessage');
ok(!!shareMenu, '调了 showShareMenu');
ok(!!shareMenu && Array.isArray(shareMenu.menus) && shareMenu.menus.indexOf('shareAppMessage') >= 0,
  '菜单项含 shareAppMessage', shareMenu && JSON.stringify(shareMenu.menus));
ok(!!shareMenu && shareMenu.withShareTicket === true, 'withShareTicket 为 true');

/* ---- 二、回调内容 ---- */
const r1 = handlers.share ? handlers.share({ from: 'menu' }) : null;
ok(!!r1 && typeof r1.title === 'string' && r1.title.length > 0, '返回了非空标题', r1 && r1.title);
ok(r1 && r1.title === Share.TITLE, '标题取自 core/share.js 的常量');
ok(r1 && r1.title.indexOf('弈境') === 0, '标题以「弈境」开头', r1 && r1.title);
ok(r1 && r1.title.length <= 30, '标题不超过 30 字（过长在气泡里会被截）', r1 && r1.title.length + ' 字');
ok(r1 && !r1.query, '不带 query：从分享进来一律回首页');
ok(r1 && r1.imageUrl === undefined, '未指定 imageUrl（走微信截图，正好是棋面）');

/* ---- 三、重复调用稳定 ---- */
const r2 = handlers.share({ from: 'button' });
ok(!!r2 && r2.title === r1.title, '再调一次标题不变');

/* ---- 四、没有分享能力的环境不该炸 ---- */
delete global.wx.onShareAppMessage;
delete global.wx.showShareMenu;
let threw = false;
try { Share.register(); } catch (e) { threw = true; }
ok(!threw, '宿主没有分享接口时静默跳过');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
