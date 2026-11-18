/* 存储体积：棋谱 v2（索引 + 一局一 key + 逐手差分）与旧档迁移的红线。
   纯 Node 跑，不需要 canvas。断言口径（与 core/replay.js 的常量对应）：
     · 单局不设上限，只受微信单 key 1MB 约束
     · 每人索引 ≤ 20KB（最近 10 + 存谱 100 的摘录）
     · 每人全部数据 ≤ 3.1MB（账号上限 3 人）
     · 三人合计 ≤ 9.3MB
     · 超过每人 3.1MB 直接拒收，不落任何 key
     · 旧 key yj_replay_v1 搬完即删，差分展开后与原快照逐手一致 */

const path = require('path');
const ROOT = path.join(__dirname, '..');
const Replay = require(path.join(ROOT, 'core/replay.js'));

const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  getStorageInfoSync: function () { return { keys: Object.keys(store) }; }
};

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

function sizeOf(k) { return store[k] === undefined ? 0 : JSON.stringify(store[k]).length; }

/* 一个人的棋谱总量：索引 key + 名下所有单局 key */
function userBytes(uid) {
  const p = Replay.REC_PREFIX + uid + '_';
  let n = sizeOf(Replay.IDX_PREFIX + uid);
  const ks = Object.keys(store);
  for (let i = 0; i < ks.length; i++) if (ks[i].indexOf(p) === 0) n += sizeOf(ks[i]);
  return n;
}

const N = 19;

/* 19 路围棋：每手落一子，偶尔提两子（棋盘差分会同时出现增与删） */
function goSteps(turns) {
  const bd = [];
  for (let i = 0; i < N * N; i++) bd.push(0);
  const steps = [Replay.pack({
    n: 0, board: bd.slice(), turn: 1, capMe: 0, capAI: 0, ko: 0, last: null, ov: false
  })];
  for (let i = 0; i < turns; i++) {
    bd[i] = (i % 2) ? 2 : 1;
    if (i > 12 && i % 9 === 0) { bd[i - 7] = 0; bd[i - 6] = 0; }
    steps.push(Replay.pack({
      n: i + 1, board: bd.slice(), turn: 1,
      capMe: (i / 40) | 0, capAI: (i / 60) | 0, ko: i % 3,
      last: { x: i % N, y: (i / N) | 0, color: (i % 2) ? 2 : 1 }, ov: false
    }));
  }
  return steps;
}

/* 每一步整盘乱跳的假棋谱：用来造一个超大单局 */
function chaosSteps(turns) {
  const steps = [];
  for (let i = 0; i <= turns; i++) {
    const bd = [];
    for (let j = 0; j < N * N; j++) bd.push((i * 7 + j * 3 + (j >> 2)) % 4 - 1);
    steps.push(Replay.pack({
      n: i, board: bd, turn: 1, capMe: i, capAI: 0, ko: 0,
      last: { x: i % N, y: (i / N) | 0, color: 1 }, ov: false
    }));
  }
  return steps;
}

/* ---- 一、单局：一份 250 手的围棋，key 内是首帧 + 逐手差分 ---- */
const uidA = 'u_store_a';
const stepsA = goSteps(250);
const idA = Replay.push({
  ts: 1000, game: 'go', side: 'black', lv: 5, res: 'win', why: '数棋',
  n: 250, dur: 900, steps: stepsA
}, uidA);
ok(!!idA, '一局入库');
const keyA = Replay.REC_PREFIX + uidA + '_' + idA;
ok(sizeOf(keyA) > 0 && sizeOf(keyA) < 1024 * 1024, '单局 key 在微信 1MB 以内', sizeOf(keyA) + ' 字节');
ok(store[keyA] && store[keyA].v === 2 && store[keyA].d.length === 250,
  '单局存首帧 + 250 条差分', store[keyA] && (store[keyA].d.length + ' 条'));

const back = Replay.find(uidA, idA);
ok(!!back && JSON.stringify(back.steps) === JSON.stringify(stepsA),
  '差分展开与原快照逐手一致', back && (back.steps.length + ' 手'));
ok(back && back.steps.length === stepsA.length, '手数不丢', back && back.steps.length);

/* ---- 二、索引：最近 10 + 存谱 100，摘录不夹带 steps ---- */
const fill = goSteps(120);
for (let i = 0; i < 120; i++) {
  const id = Replay.push({
    ts: 2000 + i, game: 'go', side: 'white', lv: 4, res: 'lose', why: '中盘',
    n: 120, dur: 300, steps: fill
  }, uidA);
  if (i < 100) Replay.pin(uidA, id);
}
ok(Replay.recent(uidA).length === 10, '最近只留 10 局', Replay.recent(uidA).length);
ok(Replay.pinned(uidA).length === 100, '存谱满 100 局', Replay.pinned(uidA).length);
const idxA = sizeOf(Replay.IDX_PREFIX + uidA);
ok(idxA <= 20 * 1024, '每人索引 ≤ 20KB', idxA + ' 字节');
const idxRow = Replay.list(uidA)[0];
ok(idxRow.steps === undefined, '索引条目不夹带整册快照');

/* ---- 三、每人 / 三人总量 ---- */
const uids = [uidA];
for (let u = 1; u < 3; u++) {
  const uid = 'u_store_' + u;
  uids.push(uid);
  for (let i = 0; i < 120; i++) {
    const id = Replay.push({
      ts: 3000 + u * 1000 + i, game: 'go', side: 'black', lv: 3, res: 'win', why: '数棋',
      n: 120, dur: 200, steps: fill
    }, uid);
    if (i < 100) Replay.pin(uid, id);
  }
}
let worst = 0, total = 0;
for (let i = 0; i < uids.length; i++) {
  const b = userBytes(uids[i]);
  total += b;
  if (b > worst) worst = b;
}
ok(worst <= 3.1 * 1024 * 1024, '每人全部数据 ≤ 3.1MB', worst + ' 字节');
ok(total <= 9.3 * 1024 * 1024, '三人合计 ≤ 9.3MB', total + ' 字节');

/* ---- 四、单局不设上限；总量超 3.1MB 才拒收 ---- */
const bigSteps = chaosSteps(200);
ok(Replay.measure(bigSteps) > 200 * 1024, '样本单局已超过 200KB', Replay.measure(bigSteps) + ' 字节');
const bigId = Replay.push({
  ts: 9999, game: 'go', side: 'black', lv: 3, res: 'win', why: '数棋',
  n: 200, dur: 1, steps: bigSteps
}, 'u_store_big');
ok(!!bigId, '超大单局照常入库（单局不设上限）', bigId);
ok(!!store[Replay.REC_PREFIX + 'u_store_big_' + bigId], '本体 key 已落地');

/* 一局本身就把 3.1MB 预算撑爆：拒收且不落键 */
const huge = chaosSteps(1800);
ok(Replay.measure(huge) > Replay.USER_BUDGET, '超大单局确实超过 3.1MB', Replay.measure(huge) + ' 字节');
const hugeId = Replay.push({
  ts: 10000, game: 'go', side: 'black', lv: 3, res: 'win', why: '数棋',
  n: 1800, dur: 1, steps: huge
}, 'u_store_huge');
ok(hugeId === false, '超过每人 3.1MB 直接拒收');
const hugeKeys = Object.keys(store).filter(function (k) { return k.indexOf('u_store_huge') >= 0; });
ok(hugeKeys.length === 0, '拒收时一个 key 都不落', hugeKeys.length);

/* ---- 五、旧档迁移：搬到新结构、逐手一致、旧 key 删掉 ---- */
const legacySteps = goSteps(60);
store[Replay.KEY] = {
  legacyA: [
    { ts: 11, game: 'go', side: 'black', lv: 3, res: 'win', why: '数棋', n: 60, dur: 100, steps: legacySteps },
    { ts: 12, game: 'go', side: 'white', lv: 3, res: 'lose', why: '认输', n: 60, dur: 100, steps: legacySteps },
    { ts: 13, pinned: true, game: 'go', side: 'black', lv: 5, res: 'win', why: '数棋', n: 60, dur: 100, steps: legacySteps }
  ],
  legacyB: [{ ts: 5, game: 'gomoku', steps: [Replay.pack({ n: 1, bd: [0, 1], turn: 1 })] }]
};
const mig = Replay.list('legacyA');
ok(mig.length === 3, '旧档三局搬到新结构', mig.length);
ok(store[Replay.KEY] === undefined, '旧 key 搬完即删');
ok(mig[0].ts === 13 && mig[0].pinned === true && mig[0].pinTs === 13,
  '旧存谱带存谱时间', mig[0].ts + ' / ' + mig[0].pinTs);
const ming = Replay.find('legacyA', mig[0].id);
ok(!!ming && ming.steps.length === 61 && JSON.stringify(ming.steps) === JSON.stringify(legacySteps),
  '迁移后逐手一致', ming && ming.steps.length);
ok(Replay.list('legacyB').length === 1, '同一次迁移覆盖所有账号');
const migB = Replay.list('legacyB')[0];
ok(migB && store[Replay.REC_PREFIX + 'legacyB_' + migB.id] !== undefined,
  '每个账号每局各占一个 key');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
