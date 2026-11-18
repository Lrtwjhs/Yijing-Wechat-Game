/* 棋局页校验：存档中（自动十格 / 手动百局）与已终局（最近 / 存谱），
   一页五条、居中页脚；最近与存谱两处独立，存谱时间另记。 */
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
const Saves = require(path.join(ROOT, 'core/saves.js'));
const Archive = require(path.join(ROOT, 'screens/archive.js'));

const app = {
  lastToast: '',
  toast: function (t) { app.lastToast = t; },
  invalidate: function () {},
  back: function () { app.backs = (app.backs || 0) + 1; },
  openPlay: function () { app.played = Array.prototype.slice.call(arguments); },
  openReplay: function () { app.replayed = Array.prototype.slice.call(arguments); }
};

function render(A, W, H, st, sb) {
  W = W || 375; H = H || 812;
  const cv = createCanvas(W * 2, H * 2);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  A.draw(g, W, H, st === undefined ? 44 : st, sb === undefined ? 34 : sb);
  return g;
}

function acts(A, act) {
  return A.hits.filter(function (h) { return h.type === 'act' && h.act === act; });
}

/* ---- 造数据 ---- */
const ua = Store.add('T_棋局乙');
ok(ua.ok, '建测试账号');
const uid = ua.user.id;
Store.setActive(uid);

const snap = { e: { bd: '0000' }, lv: 2, mv: 7, ts: Date.now() - 60000 };
wx.setStorageSync(Saves.autoKey(uid, 'gomoku', 2, 'black'), snap);

const step = Replay.pack({ n: 1, bd: [0, 1], turn: 1 });
const ids = [];
for (let i = 1; i <= 8; i++) {
  ids.push(Replay.push({ ts: i, game: 'gomoku', side: 'black', lv: 3, res: 'win', n: i, dur: 30, steps: [step] }, uid));
}

const A = new Archive(app, uid);
ok(A.tab === 'saves' && A.sub === 'auto', '默认落在存档中 · 自动');
ok(A.auto.length === 1, '自动只列落过手的对局', A.auto.length);
ok(A.manual.length === 0, '手动为空');

render(A);
ok(acts(A, '续弈').length === 1 && acts(A, '删除').length === 1, '存档中两键齐全');

/* 续弈：带快照进对局 */
const go = acts(A, '续弈')[0];
A.onTap(go.x + go.w * 0.5, go.y + go.h * 0.5);
ok(app.played && app.played[0] === 'gomoku' && app.played[1] === 2 && app.played[2] === 'black',
  '续弈带棋种 / 档位 / 执子', app.played && app.played.join(' / '));
ok(app.played && app.played[3] && app.played[3].snap === snap, '续弈直接交快照');

/* 切到手动：空 */
const subManual = A.hits.filter(function (h) { return h.type === 'sub' && h.key === 'manual'; })[0];
A.onTap(subManual.x + subManual.w * 0.5, subManual.y + subManual.h * 0.5);
ok(A.sub === 'manual' && A.page === 0, '切到手动子页');
render(A);
ok(acts(A, '续弈').length === 0, '手动空页不给按钮');

/* 手动两局 */
Saves.addManual(uid, snap, { game: 'gomoku', side: 'black', lv: 2 });
Saves.addManual(uid, snap, { game: 'go', side: 'white', lv: 3 });
A.refresh();
ok(A.manual.length === 2, '手动两局');

/* 已终局 · 最近：十局里取前五，其余翻页 */
const tabDone = A.hits.filter(function (h) { return h.type === 'tab' && h.key === 'done'; })[0];
A.onTap(tabDone.x + tabDone.w * 0.5, tabDone.y + tabDone.h * 0.5);
ok(A.tab === 'done' && A.sub === 'recent', '切到已终局 · 最近');
render(A);
ok(acts(A, '复盘').length === 5, '一页五条', acts(A, '复盘').length);
ok(acts(A, '存谱').length === 5, '最近五条都可存谱');
ok(A.maxPage() === 1, '八局分两页');

/* 存谱：仍留在最近，只是不再给存谱键；存谱时间与终局时间分开 */
const pin = acts(A, '存谱')[0];
A.onTap(pin.x + pin.w * 0.5, pin.y + pin.h * 0.5);
ok(Replay.pinned(uid).length === 1, '存谱数 +1');
ok(A.recent.length === 8, '存谱后仍留在最近', A.recent.length);
render(A);
ok(acts(A, '存谱').length === 4, '已存过的那条不再给存谱键');
ok(A.pinned.length === 1, '存谱页有这一条');
const pr = Replay.pinned(uid)[0];
ok(typeof pr.pinTs === 'number' && pr.pinTs !== pr.ts,
  '存谱时间与终局时间分开', pr.ts + ' / ' + pr.pinTs);

/* 复盘 */
const rv = acts(A, '复盘')[1];
A.onTap(rv.x + rv.w * 0.5, rv.y + rv.h * 0.5);
ok(app.replayed && app.replayed[0] === uid, '复盘带上账号');

/* 翻页：十局两页 */
for (let i = 0; i < 4; i++) {
  Replay.push({ ts: 100 + i, game: 'go', side: 'white', lv: 3, res: 'lose', n: 3, dur: 10, steps: [step] }, uid);
}
A.refresh();
render(A);
const next = A.hits.filter(function (h) { return h.type === 'page' && h.d === 1; })[0];
ok(!!next, '超过五条给下一页');
A.onTap(next.x + next.w * 0.5, next.y + next.h * 0.5);
ok(A.page === 1, '翻到第二页');
ok(acts(A, '复盘').length === 5, '第二页也是五条');

/* 删自动档 */
A._setTab('saves');
A._setSub('auto');
render(A);
const del = acts(A, '删除')[0];
A.onTap(del.x + del.w * 0.5, del.y + del.h * 0.5);
render(A);
const rOk = A.confirm.rOk;
A.onTap(rOk.x + rOk.w * 0.5, rOk.y + rOk.h * 0.5);
ok(!wx.getStorageSync(Saves.autoKey(uid, 'gomoku', 2, 'black')), '自动档已删');
ok(A.auto.length === 0, '自动列表清空');
ok(A.manual.length === 2 && (wx.getStorageSync('yj_man_idx_' + uid) || []).length === 2,
  '删自动不影响手动', A.manual.length);

/* 排版：列表放满五条，两档宽度都不出界、不叠字 */
A._setTab('done');
A._setSub('recent');
render(A);
const cv1 = createCanvas(750, 1624);
const g1 = cv1.getContext('2d');
g1.setTransform(2, 0, 0, 2, 0, 0);
const pr1 = Probe.attach(g1, { dpr: 2 });
A.draw(g1, 375, 812, 44, 34);
pr1.detach();
const out1 = Probe.outside(pr1.list, 375, 812, 0, 812, 0.5);
ok(out1.length === 0, '375×812 文字不出界', out1.map(function (b) { return b.text; }).join('/'));
ok(Probe.overlaps(pr1.list, 0.5).length === 0, '375×812 文字不叠字');
const metas1 = pr1.list.filter(function (b) {
  return b.size <= 11.5 && b.x0 >= 30 && b.y0 > A.L.listTop - 1 && b.y0 < A.L.listTop + 5 * 70;
});
ok(metas1.length >= 5 && metas1.every(function (b) { return b.x1 < 375 - 18; }),
  '行内描述落在卡内', metas1.length);

/* 窄屏：整日期放不下时省年份，两行描述仍不出界 */
A._setTab('saves');
A._setSub('manual');
const cv2 = createCanvas(640, 1136);
const g2 = cv2.getContext('2d');
g2.setTransform(2, 0, 0, 2, 0, 0);
const pr2 = Probe.attach(g2, { dpr: 2 });
A.draw(g2, 320, 568, 20, 0);
pr2.detach();
ok(Probe.outside(pr2.list, 320, 568, 0, 568, 0.5).length === 0, '320×568 文字不出界');

/* 存谱里删除：只取消存谱，最近那条还在，按钮恢复「存谱」 */
A._setTab('done');
A._setSub('pinned');
A.refresh();
render(A);
const delPin = acts(A, '删除')[0];
ok(!!delPin, '存谱页给删除键');
A.onTap(delPin.x + delPin.w * 0.5, delPin.y + delPin.h * 0.5);
ok(A.confirm.box && A.confirm.box.title === '删 除', '存谱删除用统一的删除标题',
  A.confirm.box && A.confirm.box.title);
ok(A.confirm.box && /将从存谱删除/.test(A.confirm.box.msg),
  '存谱删除只说从存谱删除', A.confirm.box && A.confirm.box.msg);
ok(A.confirm.box && /执黑/.test(A.confirm.box.msg) && /境/.test(A.confirm.box.msg),
  '存谱删除括号带执子与境界', A.confirm.box && A.confirm.box.msg);
render(A);
const rOk2 = A.confirm.rOk;
A.onTap(rOk2.x + rOk2.w * 0.5, rOk2.y + rOk2.h * 0.5);
ok(A.pinned.length === 0 && Replay.pinned(uid).length === 0, '存谱已取消');
ok(A.recent.length === 10, '最近不因取消存谱而少一条', A.recent.length);

A._setSub('recent');
render(A);
ok(acts(A, '存谱').length === 5, '取消存谱后最近重新出现存谱键', acts(A, '存谱').length);

/* 最近里删除已存谱的一条：只移出最近，存谱仍保留 */
const pinAgain = acts(A, '存谱')[0];
A.onTap(pinAgain.x + pinAgain.w * 0.5, pinAgain.y + pinAgain.h * 0.5);
ok(Replay.pinned(uid).length === 1, '再存一谱');
render(A);
const keepId = A.pinned[0].id;
const delRecent = A.hits.filter(function (h) {
  return h.type === 'act' && h.act === '删除' && h.item && h.item.pinned;
})[0];
ok(!!delRecent, '最近页已存谱的行有删除键');
A.onTap(delRecent.x + delRecent.w * 0.5, delRecent.y + delRecent.h * 0.5);
ok(A.confirm.box && A.confirm.box.title === '删 除', '已存谱的最近删除也是删除',
  A.confirm.box && A.confirm.box.title);
ok(A.confirm.box && /将从最近删除/.test(A.confirm.box.msg),
  '最近删除只说从最近删除', A.confirm.box && A.confirm.box.msg);
ok(A.confirm.box && /执[黑白红]/.test(A.confirm.box.msg) && /境/.test(A.confirm.box.msg),
  '移出最近的括号带执子与境界', A.confirm.box && A.confirm.box.msg);
render(A);
const rOk3 = A.confirm.rOk;
A.onTap(rOk3.x + rOk3.w * 0.5, rOk3.y + rOk3.h * 0.5);
ok(A.recent.length === 9, '最近少一条', A.recent.length);
ok(A.pinned.length === 1 && !!Replay.find(uid, keepId), '存谱那条仍在', A.pinned.length);

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);

