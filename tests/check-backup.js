/* 备份 / 恢复：三档范围、编码校验、覆盖与单账号恢复、账号页流程 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');

const STORE = {};
const clip = { data: '' };
global.wx = {
  getStorageSync: function (k) { return STORE[k] === undefined ? '' : STORE[k]; },
  setStorageSync: function (k, v) { STORE[k] = v; },
  removeStorageSync: function (k) { delete STORE[k]; },
  getStorageInfoSync: function () {
    return { keys: Object.keys(STORE), currentSize: 0, limitSize: 10240 };
  },
  setClipboardData: function (o) {
    clip.data = o.data;
    if (o.success) o.success({});
  },
  getClipboardData: function (o) {
    if (o.success) o.success({ data: clip.data });
  },
  vibrateShort: function () {},
  loadFont: function () { return ''; },
  showKeyboard: function () {},
  hideKeyboard: function () {},
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};

const Probe = require(path.join(__dirname, 'probe.js'));
const Store = require(path.join(ROOT, 'core/store.js'));
const Saves = require(path.join(ROOT, 'core/saves.js'));
const Replay = require(path.join(ROOT, 'core/replay.js'));
const Backup = require(path.join(ROOT, 'core/backup.js'));
const Users = require(path.join(ROOT, 'screens/users.js'));

let pass = 0, fail = 0;
function ok(c, n, extra) {
  if (c) { pass++; console.log('PASS  ' + n + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + n + (extra !== undefined ? '  ' + extra : '')); }
}

const app = {
  invalidate: function () {}, toast: function (t) { app.lastToast = t; },
  back: function () {}, openLevels: function () {}, openArchive: function () {}, openReplay: function () {}
};

/* ---------- 造数据 ---------- */
const ua = Store.add('沈砚秋');
const ub = Store.add('林间月');
ok(ua.ok && ub.ok, '建两个测试账号');
const A = ua.user.id, B = ub.user.id;
Store.setActive(A);

const HIST = {};
HIST[A] = []; HIST[B] = [];
for (let i = 0; i < 6; i++) HIST[A].push({ ts: 100 + i, game: 'gomoku', side: 'black', lv: 1, res: 'win', n: 5, dur: 1 });
for (let i = 0; i < 2; i++) HIST[B].push({ ts: 200 + i, game: 'reversi', side: 'white', lv: 2, res: 'lose', n: 9, dur: 2 });
wx.setStorageSync('yj_hist_v1', HIST);
wx.setStorageSync('yj_stats_v2', {});
wx.setStorageSync('yj_theme_v1', 'tianqing');
wx.setStorageSync('yj_mute', '1');
wx.setStorageSync('yj_persona', '0');

/* 自动档 12 格（五子 5 档 × 双执子 + 黑白 2 档） */
let k = 0;
for (let lv = 1; lv <= 5; lv++) {
  Saves.writeAuto(A, 'gomoku', lv, 'black', { e: { bd: [0] }, mv: lv, ts: 1000 + (k++) });
  Saves.writeAuto(A, 'gomoku', lv, 'white', { e: { bd: [0] }, mv: lv, ts: 1000 + (k++) });
}
Saves.writeAuto(A, 'reversi', 1, 'black', { e: { bd: [0] }, mv: 1, ts: 1100 });
Saves.writeAuto(A, 'reversi', 2, 'black', { e: { bd: [0] }, mv: 2, ts: 1101 });

/* 手动档 12 册 */
for (let i = 0; i < 12; i++) {
  Saves.addManual(A, { mv: 1, steps: [{ n: i }] }, { game: 'gomoku', side: 'black', lv: 1 });
}

/* 棋谱：12 局存谱 + 3 局最近 */
function step(n) { return { n: n, bd: [n, 0] }; }
for (let i = 0; i < 12; i++) {
  const id = Replay.push({ ts: 2000 + i, game: 'gomoku', side: 'black', lv: 1, res: 'win', n: 2, dur: 1, steps: [step(0), step(1)] }, A);
  Replay.pin(A, id);
}
for (let i = 0; i < 3; i++) {
  Replay.push({ ts: 3000 + i, game: 'gomoku', side: 'black', lv: 1, res: 'win', n: 2, dur: 1, steps: [step(0), step(1)] }, A);
}

/* ---------- 三档范围 ---------- */
const lite = Backup.plan('lite');
ok(lite.counts.accounts === 2, '精简含 2 个账号', lite.counts.accounts);
ok(lite.counts.games === 8, '精简含 8 局战绩', lite.counts.games);
ok(lite.counts.auto === 0 && lite.counts.manual === 0 && lite.counts.recent === 0 && lite.counts.pinned === 0,
  '精简不含存档与棋谱');

const std = Backup.plan('standard');
ok(std.counts.auto === 10, '标准自动档取最近 10 格', std.counts.auto);
ok(std.counts.manual === 10, '标准手动档取最近 10 册', std.counts.manual);
ok(std.counts.recent === 3, '标准带走最近 3 局', std.counts.recent);
ok(std.counts.pinned === 10, '标准存谱取最近 10 局', std.counts.pinned);

const full = Backup.plan('full');
ok(full.counts.auto === 12 && full.counts.manual === 12, '完整带全部存档', full.counts.auto + ' / ' + full.counts.manual);
ok(full.counts.pinned === 12 && full.counts.recent === 3, '完整带全部棋谱', full.counts.pinned + ' / ' + full.counts.recent);

/* ---------- 编码 ---------- */
const code = Backup.pack(std.payload);
ok(code.indexOf('YJB1.') === 0, '备份码前缀 YJB1.', code.slice(0, 12));
const un = Backup.unpack(code);
ok(un.ok, '备份码可解回', un.msg || '');
ok(un.ok && un.counts.auto === 10 && un.counts.manual === 10 && un.counts.pinned === 10,
  '解回的计数与打包一致');
const last = code.slice(-1);
const bad = Backup.unpack(code.slice(0, -1) + (last === '0' ? '1' : '0'));
ok(!bad.ok, '改一位校验失败', bad.msg);
ok(!Backup.unpack(code.slice(0, 20)).ok, '截断的码被拒');
ok(!Backup.unpack('hello').ok, '非备份码被拒');

/* ---------- 全量恢复 ---------- */
const acc = Backup.planAccount(A);
const r1 = Backup.apply(full.payload);
ok(r1.ok, '完整恢复成功', r1.msg || '');
const list1 = Store.list();
ok(list1.length === 2 && list1[0].name === '沈砚秋', '账号恢复', list1.map(function (u) { return u.name; }).join('/'));
ok(Store.active() === A, '当前账号一并恢复', Store.active());
ok(Saves.listAuto(A).length === 12, '自动档 12 格恢复', Saves.listAuto(A).length);
ok(Saves.listManual(A).length === 12, '手动档 12 册恢复', Saves.listManual(A).length);
ok(Replay.pinned(A).length === 12 && Replay.recent(A).length === 10,
  '棋谱 12 存谱恢复，最近仍是 10 局上限', Replay.pinned(A).length + ' / ' + Replay.recent(A).length);
const h1 = wx.getStorageSync('yj_hist_v1');
ok(h1 && h1[A] && h1[A].length === 6 && h1[B] && h1[B].length === 2, '战绩流水恢复');
ok(wx.getStorageSync('yj_theme_v1') === 'tianqing' && wx.getStorageSync('yj_mute') === '1',
  '设置恢复');

/* ---------- 单账号恢复：不动其他账号 ---------- */
const uc = Store.add('第三人');
ok(uc.ok, '恢复后再加一位账号');
const r2 = Backup.apply(acc.payload);
ok(r2.ok, '单账号码恢复成功');
const list2 = Store.list();
ok(list2.length === 3, '单账号恢复不删其他账号', list2.length);
ok(Store.find(uc.user.id) && Store.find(B), '第三人与第二人都在');
ok(Saves.listManual(A).length === 12, '单账号码带全部存档', Saves.listManual(A).length);

/* ---------- 账号页流程 ---------- */
const cv = createCanvas(750, 1624);
const g = cv.getContext('2d');
g.setTransform(2, 0, 0, 2, 0, 0);
const p = new Users(app, 'gomoku');
p.draw(g, 375, 812, 44, 34);
const hit = (p.hits || []).filter(function (h) { return h.type === 'backup'; })[0];
ok(!!hit, '账号页有备份入口');
p.onTap(hit.x + hit.w * 0.5, hit.y + hit.h * 0.5);
ok(!!p.backup && p.backup.view === 'panel', '点入口打开备份面板');
p.draw(g, 375, 812, 44, 34);
const R = p._bkRects;
ok(!!R && R.tiers.length === 3 && !!R.export && !!R.import, '面板登记三档与两键');

/* 三档切换 */
p.onTap(R.tiers[0].x + R.tiers[0].w * 0.5, R.tiers[0].y + R.tiers[0].h * 0.5);
ok(p.backup.tier === 'lite', '可切到精简档');
p.onTap(R.tiers[1].x + R.tiers[1].w * 0.5, R.tiers[1].y + R.tiers[1].h * 0.5);
ok(p.backup.tier === 'standard', '可切回标准档');

/* 导出 */
clip.data = '';
p.draw(g, 375, 812, 44, 34);
p.onTap(p._bkRects.export.x + 10, p._bkRects.export.y + 10);
ok(p.backup.view === 'done' && clip.data.indexOf('YJB1.') === 0, '导出写入剪贴板并进入完成态',
  p.backup.view + ' / ' + clip.data.slice(0, 8));

/* 导入 */
p.backup = null;
p.openBackup();
p._bkImport();
ok(p.backup.view === 'confirm', '从剪贴板读码进入确认页', p.backup.view);
p.draw(g, 375, 812, 44, 34);
const C = p._bkRects;
p.onTap(C.ok.x + C.ok.w * 0.5, C.ok.y + C.ok.h * 0.5);
ok(p.backup.view === 'restored', '确认后恢复完成', p.backup.view);
ok(Store.list().length === 3, '标准码恢复为导出时的 3 个账号', Store.list().length);

/* 无效码 */
clip.data = 'YJB1.bad.00000000';
p.backup = null;
p.openBackup();
p._bkImport();
ok(p.backup.view === 'fail', '无效码进入失败态', p.backup.view);

/* ---------- 320 宽面板排版 ---------- */
const cv2 = createCanvas(640, 1136);
const g2 = cv2.getContext('2d');
g2.setTransform(2, 0, 0, 2, 0, 0);
const p2 = new Users(app, 'gomoku');
p2.backup = { view: 'panel', tier: 'standard', plan: Backup.plan('standard'), copied: {} };
const pr = Probe.attach(g2, { dpr: 2 });
p2._drawBkPanel(g2, 320, 568);
pr.detach();
const out = Probe.outside(pr.list, 320, 568, 0, 568, 0.5);
const ov = Probe.overlaps(pr.list, 0.5);
ok(out.length === 0, '320 宽备份面板不出界', out.slice(0, 3).map(function (b) { return b.text; }).join('/'));
ok(ov.length === 0, '320 宽备份面板不叠字', ov.slice(0, 3).map(function (o) { return o.a.text + '×' + o.b.text; }).join('/'));

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
