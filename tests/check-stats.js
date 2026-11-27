/* 战绩统计：最近 100 局口径、各棋种分项、账号页首字块入口与弹窗绘制 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');
const Probe = require(path.join(__dirname, 'probe.js'));

const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  getStorageInfoSync: function () { return { keys: Object.keys(store), currentSize: 0, limitSize: 10240 }; },
  loadFont: function () { return ''; },
  vibrateShort: function () {},
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const Hist = require(path.join(ROOT, 'core/hist.js'));
const Stats = require(path.join(ROOT, 'core/stats.js'));
const Store = require(path.join(ROOT, 'core/store.js'));
const Users = require(path.join(ROOT, 'screens/users.js'));

/* ---- 一、空账号：全 0，没有分棋种行 ---- */
const e = Stats.of('nobody');
ok(e.n === 0 && e.games.length === 0, '无战绩时总数为 0', JSON.stringify(e));
ok(e.rate === 0, '无战绩胜率为 0');

/* ---- 二、超过 100 条只取最近 100 条 ---- */
const ua = Store.add('T_战绩甲');
const uaId = ua.user.id;
let t = 1700000000000;
for (let i = 0; i < 120; i++) {
  const g = (i % 3 === 0) ? 'go' : 'gomoku';
  const res = (i % 5 === 0) ? 'draw' : ((i % 3 === 0) ? 'lose' : 'win');
  Hist.push({ ts: t + i * 1000, game: g, side: 'black', lv: 2, res: res, n: 20 + i, dur: 60 }, uaId);
}
const sa = Stats.of(uaId);
ok(sa.n === 100, '只统计最近 100 局', sa.n);
/* 取第 21..120 条（0 基下标 20..119）：把期望值独立算一遍 */
let w = 0, d = 0, l = 0;
const gs = {};
for (let i = 20; i < 120; i++) {
  const g = (i % 3 === 0) ? 'go' : 'gomoku';
  const res = (i % 5 === 0) ? 'draw' : ((i % 3 === 0) ? 'lose' : 'win');
  if (res === 'win') w++; else if (res === 'draw') d++; else l++;
  gs[g] = (gs[g] || 0) + 1;
}
ok(sa.win === w && sa.draw === d && sa.lose === l, '胜负和口径一致',
  sa.win + '/' + sa.draw + '/' + sa.lose + ' vs ' + w + '/' + d + '/' + l);
ok(sa.rate === Math.round(sa.win * 100 / 100), '总胜率四舍五入', sa.rate);
ok(sa.games.length === 2, '两个棋种各一行', sa.games.length);
ok(sa.games[0].n === gs.gomoku && sa.games[1].n === gs.go, '按局数降序',
  sa.games.map(function (g) { return g.name + ':' + g.n; }).join(' '));
ok(sa.games[0].name === '五子棋' && sa.games[1].name === '围棋', '棋种名取总表');

/* ---- 三、未知棋种也计入总览，名字回落 id ---- */
const ub = Store.add('T_战绩乙');
Hist.push({ ts: 1, game: 'gomoku', res: 'win' }, ub.user.id);
Hist.push({ ts: 2, game: 'weird', res: 'lose' }, ub.user.id);
const sb = Stats.of(ub.user.id);
ok(sb.n === 2 && sb.win === 1 && sb.lose === 1, '未知棋种计入总览');
const weird = sb.games.filter(function (g) { return g.id === 'weird'; })[0];
ok(!!weird && weird.name === 'weird', '未知棋种名回落 id', weird && weird.name);

/* ---- 四、账号页：首字块热区 44，点开弹窗，点确定收起 ---- */
const app = {
  invalidate: function () {}, toast: function () {}, back: function () {},
  openLevels: function () {}, openArchive: function () {}, openPlay: function () {}
};
const us = new Users(app, 'gomoku');
us.draw(createCanvas(750, 1624).getContext('2d'), 375, 812, 0, 0);
const av = us.hits.filter(function (h) { return h.type === 'stats'; })[0];
ok(!!av && av.w === 44 && av.h === 44, '首字块热区 44×44', av && (av.w + 'x' + av.h));
if (av) {
  const pa = us.pressAt(av.x + 10, av.y + 10);
  ok(!!pa && pa.pk === 'ava' + uaId, '按下命中首字块，能亮柔光', pa && pa.pk);
  us.onTap(av.x + av.w * 0.5, av.y + av.h * 0.5);
}
ok(us.pressAt(10, 10) === null, '弹窗打开后底层不响应按下');
ok(!!us.stats && us.stats.uid === uaId, '点头像打开战绩统计', us.stats && us.stats.uid);

const cv = createCanvas(750, 1624);
const g = cv.getContext('2d');
g.setTransform(2, 0, 0, 2, 0, 0);
const prb = Probe.attach(g, { dpr: 2 });
/* 只画统计卡：背景账号页的暗字不参与叠字检查 */
us._drawStats(g, 375, 812);
prb.detach();
const R = us._statsRects;
const rowN = Stats.of(uaId).games.length;
ok(!!R && R.card.w === 330 && R.card.h === 466 - (5 - rowN) * 36, '甲案卡宽 330、高按行数收放',
  R && (R.card.w + ' / ' + R.card.h + ' / 行 ' + rowN));
ok(!!R && Math.abs(R.card.x + R.card.w * 0.5 - 187.5) < 0.6, '卡片水平居中');
ok(!!R && Math.abs(R.card.y - (812 - R.card.h) / 2) < 0.6, '卡片竖直居中');
const outs = Probe.outside(prb.list, 375, 812, 0, 812, 0.5);
ok(outs.length === 0, '战绩卡文字不出界',
  outs.length ? outs.map(function (b) { return b.text; }).join('/') : prb.list.length + ' 框');
const ov = Probe.overlaps(prb.list, 0.5);
ok(ov.length === 0, '战绩卡文字不叠字',
  ov.map(function (o) { return o.a.text + '×' + o.b.text; }).join(' / '));
const txt = prb.list.map(function (b) { return b.text; }).join('');
ok(txt.indexOf('统') >= 0 && txt.indexOf('计') >= 0, '卡上有标题');
ok(txt.indexOf('率') >= 0, '卡上有胜率字样');
ok(txt.indexOf('各') >= 0, '卡上有「各棋种 · 胜率」小标');

if (R) us.onTap(R.ok.x + R.ok.w * 0.5, R.ok.y + R.ok.h * 0.5);
ok(us.stats === null, '点确定收起弹窗');
us.draw(g, 375, 812, 0, 0);
if (av) us.onTap(av.x + av.w * 0.5, av.y + av.h * 0.5);
if (us.stats) us.onTap(30, 700);
ok(us.stats === null, '点卡外也收起');

/* 窄屏 320：卡缩到 276，行内仍不出界 */
us.stats = { uid: uaId };
const cvn = createCanvas(640, 1624);
const gn = cvn.getContext('2d');
gn.setTransform(2, 0, 0, 2, 0, 0);
const pn = Probe.attach(gn, { dpr: 2 });
us._drawStats(gn, 320, 812);
pn.detach();
ok(us._statsRects.card.w === 276, '320 宽卡片收到 276', us._statsRects.card.w);
ok(Probe.outside(pn.list, 320, 812, 0, 812, 0.5).length === 0, '320 宽也不出界');
const ovn = Probe.overlaps(pn.list, 0.5);
ok(ovn.length === 0, '320 宽也不叠字',
  ovn.map(function (o) { return o.a.text + '×' + o.b.text; }).join(' / '));
us.stats = null;

/* ---- 五、空态：只画图标与「尚无战绩」 ---- */
const uc = Store.add('T_战绩丙');
us.draw(createCanvas(750, 1624).getContext('2d'), 375, 812, 0, 0);
const avc = us.hits.filter(function (h) { return h.type === 'stats' && h.uid === uc.user.id; })[0];
ok(!!avc, '空账号也有头像入口');
if (avc) us.onTap(avc.x + avc.w * 0.5, avc.y + avc.h * 0.5);
us.ovBorn = 0;
const cv2 = createCanvas(750, 1624);
const g2 = cv2.getContext('2d');
g2.setTransform(2, 0, 0, 2, 0, 0);
const p2 = Probe.attach(g2, { dpr: 2 });
us._drawStats(g2, 375, 812);
p2.detach();
const t2 = p2.list.map(function (b) { return b.text; }).join('');
ok(t2.indexOf('尚') >= 0 && t2.indexOf('弈') >= 0, '空态有图标与「尚无战绩」');
ok(t2.indexOf('下完一局') < 0, '空态不再多一句解释');
ok(Probe.outside(p2.list, 375, 812, 0, 812, 0.5).length === 0, '空态不出界');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
