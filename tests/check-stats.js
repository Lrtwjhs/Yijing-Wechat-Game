/* 战绩记账校验：终局记一次、访客不累计、再来一局重新记 */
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
}
const app = { invalidate: function () {}, toast: function () {}, back: function () {}, home: function () {} };

/* 访客：不累计 */
Store.setActive('');
const g0 = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
g0.ctx.gameOver('胜利 · 五子连珠', '共 9 手', 'win');
ok(Store.label('gomoku', 'black', 3) === '', '访客不记账');

/* 登录：记一次 */
Store.add('一苇杭之');
Store.setActive(Store.list()[0].id);
const uid = Store.active();
const g1 = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
g1.ctx.gameOver('胜利 · 五子连珠', '共 9 手', 'win');
ok(Store.label('gomoku', 'black', 3) === '1 胜', '终局记一胜', Store.label('gomoku', 'black', 3));
ok(Store.levelLabel('gomoku', 3) === '1 胜', '难度页总账同步', Store.levelLabel('gomoku', 3));
ok(Store.gameLabel(uid, 'gomoku') === '1 胜', '登名页总账同步', Store.gameLabel(uid, 'gomoku'));

/* 同一局重复 gameOver：只记一次 */
g1.ctx.gameOver('胜利 · 五子连珠', '共 9 手', 'win');
ok(Store.label('gomoku', 'black', 3) === '1 胜', '同局不重复记');

/* 再来一局后再终局：记第二笔，且负场单独计 */
render(g1);
const again = g1.overAgain;
g1.onTap(again.x + again.w * 0.5, again.y + again.h * 0.5);
ok(!g1.over && g1.recorded === false, '再来一局复位记账');
g1.ctx.gameOver('惜败 · 一子之差', '共 12 手', 'lose');
ok(Store.label('gomoku', 'black', 3) === '1 胜 · 1 负', '第二局记一负', Store.label('gomoku', 'black', 3));

/* 别档别子各自独立 */
const g2 = new Play(app, 'gomoku', { side: 'white', levelN: 5 });
g2.ctx.gameOver('和棋 · 势均力敌', '棋盘已满', 'draw');
ok(Store.label('gomoku', 'white', 5) === '1 和', '另一档另一子单独记', Store.label('gomoku', 'white', 5));
ok(Store.label('gomoku', 'black', 3) === '1 胜 · 1 负', '原账不受影响');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
