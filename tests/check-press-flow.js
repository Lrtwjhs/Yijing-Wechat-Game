/* 触摸链路校验：真的走 game.js 的 onTouchStart → pressAt → UI.press.begin，
   而不是只测 ui.js 的纯函数。用 mock 的 wx 与手动 rAF + 假时钟驱动真入口。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');

const W = 375, H = 812;
const store = {};
const handlers = {};
let raf = [];

/* 假时钟：按压强度按 Date.now 推进，同步推帧时不加时间就等于没走 */
let NOW = 1700000000000;
Date.now = function () { return NOW; };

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

require(path.join(ROOT, 'game.js'));
const UI = require(path.join(ROOT, 'core/ui.js'));
const Home = require(path.join(ROOT, 'screens/home.js'));

/* 手动推帧：每帧 +16ms，game.js 的 loop 每帧末会再挂一次 rAF */
function frame(n) {
  for (let i = 0; i < (n || 1); i++) {
    NOW += 16;
    const batch = raf; raf = [];
    for (const fn of batch) fn(NOW);
  }
}
function down(x, y) { handlers.start({ touches: [{ clientX: x, clientY: y }] }); }
function up() { handlers.end({}); }
function move(x, y) { handlers.move({ touches: [{ clientX: x, clientY: y }] }); }

ok(typeof handlers.start === 'function', '触摸回调已注册');
/* 先出一帧：各屏的 hits 是绘制时登记的，没画过就没有命中区 */
frame(2);

const L = Home.layout(W, H, 0, H);
const cardCx = Math.round(L.cardMX + L.cardsW * 0.5);
const cardCy = Math.round(L.cardsTop + L.cardH * 0.5);
const sealCx = Math.round(L.sealX + L.sealSize * 0.5);
const sealCy = Math.round(L.sealY + L.sealSize * 0.5);

/* ---- 一、朱印：不换屏，能完整看到「按下—弹回」 ---- */
down(sealCx, sealCy);
ok(UI.press.busy() === true, '按下朱印即进入按压态');
frame(10);
ok(UI.press.amt('seal') > 0.95, '帧推进后收到满', UI.press.amt('seal').toFixed(2));
up();
const midBack = UI.press.amt('seal');
ok(midBack > 0, '抬手瞬间仍保持按下形状（回弹从当前值起）', midBack.toFixed(2));
frame(12);
ok(UI.press.amt('seal') === 0, '130ms 后弹回原状');
ok(Home.aboutOn === true, '朱印点击已打开关于浮层');
Home.aboutOn = false;      /* 收起来，继续测下一页 */
UI.press.reset();
frame(2);

/* ---- 二、卡片：按下、抬手会跳屏，换屏必须清零 ---- */
down(cardCx, cardCy);
ok(UI.press.busy() === true, '按下卡片即进入按压态');
frame(10);
ok(UI.press.amt('game:gomoku') > 0.95, '卡片强度到位', UI.press.amt('game:gomoku').toFixed(2));
up();
ok(UI.press.busy() === false, '换屏后按压态已清零（不残留到新屏）');
frame(2);

/* ---- 三、空白处按下：不登记 ---- */
down(2, H - 2);
ok(UI.press.busy() === false, '空白处按下不产生按压态');
up();
frame(2);

/* ---- 四、越阈值拖动：按压立刻收掉 ---- */
UI.press.reset();
const Users = require(path.join(ROOT, 'screens/users.js'));
/* 此刻在用户页：随便找个能命中的可点块（页头返回钮） */
frame(2);
down(14 + 19, 12 + 19);
const had = UI.press.busy();
move(14 + 19, 12 + 19 + 40);
ok(had === true && UI.press.busy() === false, '位移超阈值即收掉按压（不带着缩放下拉列表）');
up();
frame(2);

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
