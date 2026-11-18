/* 存储已满与写盘异常：
     · 配额/册数到顶（手动 100 册、每人 3.1MB、存谱 100 局）→ 开「存储已满」
     · 写盘异常 → 同样开「存储已满」，删旧再试；仍失败报「存储写入失败 · 异常暂时不可写 · 请稍后重试」
   用可控的 quota 钩子让某一类 key 写失败，逐条验证删除、重试与继续。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');
const Probe = require(path.join(__dirname, 'probe.js'));

const store = {};
let failPred = null;
function usedBytes() {
  let n = 0;
  const ks = Object.keys(store);
  for (let i = 0; i < ks.length; i++) {
    const v = store[ks[i]];
    n += (typeof v === 'string' ? v.length : JSON.stringify(v).length);
  }
  return n;
}
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) {
    if (failPred && failPred(k)) throw new Error('exceed storage');
    store[k] = v;
  },
  removeStorageSync: function (k) { delete store[k]; },
  getStorageInfoSync: function () {
    return { keys: Object.keys(store), currentSize: Math.ceil(usedBytes() / 1024), limitSize: 10240 };
  },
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
const Saves = require(path.join(ROOT, 'core/saves.js'));
const Replay = require(path.join(ROOT, 'core/replay.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));
Play.FULL_RETRY_MS = 0;    /* 同步走重试，逐条断言；末尾另测异步置灰 */

const app = {
  lastToast: '',
  backs: 0,
  homes: 0,
  played: [],
  invalidate: function () {},
  toast: function (t) { app.lastToast = t; },
  back: function () { app.backs++; },
  home: function () { app.homes++; },
  openPlay: function (g, lv, side, o) { app.played.push([g, lv, side, o]); },
  openReplay: function () {},
  openLevels: function () {}
};

const cv = createCanvas(750, 1624);
const g = cv.getContext('2d');
g.setTransform(2, 0, 0, 2, 0, 0);
function draw(p) { p.draw(g, 375, 812, 44, 34); }
function tapRect(p, r) { p.onTap(r.x + r.w * 0.5, r.y + r.h * 0.5); }
function okConfirm(p) { p.onTap(p.askOk.x + p.askOk.w * 0.5, p.askOk.y + p.askOk.h * 0.5); }

const isAuto = function (k) { return k.indexOf('yj_auto_v3_') === 0; };
const isManual = function (k) {
  /* 手动档现在是「索引 + 每册一 key」，v2 大数组只在迁移时读 */
  if (k.indexOf('yj_man_idx_') === 0) return true;
  return k.indexOf('yj_man_') === 0 &&
    k.indexOf('_v2_') < 0 && k.indexOf('_idx_') < 0 && k.indexOf('_mig_') < 0;
};

/* 19 路围棋的假棋谱：每步整盘变一次，只用来撞配额 */
function stepsOf(turns) {
  const out = [];
  for (let i = 0; i <= turns; i++) {
    const bd = [];
    for (let j = 0; j < 361; j++) bd.push((i + j) % 3);
    out.push(Replay.pack({ board: bd, turn: 1, passes: 0, lastMove: i % 361, capMe: 0, capAI: 0 }));
  }
  return out;
}

/* ---- 一、微信写盘异常：同样开「存储已满」，删一格再试 ---- */
const ua = Store.add('T_满甲');
Store.setActive(ua.user.id);
const uid = ua.user.id;
const step = Replay.pack({ n: 1, bd: [0, 1], turn: 1 });
const IO = '存储写入失败 · 异常暂时不可写 · 请稍后重试';

Saves.writeAuto(uid, 'gomoku', 2, 'black', { e: { bd: '0' }, lv: 2, mv: 5, ts: 11 });
Saves.writeAuto(uid, 'gomoku', 3, 'black', { e: { bd: '0' }, lv: 3, mv: 7, ts: 12 });

const p = new Play(app, 'gomoku', { side: 'black', levelN: 1 });
ok(!!p.engine, '五子棋对局起得来');
draw(p);

failPred = isAuto;
ok(p.saveNow() === false, '自动存档写盘异常时返回失败');
ok(!!p.full && p.full.ctx === 'saves' && p.full.tab === 'auto', '写盘异常也开「存储已满 · 自动」',
  p.full && (p.full.ctx + ' / ' + p.full.tab));

const autoBefore = Saves.listAuto(uid).length;
draw(p);
tapRect(p, p.fullRects.rows[0]);
draw(p);
okConfirm(p);
ok(Saves.listAuto(uid).length === autoBefore - 1, '确认后删掉一格', Saves.listAuto(uid).length);
ok(!!p.full && app.lastToast === IO, '删了仍写不进去 → 报写盘异常并留窗', app.lastToast);

failPred = null;
draw(p);
tapRect(p, p.fullRects.rows[0]);
draw(p);
okConfirm(p);
ok(p.full === null && app.lastToast === '存储成功', '腾出空间后重试成功即收窗');

/* 手动存档写盘异常：同样开窗，删一册后重试 */
Saves.addManual(uid, { e: { bd: '0' }, mv: 1, lv: 2 }, { game: 'gomoku', side: 'black', lv: 2 });
failPred = isManual;
const manBefore = Saves.listManual(uid).length;
p.saveManual();
ok(!!p.full && p.full.tab === 'man', '手动写盘异常 → 手动页');
ok(Saves.listManual(uid).length === manBefore, '写失败不落册', Saves.listManual(uid).length);
failPred = null;      /* 删除与重试都应写成功 */
draw(p);
tapRect(p, p.fullRects.rows[0]);
draw(p);
okConfirm(p);
ok(p.full === null && Saves.listManual(uid).length === manBefore, '删一册、重存一册，收窗',
  Saves.listManual(uid).length);

/* ---- 一·补、离开时写盘异常：留页，删一格重试成功才离开 ---- */
Saves.writeAuto(uid, 'gomoku', 4, 'black', { e: { bd: '0' }, lv: 4, mv: 9, ts: 31 });
failPred = isAuto;
app.backs = 0;
p.askLeave(false);
draw(p);
okConfirm(p);
ok(app.backs === 0 && !!p.full && p.full.tab === 'auto', '写盘异常时人留在对战页',
  'backs ' + app.backs);
failPred = null;
draw(p);
tapRect(p, p.fullRects.rows[0]);
draw(p);
okConfirm(p);
ok(app.backs === 1 && p.full === null && app.lastToast === '存储成功', '删后重试成功才离开',
  'backs ' + app.backs);

/* 放弃存储：关窗并继续离开 */
Saves.writeAuto(uid, 'gomoku', 5, 'black', { e: { bd: '0' }, lv: 5, mv: 11, ts: 41 });
failPred = isAuto;
app.backs = 0;
p.askLeave(false);
draw(p);
okConfirm(p);
ok(!!p.full, '写不下 → 再开窗');
draw(p);
tapRect(p, p.fullRects.cancel);
ok(p.full === null && app.lastToast === '本局不存储' && app.backs === 1, '放弃存储后照常离开',
  'backs ' + app.backs);
failPred = null;

/* ---- 二、手动档满 100：开窗落在手动页，删除 + 重试 ---- */
for (let i = 0; i < 100; i++) {
  Saves.addManual(uid, { e: { bd: '0' }, mv: i + 1, lv: 2 }, { game: 'gomoku', side: 'black', lv: 2 });
}
ok(Saves.listManual(uid).length === 100, '先存满 100 册');
p.saveManual();
ok(!!p.full && p.full.ctx === 'saves' && p.full.tab === 'man', '手动满 → 手动页',
  p.full && (p.full.ctx + ' / ' + p.full.tab));

const prb = Probe.attach(g, { dpr: 2 });
draw(p);
prb.detach();
const txt = prb.list.map(function (b) { return b.text; }).join('');
ok(txt.indexOf('存') >= 0 && txt.indexOf('储') >= 0 && txt.indexOf('满') >= 0, '标题画着「存储已满」');
ok(txt.indexOf('删') >= 0 && txt.indexOf('除') >= 0, '行尾有「删除」');
ok(txt.indexOf('放') >= 0 && txt.indexOf('弃') >= 0, '底部是「放弃存储」');
ok(p.fullRects.tabs.length === 2 && p.fullRects.rows.length >= 1, '两页签 + 至少一行',
  p.fullRects.tabs.length + ' / ' + p.fullRects.rows.length);

draw(p);
tapRect(p, p.fullRects.rows[0]);
ok(!!p.askBox && p.askBox.danger === true && p.askBox.okText === '删 除', '点删除先弹二次确认');
ok(!!p.askBox && p.askBox.msg.indexOf('手动存档') >= 0, '确认语写「手动存档」',
  p.askBox && p.askBox.msg);
draw(p);
okConfirm(p);
ok(p.full === null, '删一册后重试成功即收窗');
ok(Saves.listManual(uid).length === 100, '删一册、重存一册，净数不变', Saves.listManual(uid).length);
ok(app.lastToast === '存储成功', '手动收窗提示存储成功', app.lastToast);
const mIdx0 = (store['yj_man_idx_' + uid] || [])[0];
const mRec0 = mIdx0 && store['yj_man_' + uid + '_' + mIdx0.id];
ok(!!mIdx0 && mIdx0.hasSteps === true, '手动索引记下「有过程」');
ok(!!mRec0 && Array.isArray(mRec0.snap.steps) && mRec0.snap.steps.length === (mRec0.snap.mv | 0) + 1,
  '手动存档正文带逐手过程', mRec0 && mRec0.snap.steps && mRec0.snap.steps.length);

/* 放弃存储：关窗、不落档，并提示本局不存储 */
p.saveManual();    /* 又满 100，重新开窗 */
ok(!!p.full, '手动再满 → 再开窗');
draw(p);
tapRect(p, p.fullRects.cancel);
ok(p.full === null && app.lastToast === '本局不存储', '放弃存储提示本局不存储', app.lastToast);

/* ---- 三、终局棋谱超每人 3.1MB：最近页，删了也不够，留窗提示 ---- */
const ub = Store.add('T_满乙');
Store.setActive(ub.user.id);
const uid2 = ub.user.id;
const fill = stepsOf(120);          /* 每局约 350KB */
for (let i = 0; i < 7; i++) {
  Replay.push({ ts: 20 + i, game: 'go', side: 'black', lv: 3, res: 'win', n: 120, dur: 9, steps: fill }, uid2);
}
ok(Replay.recent(uid2).length === 7, '先垫 7 局', Replay.recent(uid2).length);

const p2 = new Play(app, 'gomoku', { side: 'black', levelN: 1 });
p2.steps = stepsOf(1800);           /* 单局约 3.4MB，必超配额 */
p2.over = { result: 'win', why: '连五' };
p2.startedAt = Date.now() - 5000;
p2.replaySave();
ok(!!p2.full && p2.full.ctx === 'done' && p2.full.tab === 'recent', '超配额 → 最近页',
  p2.full && (p2.full.ctx + ' / ' + p2.full.tab));

const recentBefore = Replay.recent(uid2).length;
draw(p2);
tapRect(p2, p2.fullRects.rows[0]);
ok(!!p2.askBox && p2.askBox.msg.indexOf('最近') >= 0, '终局删除的确认语写「最近」',
  p2.askBox && p2.askBox.msg);
draw(p2);
okConfirm(p2);
ok(Replay.recent(uid2).length === recentBefore - 1, '最近少一条', Replay.recent(uid2).length);
ok(!!p2.full && app.lastToast === '存储失败 · 空间仍不足', '仍不够时留窗并报信息条', app.lastToast);

draw(p2);
tapRect(p2, p2.fullRects.cancel);
ok(p2.full === null && app.lastToast === '本局不存储', '放弃存储后关窗', app.lastToast);

/* ---- 四、存谱满 100：开窗落在存谱页，删后重试 ---- */
const uc = Store.add('T_满丙');
Store.setActive(uc.user.id);
const uid3 = uc.user.id;
for (let i = 0; i < 100; i++) {
  const id = Replay.push({ ts: i + 1, game: 'gomoku', side: 'black', lv: 1, res: 'win', n: 1, dur: 1, steps: [step] }, uid3);
  Replay.pin(uid3, id);
}
ok(Replay.pinned(uid3).length === 100, '先存满 100 局', Replay.pinned(uid3).length);

const p3 = new Play(app, 'gomoku', { side: 'black', levelN: 1 });
p3.over = { result: 'win', why: '连五' };
p3.startedAt = Date.now() - 3000;
p3.replaySave();
p3.overClosed = true;
draw(p3);
const bArch = (p3.L.btns || []).filter(function (b) { return b.id === 'endArchive'; })[0];
ok(!!bArch, '结算后有「棋局存谱」');
tapRect(p3, bArch);
ok(!!p3.full && p3.full.ctx === 'done' && p3.full.tab === 'pinned', '存谱满 → 落在存谱页',
  p3.full && p3.full.tab);
const pinBefore = Replay.pinned(uid3).length;
draw(p3);
tapRect(p3, p3.fullRects.rows[0]);
draw(p3);
okConfirm(p3);
ok(p3.full === null, '删一谱后重试成功收窗');
ok(Replay.pinned(uid3).length === pinBefore, '删一存一，存谱数不变', Replay.pinned(uid3).length);
ok(app.lastToast === '存储成功', '存谱重试成功提示', app.lastToast);

/* ---- 五、删除后先置灰，再重试（异步路径，仍用存谱满触发） ---- */
Replay.drop(uid3);    /* 清空再铺一批，保证又是满 100 且刚存的新局 */
for (let i = 0; i < 100; i++) {
  const id = Replay.push({ ts: 500 + i, game: 'gomoku', side: 'white', lv: 1, res: 'win', n: 1, dur: 1, steps: [step] }, uid3);
  Replay.pin(uid3, id);
}
ok(Replay.pinned(uid3).length === 100, '再存满 100 局', Replay.pinned(uid3).length);

Play.FULL_RETRY_MS = 80;
const p4 = new Play(app, 'gomoku', { side: 'white', levelN: 1 });
p4.over = { result: 'win', why: '连五' };
p4.startedAt = Date.now() - 2000;
p4.replaySave();
p4.overClosed = true;
draw(p4);
const bArch4 = (p4.L.btns || []).filter(function (b) { return b.id === 'endArchive'; })[0];
tapRect(p4, bArch4);
ok(!!p4.full && p4.full.tab === 'pinned', '存谱满 → 再开窗');
draw(p4);
tapRect(p4, p4.fullRects.rows[0]);
draw(p4);
okConfirm(p4);
ok(!!p4.full && p4.full.busy === true, '确认删除后先置灰');
ok(app.lastToast === '删除成功', '信息条先报删除成功', app.lastToast);
if (p4.fullRects.rows.length) {
  tapRect(p4, p4.fullRects.rows[0]);
  ok(!p4.askBox, '置灰期间删除键不响应');
}
tapRect(p4, p4.fullRects.cancel);
ok(!!p4.full, '置灰期间放弃存储不响应');

setTimeout(function () {
  ok(p4.full === null, '重试成功后收窗');
  ok(app.lastToast === '存储成功', '信息条报存储成功', app.lastToast);
  ok(Replay.pinned(uid3).length === 100, '存谱数仍满 100', Replay.pinned(uid3).length);

  /* 账号上限 3 位 */
  const u4 = Store.add('T_满丁');
  ok(u4.ok === false && u4.msg.indexOf('3') >= 0, '第 4 位账号被拒', u4.msg);

  /* 删号补清：自动档是每格一 key，手动档一 key，都要随账号消失 */
  Saves.writeAuto(uid2, 'go', 3, 'black', { e: { bd: '0' }, lv: 3, mv: 5, ts: 71 });
  Saves.addManual(uid2, { e: { bd: '0' }, mv: 2, lv: 3 }, { game: 'go', side: 'black', lv: 3 });
  Store.remove(uid2);
  const left = Object.keys(store).filter(function (k) { return k.indexOf(uid2) >= 0; });
  ok(left.length === 0, '删账号不残留任何 key', left.join(',') || '0');

  /* 开机清残留：不属于现存账号的键与流水段落直接删 */
  store['yj_auto_v3_ghost|go|1|black'] = { e: { bd: '0' } };
  store['yj_man_v2_ghost'] = [];
  store['yj_rep_idx_ghost'] = [];
  store['yj_hist_v1'] = store['yj_hist_v1'] || {};
  store['yj_hist_v1'].ghost = [{ ts: 1 }];
  const swept = Store.sweep();
  ok(!store['yj_auto_v3_ghost|go|1|black'] && !store['yj_man_v2_ghost'],
    '孤儿存档被清掉');
  ok(store['yj_hist_v1'].ghost === undefined, '流水剔除不在册的 uid');
  ok(swept >= 3, '清扫有计数', swept);
  ok(!!Replay.pinned(uid3), '现存账号的棋谱不受清扫影响', Replay.pinned(uid3).length);

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}, 300);
