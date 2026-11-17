/* 快速出图：把所有主屏与浮层一次渲染成一张墙图，用来肉眼核对排版。
   用法：npm run shots（或 node tests/shots.js）
   产物：tests/out/shots/*.png 与 tests/out/shots/wall.png */
const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out', 'shots');

const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  vibrateShort: function () {}, loadFont: function () { return ''; },
  showModal: function () {}, showKeyboard: function () {}, hideKeyboard: function () {},
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};

/* 出图要的是静态终态：入场动画按 Date.now() 计时，直接截到的常是半透明的中间帧
   （卡片会淡得看不见）。这里把 rise 固定成完成态，图才代表用户真正看到的样子。 */
const UI = require(path.join(ROOT, 'core/ui.js'));
UI.rise = function () { return { a: 1, dy: 0, done: true }; };

const Store = require(path.join(ROOT, 'core/store.js'));
const Confirm = require(path.join(ROOT, 'core/confirm.js'));
const P = require(path.join(ROOT, 'core/page.js'));
const Home = require(path.join(ROOT, 'screens/home.js'));
const Users = require(path.join(ROOT, 'screens/users.js'));
const Levels = require(path.join(ROOT, 'screens/levels.js'));
const Sortition = require(path.join(ROOT, 'screens/sortition.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

const W = 375, H = 812;
const S = 2;

const stack = [{ s: Home, n: 'home' }];
const top = function () { return stack[stack.length - 1].s; };
const app = {
  invalidate: function () {}, toast: function () {},
  back: function () { if (stack.length > 1) stack.pop(); },
  home: function () { stack.length = 1; },
  openGame: function (g) { stack.push({ s: new Users(app, g), n: 'users' }); },
  openLevels: function (g) { stack.push({ s: new Levels(app, g), n: 'levels' }); },
  openSortition: function (g, n) { stack.push({ s: new Sortition(app, g, n), n: 'side' }); },
  openPlay: function (g, n, side) { stack.push({ s: new Play(app, g, { levelN: n, side: side }), n: 'play' }); }
};

const a = Store.add('一苇杭之');
Store.setActive(a.user.id);

/* 模拟真机：serif 回落后 measureText 只报到半个字号（真机截图反算） */
function patchMeasure(ctx, k) {
  if (k === 1) return;
  const orig = ctx.measureText.bind(ctx);
  ctx.measureText = function (t) {
    const m = orig(t);
    return { width: m.width * k, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 };
  };
}

const shots = [];
function shot(name, build, k) {
  const cv = createCanvas(W * S, H * S);
  const g = cv.getContext('2d');
  g.setTransform(S, 0, 0, S, 0, 0);
  patchMeasure(g, k || 1);
  build(g);
  const p = path.join(OUT, name + '.png');
  fs.writeFileSync(p, cv.toBuffer('image/png'));
  shots.push(p);
  console.log('shot', name);
}

fs.mkdirSync(OUT, { recursive: true });

/* 主屏 */
shot('01_home', function (g) { top().draw(g, W, H, 44, 34); });
app.openGame('gomoku'); shot('02_users', function (g) { top().draw(g, W, H, 44, 34); });
app.openLevels('gomoku'); shot('03_levels', function (g) { top().draw(g, W, H, 44, 34); });
app.openSortition('gomoku', 4); shot('04_side', function (g) { top().draw(g, W, H, 44, 34); });
app.openPlay('gomoku', 4, 'black');
app.openPlay('gomoku', 4, 'black');
(function () {
  const p = top();
  if (p.engine && p.engine.place) {
    p.engine.place(7, 7); p.engine.place(7, 8);
    p.engine.place(8, 8); p.engine.place(6, 6);
  }
})();
shot('05_play', function (g) { top().draw(g, W, H, 44, 34); });

/* 浮层：正常 + 真机偏差，各一份 */
function usersForm(mode, err) {
  return function (g) {
    const p = new Users(app);
    p.openForm(mode, mode === 'edit' ? Store.list()[0].id : '');
    if (err) { p.form.value = '临江听雨'; p.form.err = err; }
    p.draw(g, W, H, 44, 34);
  };
}
function confirmBox(g) {
  const c = new Confirm();
  c.open({ title: '另开新局', msg: '一局未终先敛子 · 此番重来可认真', okText: '重开', cancelText: '取消' });
  c.draw(g, W, H, 44, 34);
}

shot('06_form', usersForm('create'));
shot('07_form_err', usersForm('edit', '名字最长 7 字'));
shot('08_confirm', confirmBox);
shot('09_form_sim', usersForm('create'), 0.5);
shot('10_confirm_sim', confirmBox, 0.5);

/* 带胶囊：注入真机实测几何（取最宽的一款 96×33），红框标出胶囊占位。
   胶囊由微信原生绘制，图里只画一个示意框，用来核对按钮带是否真的让开了。 */
function menuOn() {
  P.setMenu({ left: W - 9 - 96, right: W - 9, top: 48, bottom: 81, width: 96, height: 33 });
}
function menuMark(g) {
  g.save();
  g.fillStyle = 'rgba(214,58,58,.18)';
  g.fillRect(W - 9 - 96, 48, 96, 33);
  g.strokeStyle = 'rgba(214,58,58,.8)';
  g.lineWidth = 1;
  g.setLineDash([4, 3]);
  g.strokeRect(W - 9 - 96 + 0.5, 48 + 0.5, 95, 32);
  g.restore();
}

menuOn();
shot('11_menu_users', function (g) { new Users(app, 'gomoku').draw(g, W, H, 44, 34); menuMark(g); });
shot('12_menu_levels', function (g) { new Levels(app, 'gomoku').draw(g, W, H, 44, 34); menuMark(g); });
shot('13_menu_side', function (g) { new Sortition(app, 'gomoku', 4).draw(g, W, H, 44, 34); menuMark(g); });
shot('14_menu_play', function (g) { top().draw(g, W, H, 44, 34); menuMark(g); });
P.setMenu(null);

(async function () {
  const ims = [];
  for (const p of shots) ims.push(await loadImage(p));
  const cols = 5;
  const tw = 240, th = Math.round(tw * H / W);
  const rows = Math.ceil(ims.length / cols);
  const wall = createCanvas(tw * cols, th * rows);
  const g = wall.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, wall.width, wall.height);
  ims.forEach(function (im, i) {
    g.drawImage(im, (i % cols) * tw, Math.floor(i / cols) * th, tw, th);
    g.strokeStyle = '#dddddd';
    g.strokeRect((i % cols) * tw + 0.5, Math.floor(i / cols) * th + 0.5, tw - 1, th - 1);
  });
  const wallPath = path.join(OUT, 'wall.png');
  fs.writeFileSync(wallPath, wall.toBuffer('image/png'));
  console.log('\n共 ' + ims.length + ' 张，墙图：' + wallPath);
  process.exit(0);
})().catch(function (e) { console.error(e); process.exit(1); });
