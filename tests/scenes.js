/* 统一场景清单：一屏一个工厂，每次 draw 都从干净状态起，互不串味。
   check-layout（字框断言）与 snap（像素基线）共用这一份，改屏只改这里。

   调用前须先备好 global.wx（各脚本自己 mock），再 require 本模块。 */
const path = require('path');
const ROOT = path.join(__dirname, '..');

const Store = require(path.join(ROOT, 'core/store.js'));
const Confirm = require(path.join(ROOT, 'core/confirm.js'));
const About = require(path.join(ROOT, 'core/about.js'));
const P = require(path.join(ROOT, 'core/page.js'));
const Home = require(path.join(ROOT, 'screens/home.js'));
const Users = require(path.join(ROOT, 'screens/users.js'));
const Levels = require(path.join(ROOT, 'screens/levels.js'));
const Sortition = require(path.join(ROOT, 'screens/sortition.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

const W = 375, H = 812, S = 2, SAFE_TOP = 44, SAFE_BOTTOM = 34;
const GAMES = ['gomoku', 'reversi', 'go', 'xiangqi', 'chess'];

/* 造一个够用的 app：栈 + 导航。场景全部走工厂，栈只在构造时用一下。 */
function makeApp() {
  const stack = [];
  const app = {
    invalidate() {}, toast() {},
    back() { if (stack.length > 1) stack.pop(); },
    home() { stack.length = 1; },
    openGame(g) { stack.push(g); },
    openLevels(g) { stack.push(g); },
    openSortition(g, n) { stack.push(g); },
    openPlay(g, n, side) { stack.push(g); }
  };
  return app;
}
const app = makeApp();

const seed = Store.add('一苇杭之');
Store.setActive(seed.user.id);

/* 入场动效按 Date.now() 计时，首帧一定是「透明且下坠」的状态。
   场景要比对静态排版，就把起点拨到很早，让 rise() 直接给出完成态。
   不这么做，同一屏连画两次像素都不一样（实测差 58 万点）。 */
function settled(o) { o.born = 0; return o; }

function drawHome(g) { Home.scroll = 0; Home.aboutOn = false; settled(Home); Home.draw(g, W, H, SAFE_TOP, SAFE_BOTTOM); }

/* 场景：{ name, draw(g), opts }
   opts.skipTop / skipBottom —— 竖直方向豁免（可滚动屏本就会溢出）
   opts.menu —— 该场景下胶囊矩形，字框不得压进去 */
function build() {
  const list = [];
  const add = (name, draw, opts) => list.push({ name: name, draw: draw, opts: opts || {} });

  add('首页', drawHome, { skipTop: true, skipBottom: true });
  add('首页·滚到底', function (g) {
    Home.scroll = 1e9;   /* draw 内部收敛到 maxScroll */
    Home.draw(g, W, H, SAFE_TOP, SAFE_BOTTOM);
    Home.scroll = 0;
  }, { skipTop: true });

  GAMES.forEach(function (gid) {
    add('账号·' + gid, g => settled(new Users(app, gid)).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM),
      { skipTop: true, skipBottom: true });
    add('档位·' + gid, g => settled(new Levels(app, gid)).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM),
      { skipTop: true, skipBottom: true });
    add('档位·' + gid + '·滚到底', function (g) {
      const p = settled(new Levels(app, gid));
      p.scroll = 1e9;
      p.draw(g, W, H, SAFE_TOP, SAFE_BOTTOM);
    }, { skipTop: true });
    add('分先·' + gid, g => settled(new Sortition(app, gid, 5)).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM));
    add('对局·' + gid, g => new Play(app, gid, { levelN: 5, side: 'black' }).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM));
  });

  /* 对局屏带局面：标题混排、落子提示只有这个状态才出现 */
  add('对局·五子·四子', function (g) {
    const p = new Play(app, 'gomoku', { levelN: 5, side: 'black' });
    if (p.engine && p.engine.place) {
      p.engine.place(7, 7); p.engine.place(7, 8);
      p.engine.place(8, 8); p.engine.place(6, 6);
    }
    p.draw(g, W, H, SAFE_TOP, SAFE_BOTTOM);
  });

  [1, 3, 5].forEach(function (n) {
    add('分先·go·' + n + '档', g => settled(new Sortition(app, 'go', n)).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM));
  });

  /* ---- 浮层 ---- */
  /* 浮层只画它自己：整屏一起画的话，探针会把遮罩底下压着的列表文字也算进来，
     那些「叠字」全是假的（关于浮层曾因此报 43 对）。 */
  function form(mode, err) {
    return function (g) {
      const p = settled(new Users(app));
      p.openForm(mode, mode === 'edit' ? Store.list()[0].id : '');
      if (err) { p.form.value = '临江听雨'; p.form.err = err; }
      p._drawForm(g, W, H);
    };
  }
  add('浮层·新建账号', form('create'));
  add('浮层·改名报错', form('edit', '名字最长 7 字'));
  add('浮层·改名报错(长)', form('edit', '此名已被占用'));

  add('浮层·确认框', function (g) {
    const c = new Confirm();
    c.open({ title: '另开新局', msg: '一局未终先敛子 · 此番重来可认真', okText: '重开', cancelText: '取消' });
    c.draw(g, W, H, SAFE_TOP, SAFE_BOTTOM);
  });

  /* 关于浮层单独画：它带半透明蒙层，连着首页一起画会把底层的字也算进来 */
  add('浮层·关于', function (g) {
    const ab = new About();
    ab.reset();
    ab.draw(g, W, H, SAFE_TOP, SAFE_BOTTOM);
  });

  return list;
}

/* 胶囊场景：同一批屏换上真机几何再跑一遍（96×33，取最宽的一款） */
const MENU = { left: W - 9 - 96, right: W - 9, top: 48, bottom: 81, width: 96, height: 33 };

function buildMenu() {
  const list = [];
  ['gomoku', 'go'].forEach(function (gid) {
    list.push({ name: '胶囊·账号·' + gid, draw: g => settled(new Users(app, gid)).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM), opts: { menu: MENU, skipTop: true, skipBottom: true } });
    list.push({ name: '胶囊·档位·' + gid, draw: g => settled(new Levels(app, gid)).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM), opts: { menu: MENU, skipTop: true, skipBottom: true } });
    list.push({ name: '胶囊·分先·' + gid, draw: g => settled(new Sortition(app, gid, 5)).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM), opts: { menu: MENU } });
    list.push({ name: '胶囊·对局·' + gid, draw: g => new Play(app, gid, { levelN: 5, side: 'black' }).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM), opts: { menu: MENU } });
  });
  list.push({ name: '无胶囊·账号', draw: g => settled(new Users(app, 'gomoku')).draw(g, W, H, SAFE_TOP, SAFE_BOTTOM), opts: { skipTop: true, skipBottom: true } });
  return list;
}

module.exports = { W, H, S, SAFE_TOP, SAFE_BOTTOM, GAMES, MENU, P, Home, app, build, buildMenu };
