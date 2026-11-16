/* 音效开关：四个带页头的屏（账号 / 难度 / 执子 / 对局）点下去都要吐一句提示。
   照 App 版 bindSound —— 每次切换都 note() 一句，关掉时再试听一声。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');
const store = { yj_persona_on: 1 };
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  vibrateShort: function () {}, loadFont: function () { return ''; },
  createCanvas: function (w, h) { return createCanvas(w || 375, h || 812); },
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};

const Store = require(path.join(ROOT, 'core/store.js'));
const Sound = require(path.join(ROOT, 'core/sound.js'));
const Users = require(path.join(ROOT, 'screens/users.js'));
const Levels = require(path.join(ROOT, 'screens/levels.js'));
const Sortition = require(path.join(ROOT, 'screens/sortition.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const app = {
  toasts: [],
  invalidate: function () {},
  toast: function (t) { app.toasts.push(t); app.lastToast = t; },
  back: function () {}, openLevels: function () {}, openSortition: function () {},
  openPlay: function () {}, home: function () {}, push: function () {}
};

function render(p) {
  const cv = createCanvas(750, 1624);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  p.draw(g, 375, 812, 44, 34);
  return cv;
}

/* 找到页头的音效钮并用它的中心点走真 onTap */
function tapSnd(p, label) {
  render(p);
  const hits = p.hits || [];
  let h = null;
  for (let i = 0; i < hits.length; i++) if (hits[i].type === 'snd') { h = hits[i]; break; }
  ok(!!h, label + ' 页头有音效钮');
  if (!h) return false;
  const before = app.lastToast;
  p.onTap(h.x + h.w * 0.5, h.y + h.h * 0.5);
  ok(app.lastToast !== before, label + ' 点音效吐了提示');
  return true;
}

Store.add('一苇杭之');

/* ---- 一、纯接口：toggleWith ---- */
const m0 = Sound.isMuted();
ok(m0 === false, '初始未静音', String(m0));
Sound.toggleWith(app);
ok(app.lastToast === '音效已关闭', '关掉时提示「音效已关闭」', app.lastToast);
ok(Sound.isMuted() === true, '静音状态已落盘', String(store.yj_mute));
Sound.toggleWith(app);
ok(app.lastToast === '音效已开启', '开启时提示「音效已开启」', app.lastToast);
ok(Sound.isMuted() === false, '回到未静音', String(store.yj_mute));

/* 不传 app 也不该炸（避免某处漏传把整屏弄崩） */
let threw = false;
try { Sound.toggleWith(); } catch (e) { threw = true; }
ok(!threw, '不传 app 时不抛异常');
Sound.toggle();   /* 复位成静音，下面各屏点一下就变开 */

/* ---- 二、四个屏逐个点 ---- */
tapSnd(new Users(app, 'gomoku'), '账号页');
tapSnd(new Levels(app, 'gomoku'), '难度页');
tapSnd(new Sortition(app, 'gomoku', 2), '执子页');

const pb = new Play(app, 'gomoku', { levelN: 2, side: 'black' });
ok(!!pb.engine, '对局页引擎已就位');
tapSnd(pb, '对局页');

/* 对局页终局后（棋面冻结态）也要能切 */
pb.over = { title: '胜', sub: '', line: '', result: 'win', hidden: true };
tapSnd(pb, '对局页·终局后');

/* ---- 三、结算卡压着时也能切（顶栏仍可点，同一处置） ---- */
pb.over = { title: '胜', sub: '', line: '', result: 'win', hidden: false };
tapSnd(pb, '对局页·结算卡上');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
