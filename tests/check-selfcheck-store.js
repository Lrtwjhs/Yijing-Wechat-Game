/* 自检里的存储压力项：用两种 mock 各跑一遍
   1. 严格（1MB/key、10MB 总容量）→ 应全部符合预期，且原有 key 不丢
   2. 宽松（不设限、不抛）→ 应被判定为异常，不能把「写不进去」误报成通过 */
const path = require('path');
const ROOT = path.join(__dirname, '..');

let store = {};
let strict = true;
let limitKB = 10240;
const KEY_MAX = 1024 * 1024;
const bytes = v => (typeof v === 'string' ? v.length : JSON.stringify(v).length);
function total() {
  let n = 0;
  for (const k in store) n += bytes(store[k]) + k.length;
  return n;
}

global.wx = {
  getStorageSync: k => (store[k] === undefined ? '' : store[k]),
  setStorageSync: (k, v) => {
    const b = bytes(v);
    if (strict && b > KEY_MAX) throw new Error('exceed key');
    let t = 0;
    for (const kk in store) if (kk !== k) t += bytes(store[kk]) + kk.length;
    if (strict && t + b > limitKB * 1024) throw new Error('exceed total');
    store[k] = v;
  },
  removeStorageSync: k => { delete store[k]; },
  getStorageInfoSync: () => ({
    keys: Object.keys(store),
    currentSize: Math.ceil(total() / 1024),
    limitSize: limitKB
  })
};

const SC = require(path.join(ROOT, 'core/selfcheck.js'));

let pass = 0, fail = 0;
function ok(c, msg, extra) {
  if (c) { pass++; console.log('  PASS  ' + msg + (extra === undefined ? '' : '  ' + extra)); }
  else { fail++; console.log('> FAIL  ' + msg + (extra === undefined ? '' : '  ' + extra)); }
}

console.log('\n一、严格环境：全部符合预期');
store = { yj_hist_v1: { u1: [{ ts: 1, g: 'go', r: 'w' }] }, 'yj_auto_v3_u1|go|3|b': 'x'.repeat(1000) };
const R1 = SC.storageCheck();
const names1 = R1.items.map(i => i[0]);
ok(R1.items.length === 5, '五项都跑了', names1.join(' / '));
ok(R1.ok === true, '整体判定为通过', R1.items.map(i => i[0] + '=' + i[1]).join(' | '));
ok(names1.indexOf('单键 1MB+') >= 0 && R1.items[1][1] === '已拒绝', '1MB 单键被拒', R1.items[1][1]);
ok(/被拒/.test(R1.items[2][1]), '写满后被拒', R1.items[2][1]);
ok(!!store['yj_hist_v1'] && store['yj_auto_v3_u1|go|3|b'] === 'x'.repeat(1000), '原有 key 完好');
ok(Object.keys(store).every(k => k.indexOf('__qa_') !== 0), '临时键已清空', Object.keys(store).length + ' 个键');

console.log('\n二、宽松环境：必须报异常');
strict = false;
store = {};
const R2 = SC.storageCheck();
ok(R2.ok === false, '判定为不通过');
ok(R2.items[1][1] === '未拦截', '单键 1MB 未拦截只记录、不判负', R2.items[1][1]);
ok(R2.items[2][1] === '80 块后仍能写', '写满未被拒被标出', R2.items[2][1]);
ok(Object.keys(store).every(k => k.indexOf('__qa_') !== 0), '宽松环境同样清理干净', Object.keys(store).length + ' 个键');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
