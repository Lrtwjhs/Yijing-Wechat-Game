/* 终局流水校验（对自 App 版 shell.js 的 Hist）
   只写不读的流水账：字段齐、访客不记、同局不重复、容量截断、删号连带清理。 */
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
const Hist = require(path.join(ROOT, 'core/hist.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
function render(p) {
  const cv = createCanvas(750, 1624);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  p.draw(g, 375, 812, 44, 34);
}
const app = { invalidate() {}, toast() {}, back() {}, home() {} };
const raw = () => store[Hist.KEY] || {};

/* ---- 一、访客不记 ---- */
Store.setActive('');
const g0 = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
g0.ctx.gameOver('胜利 · 五子连珠', '共 9 手', 'win');
ok(Hist.count() === 0, '访客不写流水', Hist.count());

/* ---- 二、登录后终局记一条，字段齐 ---- */
Store.add('一苇杭之');
Store.setActive(Store.list()[0].id);
const uid = Store.active();
const g1 = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
g1.ctx.gameOver('胜利 · 五子连珠', '共 9 手', 'win', '连五');
const rows = Hist.list(uid);
ok(rows.length === 1, '终局落一条', rows.length);
const r = rows[0] || {};
ok(typeof r.ts === 'number' && r.ts > 0, '带时间戳', r.ts);
ok(r.game === 'gomoku', '棋种', r.game);
ok(r.side === 'black', '执子', r.side);
ok(r.lv === 3, '档位', r.lv);
ok(r.res === 'win', '结果', r.res);
ok(r.why === '连五', '缘由取引擎给的词', r.why);
ok(typeof r.n === 'number', '手数', r.n);
ok(typeof r.dur === 'number' && r.dur >= 0, '时长非负', r.dur);

/* ---- 三、同一局重复终局只记一次 ---- */
g1.ctx.gameOver('胜利 · 五子连珠', '共 9 手', 'win', '连五');
ok(Hist.list(uid).length === 1, '同局不重复记', Hist.list(uid).length);

/* ---- 四、再来一局：复位记账，用时从头算 ---- */
render(g1);
const again = g1.overAgain;
g1.onTap(again.x + again.w * 0.5, again.y + again.h * 0.5);
ok(g1.recorded === false, '再来一局复位记账');
const t0 = g1.startedAt;
ok(typeof t0 === 'number' && t0 > 0, '起点时刻已重置', t0);
g1.ctx.gameOver('惜败 · 一子之差', '共 12 手', 'lose', '连五');
const rows2 = Hist.list(uid);
ok(rows2.length === 2, '第二局再记一条', rows2.length);
ok(rows2[1] && rows2[1].res === 'lose', '第二条是负', rows2[1] && rows2[1].res);

/* ---- 五、不同棋种/执子各自成条 ---- */
const g2 = new Play(app, 'go', { side: 'white', levelN: 5 });
g2.ctx.gameOver('和棋 · 平分秋色', '共 200 手', 'draw', '数子');
const last = Hist.list(uid).slice(-1)[0];
ok(last && last.game === 'go' && last.side === 'white' && last.lv === 5, '另一棋种单独记', last && last.game + '/' + last.side + '/' + last.lv);

/* ---- 六、每人上限（Hist.MAX） ---- */
for (let i = 0; i < Hist.MAX + 5; i++) {
  Hist.push({ ts: 1000 + i, game: 'gomoku', side: 'black', lv: 1, res: 'win', why: '连五', n: 9, dur: 30 }, uid);
}
const capped = Hist.list(uid);
ok(capped.length === Hist.MAX, '每人截到 ' + Hist.MAX + ' 条', capped.length);
ok(capped[capped.length - 1].ts === 1000 + Hist.MAX + 4, '留最新的一条', capped[capped.length - 1].ts);
ok(capped[0].ts === 1000 + Hist.MAX + 5 - Hist.MAX, '最旧的被挤掉', capped[0].ts);

/* ---- 七、读时裁旧：写入者与别人的超额旧档都压回新口径 ---- */
const b = Store.add('第二人');
const u2 = b.user.id;
const a = {};
a[u2] = [];
a[uid] = [];
const N2 = 1200;                     /* 低于全机上限，专测每人上限 */
for (let i = 0; i < N2; i++) a[u2].push({ ts: 5000 + i, game: 'go', side: 'black', lv: 2, res: 'win', why: '数子', n: 100, dur: 600 });
for (let i = 0; i < N2; i++) a[uid].push({ ts: 9000 + i, game: 'go', side: 'black', lv: 2, res: 'loss', why: '数子', n: 100, dur: 600 });
store[Hist.KEY] = a;
Hist.push({ ts: 99999, game: 'go', side: 'black', lv: 2, res: 'win', why: '数子', n: 1, dur: 1 }, uid);
ok(Hist.list(uid).length === Hist.MAX, '存入者截到 ' + Hist.MAX + ' 条', Hist.list(uid).length);
ok(Hist.list(u2).length === Hist.MAX, '别人的超额旧档也按新口径裁到 ' + Hist.MAX, Hist.list(u2).length);
ok(Hist.count() === Hist.MAX * 2, '总数 ' + (Hist.MAX * 2), Hist.count());

/* ---- 八、全机上限（五人各 600，一次写入触发） ---- */
const many = {};
for (let k = 0; k < 5; k++) {
  many['u' + k] = [];
  for (let i = 0; i < 600; i++) {
    many['u' + k].push({ ts: 100000 + k * 10000 + i, game: 'go', side: 'black', lv: 2, res: 'win', why: '数子', n: 1, dur: 1 });
  }
}
store[Hist.KEY] = many;
Hist.push({ ts: 999999, game: 'go', side: 'black', lv: 2, res: 'win', why: '数子', n: 1, dur: 1 }, 'u0');
ok(Hist.count() === Hist.TOTAL, '全机截到 ' + Hist.TOTAL + ' 条', Hist.count());
const all = raw();
const keptNewest = Object.keys(all).some(k => (all[k] || []).some(x => x.ts === 999999));
ok(keptNewest, '刚记的一条没被截掉');
let oldest = Infinity;
for (const k in all) for (const x of all[k]) oldest = Math.min(oldest, x.ts);
ok(oldest > 100000, '更早的整条剔除', oldest);

/* ---- 八、坏档不抛错，能就地重置 ---- */
store[Hist.KEY] = { bad: 'not-an-array' };
const beforeBad = Hist.count();
ok(beforeBad === 0, '坏档读作零条', beforeBad);
let threw = false;
try {
  Hist.push({ ts: 1, game: 'gomoku', side: 'black', lv: 1, res: 'win', why: '连五', n: 1, dur: 1 }, 'bad');
} catch (e) { threw = true; }
ok(!threw, '坏档写入不抛错');
ok(Hist.list('bad').length === 1, '坏档被就地重置成数组', Hist.list('bad').length);

/* ---- 九、删账号连带清流水 ---- */
store[Hist.KEY] = {};
Hist.push({ ts: 1, game: 'gomoku', side: 'black', lv: 1, res: 'win', why: '连五', n: 1, dur: 1 }, u2);
ok(Hist.list(u2).length === 1, '删除前有一条');
Store.remove(u2);
ok(Hist.list(u2).length === 0, '删账号后流水一并清掉', Hist.list(u2).length);

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
