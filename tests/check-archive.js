/* 棋局页校验：页头「存档」+ 大标题「棋 局」+ 两枚固定选项，
   存档中「继续 / 删除」，已终局内「最近（复盘 / 存谱 / 删除）」与
   「存谱（复盘 / 删除）」，存谱满十条翻页、存谱不复制条数。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');
const Probe = require(path.join(__dirname, 'probe.js'));

const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  loadFont: function () { return ''; },
  vibrateShort: function () {},
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const Store = require(path.join(ROOT, 'core/store.js'));
const Replay = require(path.join(ROOT, 'core/replay.js'));
const Archive = require(path.join(ROOT, 'screens/archive.js'));

const app = {
  lastToast: '',
  toast: function (t) { app.lastToast = t; },
  invalidate: function () {},
  back: function () { app.backs = (app.backs || 0) + 1; },
  openPlay: function () { app.played = Array.prototype.slice.call(arguments); },
  openReplay: function () { app.replayed = Array.prototype.slice.call(arguments); }
};

function render(A, W, H) {
  W = W || 375;
  H = H || 812;
  const cv = createCanvas(W * 2, H * 2);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  A.draw(g, W, H, 44, 34);
  return g;
}

function acts(A, act, group) {
  return A.hits.filter(function (h) {
    return h.type === 'act' && h.act === act && (!group || h.group === group);
  });
}

/* 行内按钮记的是内容坐标：先把滚轮调到它露在可视区里再点 */
function tapContent(A, h) {
  const viewH = A.L.listBottom - A.L.listTop;
  const want = h.y + h.h * 0.5 - viewH * 0.5;
  A.scroll = Math.max(0, Math.min(A.L.maxScroll, want));
  A.onTap(h.x + h.w * 0.5, A.L.listTop + h.y - A.scroll + h.h * 0.5);
}

function tapTab(A, key) {
  const h = A.hits.filter(function (x) { return x.type === 'tab' && x.key === key; })[0];
  if (!h) return false;
  A.onTap(h.x + h.w * 0.5, h.y + h.h * 0.5);
  return true;
}

/* ---- 造数据：一局存档中 + 十四局棋谱（十一局存谱、三局最近） ---- */
const ua = Store.add('T_棋局甲');
ok(ua.ok, '建测试账号');
const uid = ua.user.id;
Store.setActive(uid);

const SK = 'yj_save_v1_' + uid + '|gomoku|2|black';
wx.setStorageSync(SK, { e: { bd: '0000' }, mv: 7, lv: 2, ts: Date.now() - 60000 });
/* 空局（mv=0）不算存档中 */
wx.setStorageSync('yj_save_v1_' + uid + '|go|3|white', { e: { board: '0000' }, mv: 0, ts: Date.now() });

const step = Replay.pack({ n: 1, bd: [0, 1], turn: 1 });
const ids = [];
for (let i = 1; i <= 14; i++) {
  const id = Replay.push({ ts: i, game: 'gomoku', lv: 3, res: 'win', n: i, dur: 30, steps: [step] }, uid);
  ids.push(id);
  if (i <= 11) Replay.pin(uid, id);
}

const A = new Archive(app, uid);
ok(A.tab === 'saves', '默认停在「存档中」', A.tab);
ok(A.saves.length === 1 && A.saves[0].mv === 7, '存档中只列落过手的对局', A.saves.length);
ok(A.recent.length === 3 && A.manual.length === 11, '最近三局、存谱十一局',
  A.recent.length + ' / ' + A.manual.length);

render(A);
ok(acts(A, '继续').length === 1 && acts(A, '删除', 'saves').length === 1, '存档中两键齐全');
ok(A.hits.filter(function (h) { return h.type === 'tab'; }).length === 2, '两枚选项都在');

/* ---- 切到已终局：标题与选项不动，只换中间列表 ---- */
ok(tapTab(A, 'done'), '点到「已终局」');
ok(A.tab === 'done' && A.page === 0 && A.scroll === 0, '切页签复位页码与滚动');
render(A);
const secs = A.L.items.filter(function (it) { return it.kind === 'sec'; })
  .map(function (it) { return it.text; }).join(' | ');
ok(secs === '最 近 · 3 | 存 谱 · 11', '已终局分最近与存谱两段', secs);
ok(acts(A, '复盘', 'recent').length === 3 && acts(A, '存谱', 'recent').length === 3,
  '最近三键齐全', acts(A, '复盘', 'recent').length + ' / ' + acts(A, '存谱', 'recent').length);
ok(acts(A, '复盘', 'manual').length === 10, '存谱一页十条', acts(A, '复盘', 'manual').length);
ok(acts(A, '存谱', 'manual').length === 0, '已存过的没有存谱键');
ok(A.maxPage() === 1, '两页', A.maxPage() + 1);

/* ---- 翻页：点箭头与横向滑动都能换页 ---- */
const nextHit = A.hits.filter(function (h) { return h.type === 'page' && h.d === 1; })[0];
ok(!!nextHit, '有下一页箭头');
tapContent(A, nextHit);
render(A);
ok(A.page === 1 && acts(A, '复盘', 'manual').length === 1, '第二页只剩一条',
  A.page + ' / ' + acts(A, '复盘', 'manual').length);
ok(!!A.hits.filter(function (h) { return h.type === 'page' && h.d === -1; })[0], '第二页有上一页');
A.onDrag(0, app, 160);
render(A);
ok(A.page === 0, '横向滑动可回第一页', A.page);
ok(acts(A, '复盘', 'manual').length === 10, '回第一页仍是十条', acts(A, '复盘', 'manual').length);

/* ---- 继续：带 resume 进对局，不再问续弈 ---- */
tapTab(A, 'saves');
render(A);
const go = acts(A, '继续')[0];
tapContent(A, go);
ok(!!app.played && app.played[0] === 'gomoku' && app.played[1] === 2 && app.played[2] === 'black',
  '继续带棋种 / 档位 / 执子', app.played && app.played.join(' / '));
ok(app.played && app.played[3] && app.played[3].resume === true, '继续标记 resume');

/* ---- 复盘：带上账号与本局 id ---- */
tapTab(A, 'done');
render(A);
const rv = acts(A, '复盘', 'recent')[0];
const rvId = rv.item.id;
tapContent(A, rv);
ok(!!app.replayed && app.replayed[0] === uid && app.replayed[1] === rvId,
  '复盘打开指定一局', app.replayed && app.replayed.join(' / '));

/* ---- 存谱：就地移组，不复制 ---- */
render(A);
const pinHit = acts(A, '存谱', 'recent')[0];
tapContent(A, pinHit);
ok(Replay.pinned(uid).length === 12 && Replay.recent(uid).length === 2, '存谱后移入存谱',
  Replay.pinned(uid).length + ' / ' + Replay.recent(uid).length);
ok(Replay.list(uid).length === 14, '存谱不新增条数', Replay.list(uid).length);
ok(app.lastToast === '已存入手动棋谱', '存谱有回执', app.lastToast);
render(A);
ok(acts(A, '存谱', 'recent').length === 2, '最近剩下的两局仍可存谱', acts(A, '存谱', 'recent').length);
ok(acts(A, '复盘', 'manual').length === 10 && A.maxPage() === 1, '存谱两页仍满页',
  acts(A, '复盘', 'manual').length + ' / ' + (A.maxPage() + 1));

/* ---- 删存档：二次确认后清键 ---- */
tapTab(A, 'saves');
render(A);
const delSave = acts(A, '删除', 'saves')[0];
tapContent(A, delSave);
ok(A.confirm.on(), '删存档弹二次确认');
render(A);
const rOk = A.confirm.rOk;
A.onTap(rOk.x + rOk.w * 0.5, rOk.y + rOk.h * 0.5);
ok(!A.confirm.on() && A.saves.length === 0, '确认后存档中已清空', A.saves.length);
ok(!wx.getStorageSync(SK), '存档键已删');

/* ---- 删棋谱 ---- */
tapTab(A, 'done');
render(A);
const delRec = acts(A, '删除', 'recent')[0];
tapContent(A, delRec);
render(A);
ok(A.confirm.on(), '删棋谱弹二次确认');
const rOk2 = A.confirm.rOk;
A.onTap(rOk2.x + rOk2.w * 0.5, rOk2.y + rOk2.h * 0.5);
ok(Replay.list(uid).length === 13 && Replay.recent(uid).length === 1, '确认后棋谱删掉',
  Replay.list(uid).length + ' / ' + Replay.recent(uid).length);

/* ---- 排版：两档宽度都不出界、不叠字，标题与副题在两个页签下都在 ---- */
const ub = Store.add('T_棋局乙');
const uid2 = ub.user.id;
Store.setActive(uid2);
wx.setStorageSync('yj_save_v1_' + uid2 + '|gomoku|2|black',
  { e: { bd: '0000' }, mv: 5, lv: 2, ts: Date.now() });
for (let i = 1; i <= 1; i++) {
  Replay.push({ ts: i, game: 'gomoku', lv: 3, res: 'win', n: i, dur: 30, steps: [step] }, uid2);
}

function probeAt(W, H, tab, safeTop, safeBottom) {
  const B = new Archive(app, uid2);
  B.tab = tab;
  const cv = createCanvas(W * 2, H * 2);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  const pr = Probe.attach(g, { dpr: 2 });
  B.draw(g, W, H, safeTop, safeBottom);
  pr.detach();
  return { B: B, pr: pr };
}

[['saves', 44, 34], ['done', 44, 34]].forEach(function (c) {
  const r1 = probeAt(375, 812, c[0], c[1], c[2]);
  const out1 = Probe.outside(r1.pr.list, 375, 812, c[1], 812, 0.5);
  ok(out1.length === 0, '375×812 ' + c[0] + ' 文字不出界',
    out1.map(function (b) { return b.text; }).join('/'));
  const ov1 = Probe.overlaps(r1.pr.list, 0.5);
  ok(ov1.length === 0, '375×812 ' + c[0] + ' 文字不叠字',
    ov1.map(function (o) { return o.a.text + '×' + o.b.text; }).join('/'));
  const txt1 = r1.pr.list.map(function (b) { return b.text; }).join('');
  ok(txt1.indexOf('存') >= 0 && txt1.indexOf('档') >= 0, '375×812 ' + c[0] + ' 页头是「存档」');
  ok(txt1.indexOf('棋') >= 0 && txt1.indexOf('局') >= 0, '375×812 ' + c[0] + ' 主标题是「棋局」');
  ok(txt1.indexOf('未终之局') >= 0 && txt1.indexOf('已定之谱') >= 0,
    '375×812 ' + c[0] + ' 副题在');
});

const r2 = probeAt(320, 568, 'done', 20, 0);
const out2 = Probe.outside(r2.pr.list, 320, 568, 20, 568, 0.5);
ok(out2.length === 0, '320×568 文字不出界', out2.map(function (b) { return b.text; }).join('/'));
const ov2 = Probe.overlaps(r2.pr.list, 0.5);
ok(ov2.length === 0, '320×568 文字不叠字',
  ov2.map(function (o) { return o.a.text + '×' + o.b.text; }).join('/'));

/* ---- 空页：两组都空也给提示，不炸 ---- */
Replay.drop(uid2);
const uc = Store.add('T_棋局丙');
const E = new Archive(app, uc.user.id);
render(E);
ok(E.saves.length === 0 && E.recent.length === 0 && E.manual.length === 0, '三组皆空');
ok(E.hits.filter(function (h) { return h.type === 'act'; }).length === 0, '空页没有按钮');
E.tab = 'done';
render(E);
ok(E.hits.filter(function (h) { return h.type === 'act'; }).length === 0, '已终局空页没有按钮');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
