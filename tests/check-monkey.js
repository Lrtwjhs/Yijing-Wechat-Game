/* 猴子测试 + 写盘故障注入
   A. 注入「正文写失败」「索引写失败」「配额不足」三种故障，断言不丢旧档、索引能自愈；
   B. 各屏随机点按 100 次，断言不抛异常、仍能重绘；
   C. 对局中注入自动档写失败，断言棋能继续下、只弹「存储已满」不崩。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');

const store = {};
let inject = null;          /* 命中即抛的正则 */
function rawSet(k, v) { store[k] = v; }
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) {
    if (inject && inject.test(k)) throw new Error('inject');
    rawSet(k, v);
  },
  removeStorageSync: function (k) { delete store[k]; },
  getStorageInfoSync: function () { return { keys: Object.keys(store), currentSize: 0, limitSize: 10240 }; },
  vibrateShort: function () {}, loadFont: function () { return ''; },
  showKeyboard: function () {}, hideKeyboard: function () {},
  showToast: function () {}, hideToast: function () {},
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

const T = require(path.join(ROOT, 'theme.js'));
const Store = require(path.join(ROOT, 'core/store.js'));
const Saves = require(path.join(ROOT, 'core/saves.js'));
const Rank = require(path.join(ROOT, 'engine/rank.js'));
const Home = require(path.join(ROOT, 'screens/home.js'));
const Users = require(path.join(ROOT, 'screens/users.js'));
const Levels = require(path.join(ROOT, 'screens/levels.js'));
const Sortition = require(path.join(ROOT, 'screens/sortition.js'));
const Archive = require(path.join(ROOT, 'screens/archive.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

const app = {
  invalidate: function () {}, toast: function () {}, back: function () {}, home: function () {},
  openGame: function () {}, openLevels: function () {}, openSortition: function () {},
  openPlay: function () {}, openArchive: function () {}, openReplay: function () {}
};

/* 简易可复现随机 */
let seed = 20261127;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

const cv = createCanvas(750, 1624);
const g = cv.getContext('2d');
function draw(s) {
  g.setTransform(2, 0, 0, 2, 0, 0);
  s.draw(g, 375, 812, 44, 34);
}

(async function () {
/* ---- A. 故障注入 ---- */
const ua = Store.add('T_猴子甲');
const uaId = ua.user.id;
const body = { e: { bd: '0' }, lv: 1, mv: 2, ts: 1, sbase: 0, steps: ['a', 'b'] };
ok(Saves.writeAuto(uaId, 'gomoku', 1, 'black', body) === true, '先落一局正常存档');

/* A1 正文写失败：旧档不能丢 */
inject = /^yj_auto_v3_/;
const err1 = {};
const w1 = Saves.writeAuto(uaId, 'gomoku', 1, 'black',
  { e: { bd: '1' }, lv: 1, mv: 3, ts: 2, steps: ['a', 'b', 'c'] }, err1);
inject = null;
ok(w1 === false && err1.code === 'io', '正文写失败报 io', err1.code);
const r1 = Saves.readAuto(uaId, 'gomoku', 1, 'black');
ok(!!r1 && (r1.mv | 0) === 2, '正文写失败时旧档保留', r1 && r1.mv);
ok(Saves.listAuto(uaId).filter(function (it) { return it.game === 'gomoku'; })[0].mv === 2,
  '索引仍是旧手数');

/* A2 索引写失败：正文保留，索引下次按实体重建 */
inject = /^yj_auto_idx_/;
const err2 = {};
const w2 = Saves.writeAuto(uaId, 'gomoku', 1, 'black',
  { e: { bd: '2' }, lv: 1, mv: 3, ts: 3, steps: ['a', 'b', 'c'] }, err2);
inject = null;
ok(w2 === false && err2.code === 'io', '索引写失败报 io', err2.code);
ok(!store['yj_auto_idx_mig|' + uaId], '索引失败撤掉重建标记');
const r2 = Saves.readAuto(uaId, 'gomoku', 1, 'black');
ok(!!r2 && (r2.mv | 0) === 3, '索引写失败时正文保留', r2 && r2.mv);
const l2 = Saves.listAuto(uaId).filter(function (it) { return it.game === 'gomoku'; })[0];
ok(!!l2 && l2.mv === 3, '下次读列表按实体重建出手数', l2 && l2.mv);

/* A3 配额不足：不落正文、不新增条目 */
const ub = Store.add('T_猴子乙');
const ubId = ub.user.id;
store['yj_man_idx_' + ubId] = [{
  id: 'm1', game: 'gomoku', side: 'black', lv: 1, mv: 1, ts: 1,
  bytes: 3100 * 1024, hasSteps: true
}];
const err3 = {};
const w3 = Saves.writeAuto(ubId, 'gomoku', 1, 'black', { e: { bd: '0' }, mv: 1, ts: 1 }, err3);
ok(w3 === false && err3.code === 'full', '配额不足报 full', err3.code);
ok(!Saves.readAuto(ubId, 'gomoku', 1, 'black'), '配额不足不落正文');

/* ---- B. 各屏随机点按 ---- */
const screens = [
  ['首页', function () { return Home; }],
  ['账号页', function () { return new Users(app, 'gomoku'); }],
  ['难度页', function () { return new Levels(app, 'gomoku'); }],
  ['执子页', function () { return new Sortition(app, 'gomoku', 3); }],
  ['存档页', function () { return new Archive(app, uaId); }]
];
for (let i = 0; i < screens.length; i++) {
  const name = screens[i][0];
  let s = null, bad = null;
  try {
    s = screens[i][1]();
    draw(s);
    for (let k = 0; k < 100; k++) {
      if (s.onDrag && rnd() < 0.25) s.onDrag((rnd() - 0.5) * 120, app);
      if (s.onTap) s.onTap(rnd() * 375, rnd() * 812, app);
      if (k % 20 === 0) draw(s);
    }
    draw(s);
  } catch (e) {
    bad = e && e.message;
  }
  ok(!bad, name + ' 随机点按 100 次不抛异常', bad || '');
}

/* ---- C. 对局中写入失败：棋照下、只开弹窗 ---- */
const realTempo = Rank.tempo;
Rank.tempo = function () { return 0; };
Store.setActive(uaId);      /* 注册用户才会开「存储已满」，访客按设计静默跳过 */
const up = new Play(app, 'gomoku', { side: 'black', levelN: 1 });
draw(up);
inject = /^yj_auto_v3_/;
let moved = 0, bad2 = null;
try {
  const b = up.L.board;
  for (let i = 0; i < 60 && up.engine.moves() < 2; i++) {
    up.onTap(b.x + 8 + rnd() * (b.w - 16), b.y + 8 + rnd() * (b.h - 16), app);
    const before = up.engine.moves();
    await sleep(80);
    if (up.engine.moves() > before) moved++;
  }
} catch (e) { bad2 = e && e.message; }
inject = null;
ok(!bad2, '写盘失败时对局不抛异常', bad2 || '');
ok(moved >= 1 && up.engine.moves() >= 1, '写盘失败不挡落子', up.engine.moves() + ' 手');
ok(!!up.full, '写不下时开了存储已满', up.full ? up.full.ctx + '/' + up.full.tab : '未开');
if (up.engine && up.engine.destroy) up.engine.destroy();
Rank.tempo = realTempo;

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
})();
