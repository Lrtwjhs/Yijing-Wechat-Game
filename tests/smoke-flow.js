/* 全链路集成测试：大厅 → 用户页 → 难度页 → 执子页 → 对局，逐屏绘制并模拟点击 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');
const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  vibrateShort: function () {}, loadFont: function () { return ''; },
  showModal: function (o) { store.__modal = o; },
  showKeyboard: function () {}, hideKeyboard: function () {},
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};
const T = require(path.join(ROOT, 'theme.js'));
const Store = require(path.join(ROOT, 'core/store.js'));
const Home = require(path.join(ROOT, 'screens/home.js'));
const Users = require(path.join(ROOT, 'screens/users.js'));
const Levels = require(path.join(ROOT, 'screens/levels.js'));
const Sortition = require(path.join(ROOT, 'screens/sortition.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const stack = [{ s: Home }];
function top() { return stack[stack.length - 1].s; }
const app = {
  invalidate: function () {},
  toast: function (t) { store.__toast = t; },
  back: function () { if (stack.length > 1) stack.pop(); },
  home: function () { stack.length = 1; },
  openGame: function (g) { stack.push({ s: new Users(app, g) }); },
  openLevels: function (g) { stack.push({ s: new Levels(app, g) }); },
  openSortition: function (g, n) { stack.push({ s: new Sortition(app, g, n) }); },
  openPlay: function (g, n, side) {
    const p = new Play(app, g, { levelN: n, side: side });
    if (!p.engine) { store.__toast = '无引擎'; return; }
    stack.push({ s: p });
  }
};

function render(s, W, H) {
  W = W || 375; H = H || 812;
  const cv = createCanvas(W * 2, H * 2);
  const ctx = cv.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  s.draw(ctx, W, H, 44, 34);
  return cv;
}
function tap(x, y) { const s = top(); if (s.onTap) s.onTap(x, y, app); }

/* 造账号 */
const a = Store.add('一苇杭之');
Store.setActive(a.user.id);

/* 1. 首页 → 点五子棋卡片（用首页 layout 里的卡片几何算命中点） */
render(Home);
const HL = Home.L;
check('首页布局含卡片表', !!HL);
const cardY = HL.cardsTop + HL.cardH * 0.5;
const cardX = HL.W * 0.5;
tap(cardX, cardY);
check('进入用户页（五子棋）', top() instanceof Users, top() instanceof Users ? 'ok' : '当前=' + (top() && top().constructor && top().constructor.name));

/* 2. 用户页：点注册账号 → 难度页 */
render(top());
const acct = top().hits.filter(function (h) { return h.type === 'acct'; })[0];
check('用户页有账号行', !!acct);
if (acct) tap(acct.x + acct.w * 0.5, acct.y + acct.h * 0.5);
check('进入难度页', top() instanceof Levels);

/* 3. 难度页：点「登临」→ 执子页 */
render(top());
const lvRow = top().hits.filter(function (h) { return h.type === 'level' && h.n === 3; })[0];
check('难度页有第 3 档', !!lvRow);
if (lvRow) tap(lvRow.x + lvRow.w * 0.5, lvRow.y + lvRow.h * 0.5);
check('进入执子页', top() instanceof Sortition);
check('执子页档位为 3', top().levelN === 3);

/* 4. 执子页：点执黑 → 对局 */
render(top());
const sideRow = top().hits.filter(function (h) { return h.type === 'side' && h.side === 'black'; })[0];
check('执子页有执黑行', !!sideRow);
if (sideRow) tap(sideRow.x + sideRow.w * 0.5, sideRow.y + sideRow.h * 0.5);
check('进入对局页', top() instanceof Play);
check('对局档位继承 3', top().levelN === 3);
check('对局执子继承 black', top().side === 'black');

/* 5. 对局页绘制 + 落一手 */
render(top());
check('对局页可绘制', !!top().L);
const before = top().engine.moves();
const b = top().L.board;
tap(b.x + b.w * 0.5, b.y + b.h * 0.5);
check('对局落子生效', top().engine.moves() > before, before + ' → ' + top().engine.moves());

/* 6. 返回链：对局 → 执子 → 难度 → 用户 → 大厅 */
setTimeout(function () {
  app.back(); check('返回执子页', top() instanceof Sortition);
  app.back(); check('返回难度页', top() instanceof Levels);
  app.back(); check('返回用户页', top() instanceof Users);
  app.back(); check('返回大厅', top() === Home);

  /* 7. 五种棋都能从执子页进对局 */
  const ids = ['gomoku', 'reversi', 'go', 'xiangqi', 'chess'];
  for (let i = 0; i < ids.length; i++) {
    const s = new Sortition(app, ids[i], 2);
    render(s);
    const r = s.hits.filter(function (h) { return h.type === 'side'; })[0];
    const sides = require(path.join(ROOT, 'core/games.js')).sides(ids[i]);
    check(ids[i] + ' 执子页有两方', s.hits.filter(function (h) { return h.type === 'side'; }).length === sides.length);
    if (r) {
      const p = new Play(app, ids[i], { levelN: 2, side: r.side });
      check(ids[i] + ' 引擎可创建', !!p.engine);
      try { render(p); check(ids[i] + ' 可绘制', true); } catch (e) { check(ids[i] + ' 可绘制', false, e.message); }
      if (p.destroy) p.destroy();
    }
  }

  /* 8. 用户页管理态与改名 / 删除 / 新增 */
  const u = new Users(app, 'gomoku');
  render(u);
  u.managing = true;
  render(u);
  const edit = u.hits.filter(function (h) { return h.type === 'edit'; })[0];
  const del = u.hits.filter(function (h) { return h.type === 'del'; })[0];
  check('管理态有改按钮', !!edit);
  check('管理态有删按钮', !!del);
  if (del) {
    u.onTap(del.x + del.w * 0.5, (del.y - u.scroll) + del.h * 0.5);
    render(u);
    check('删除弹确认框', u.confirm.on());
    const rDel = u.confirm.rOk;
    if (rDel) u.confirm.tap(rDel.x + rDel.w * 0.5, rDel.y + rDel.h * 0.5);
    render(u);
    check('删除后账号减少', Store.list().length === 0, '剩 ' + Store.list().length);
  }

  /* 9. 名字校验：7 字上限、重名、保留名 */
  const r1 = Store.add('一二三四五六七八');
  check('超 7 字被拒', !r1.ok, r1.msg);
  const r2 = Store.add('一二三四五六七');
  check('7 字通过', r2.ok);
  const r3 = Store.add('一二三四五六七');
  check('重名被拒', !r3.ok, r3.msg);
  const r4 = Store.add('访客');
  check('保留名被拒', !r4.ok, r4.msg);

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}, 1200);
