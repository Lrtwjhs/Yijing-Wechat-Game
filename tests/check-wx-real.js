/* 真机约束模拟：mock 微信存储的真实限制
   —— 单 key 1MB、全机 10MB、getStorageInfoSync 带 currentSize/limitSize（单位 KB）。
   harness 的 mock 不做这些限制，所以「写不下」这条路一直没被覆盖。
   本脚本只测存储层，不画图。 */
const path = require('path');
const ROOT = path.join(__dirname, '..');

const KEY_MAX = 1024 * 1024;
let limitKB = 10240;
let store = {};
let throws = 0;

const bytesOf = v => (typeof v === 'string' ? v.length : JSON.stringify(v).length);
function totalBytes() {
  let n = 0;
  for (const k in store) n += bytesOf(store[k]) + k.length;
  return n;
}

global.wx = {
  getStorageSync: k => (store[k] === undefined ? '' : store[k]),
  setStorageSync: (k, v) => {
    const b = bytesOf(v);
    if (b > KEY_MAX) { throws++; throw new Error('exceed 1MB'); }
    let t = 0;
    for (const kk in store) if (kk !== k) t += bytesOf(store[kk]) + kk.length;
    if (t + b > limitKB * 1024) { throws++; throw new Error('exceed 10MB'); }
    store[k] = v;
  },
  removeStorageSync: k => { delete store[k]; },
  getStorageInfoSync: () => ({
    keys: Object.keys(store),
    currentSize: Math.ceil(totalBytes() / 1024),
    limitSize: limitKB
  })
};

const Replay = require(path.join(ROOT, 'core/replay.js'));
const Budget = require(path.join(ROOT, 'core/budget.js'));

let pass = 0, fail = 0;
function ok(c, msg, extra) {
  if (c) { pass++; console.log('  PASS  ' + msg + (extra === undefined ? '' : '  ' + extra)); }
  else { fail++; console.log('> FAIL  ' + msg + (extra === undefined ? '' : '  ' + extra)); }
}

const N = 15;
function chaos(turns) {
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
const rec = (steps, ts) => ({ ts: ts || 1, game: 'go', side: 'black', lv: 3, res: 'win', why: '数棋', n: steps.length, dur: 1, steps: steps });

console.log('\n一、getStorageInfoSync 给真值时，余量算得对');
ok(Budget.free() === limitKB * 1024 - totalBytes(), 'free = (limit − current) × 1024', Budget.free());

console.log('\n二、单 key 超 1MB：push 拒绝，不落任何键');
const huge = chaos(560);
const hugeBytes = Replay.measure(huge);
ok(hugeBytes > KEY_MAX, '样本单局超过 1MB', (hugeBytes / 1024 | 0) + 'KB');
const before = Object.keys(store).length;
const idHuge = Replay.push(rec(huge, 111), 'u_real');
ok(!idHuge, 'push 返回失败');
ok(Object.keys(store).length === before, '一个 key 都没落', Object.keys(store).length - before);
ok(throws > 0, '确实走到了微信抛异常那条路', throws + ' 次');

console.log('\n三、正常局照常入库');
const normal = chaos(60);
const id1 = Replay.push(rec(normal, 222), 'u_real');
ok(!!id1, '20KB 级单局入库', id1);
ok(Object.keys(store).some(k => k.indexOf('yj_rep_') === 0), '本体 key 已落地');

console.log('\n四、全机 10MB 写满：不崩、报失败、已有数据不损坏');
let k = 0;
while (totalBytes() < limitKB * 1024 - 8 * 1024 && k < 400) {
  try { wx.setStorageSync('junk_' + k, 'z'.repeat(200 * 1024)); } catch (e) { break; }
  k++;
}
const idFull = Replay.push(rec(chaos(80), 333), 'u_real');
ok(!idFull, '写满后 push 返回失败');
ok(!!Replay.find('u_real', id1), '原有棋谱仍可读回');
ok(Replay.measure(Replay.find('u_real', id1).steps) === Replay.measure(normal), '原有棋谱手数未变');

console.log('\n五、腾出空间后重试成功');
for (const kk of Object.keys(store)) if (kk.indexOf('junk_') === 0) delete store[kk];
const idRetry = Replay.push(rec(chaos(80), 444), 'u_real');
ok(!!idRetry, '腾空后同一操作可成功', idRetry);

console.log('\n六、每人 3.1MB 配额在真实余量下仍然生效');
ok(Budget.PER_USER === 3100 * 1024, 'PER_USER = 3.1MB');
ok(Budget.fits('u_real', 3100 * 1024) === false, '再加 3.1MB 被拒');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
