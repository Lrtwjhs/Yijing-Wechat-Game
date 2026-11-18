/* 手动档「索引 + 每册一 key」：迁移、新增、单册删除、上限
   设计文档：yj_man_idx_<uid> 索引 + yj_man_<uid>_<id> 每册一 key */
const path = require('path');
const ROOT = path.join(__dirname, '..');

const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  getStorageInfoSync: function () {
    return { keys: Object.keys(store), currentSize: 0, limitSize: 10240 };
  }
};

const Saves = require(path.join(ROOT, 'core/saves.js'));

let pass = 0, fail = 0;
function ok(c, name, extra) {
  if (c) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('> FAIL  ' + name + (extra === undefined ? '' : '  ' + extra)); }
}

const uid = 'u1';
const OLD = 'yj_man_v2_' + uid;
const IDX = 'yj_man_idx_' + uid;

/* ---- 一、旧大数组拆成一册一 key ---- */
store[OLD] = [
  { id: 'mA', game: 'gomoku', side: 'black', lv: 2, mv: 10, ts: 1, snap: { e: { bd: '0' }, mv: 10 } },
  { id: 'mB', game: 'go', side: 'white', lv: 3, mv: 20, ts: 2, snap: { e: { bd: '1' }, mv: 20 } }
];
let l = Saves.listManual(uid);
ok(l.length === 2, '旧数组迁出两册', l.length);
ok(!(OLD in store), '迁移后删掉旧大 key');
ok((store[IDX] || []).length === 2, '索引两条', (store[IDX] || []).length);
ok(!!store['yj_man_' + uid + '_mA'] && !!store['yj_man_' + uid + '_mB'], '每册各一个 key');
ok(store['yj_man_' + uid + '_mA'].snap.mv === 10, '正文内容完整');
ok(!!store['yj_man_mig_v3|' + uid], '迁移标记已写');

/* ---- 二、新增只写一册 + 索引 ---- */
const r = Saves.addManual(uid, { e: { bd: '2' }, mv: 30 }, { game: 'reversi', side: 'black', lv: 1 });
ok(r.ok === true, '新增成功', r.msg);
ok(!!store['yj_man_' + uid + '_' + r.id], '新册单独一个 key');
ok(!(OLD in store), '不再写旧大 key');
ok(Saves.countManual(uid) === 3, '计数只读索引', Saves.countManual(uid));
ok((store[IDX] || [])[0].id === r.id, '索引首条是最新一册');

/* ---- 三、删一册不动其他册 ---- */
const before = Object.keys(store).length;
Saves.removeManual(uid, 'mA');
ok(!('yj_man_' + uid + '_mA' in store), '被删册的 key 已清');
ok(!!store['yj_man_' + uid + '_mB'], '同账号另一册正文还在');
ok(Object.keys(store).length === before - 1, '只少了这一个 key');
ok((store[IDX] || []).length === 2, '索引少一条', (store[IDX] || []).length);

/* ---- 四、满 100 册拒绝 ---- */
const big = [];
for (let i = 0; i < 100; i++) big.push({ id: 'x' + i, game: 'gomoku', side: 'black', lv: 1, mv: i, ts: i, bytes: 8 });
store[IDX] = big;
const r4 = Saves.addManual(uid, { mv: 1 }, { game: 'gomoku', side: 'black', lv: 1 });
ok(r4.ok === false && /已满/.test(r4.msg), '满 100 册被拒', r4.msg);
ok((store[IDX] || []).length === 100, '被拒时索引不变', (store[IDX] || []).length);

/* ---- 五、迁移只跑一次：标记在就不再读旧数组 ---- */
store[IDX] = [];
store[OLD] = [{ id: 'zz', snap: { mv: 1 } }];
Saves.listManual(uid);
ok((store[IDX] || []).length === 0, '有标记时不再迁移旧数组');

console.log('结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
