/* 自动档「索引 + 每格一 key」：旧档补索引、列表只读索引、写入同步、删格与删号
   设计文档：yj_auto_idx_<uid> 索引 + yj_auto_v3_<uid>_<game>_<lv>_<side> 每格一 key */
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

const uid = 'a1';
const IDX = 'yj_auto_idx_' + uid;
const MIG = 'yj_auto_idx_mig|' + uid;
function AK(g, lv, side) { return Saves.autoKey(uid, g, lv, side); }

/* ---- 一、旧版直写：首次列表扫一遍五十格补索引 ---- */
store[AK('gomoku', 2, 'black')] = { e: { bd: '0' }, lv: 2, mv: 5, ts: 10 };
store[AK('go', 3, 'white')] = { e: { bd: '0' }, lv: 3, mv: 9, ts: 20 };
let l = Saves.listAuto(uid);
ok(l.length === 2, '旧档补出两格', l.length);
ok(l[0].game === 'go' && l[0].mv === 9, '按落档时间倒序');
ok(l[0].snap === undefined, '列表不夹带整册快照');
ok(Array.isArray(store[IDX]) && store[IDX].length === 2, '索引两条', (store[IDX] || []).length);
ok(!!store[MIG], '补索引标记已写');

/* ---- 二、列表只读索引：正文改脏也不影响摘要 ---- */
store[AK('gomoku', 2, 'black')] = { e: { bd: '0' }, lv: 2, mv: 99, ts: 10 };
l = Saves.listAuto(uid);
const gm = l.filter(function (x) { return x.game === 'gomoku'; })[0];
ok(!!gm && gm.mv === 5, '列表只认索引，不读正文', gm && gm.mv);
ok(!!gm && gm.sideName === '执黑', '执子名由棋种表补上', gm && gm.sideName);

/* ---- 三、writeAuto：正文与索引一起写 ---- */
const rec = { e: { bd: '1' }, lv: 4, mv: 12, ts: 30, steps: ['s0', 's1'] };
ok(Saves.writeAuto(uid, 'reversi', 4, 'black', rec) === true, '写入成功');
const rv = (store[IDX] || []).filter(function (x) { return x.game === 'reversi'; })[0];
ok(!!rv && rv.mv === 12 && rv.lv === 4 && rv.hasSteps === true,
  '索引摘要更新（含 hasSteps）', rv && JSON.stringify(rv));
ok(store[AK('reversi', 4, 'black')].steps.length === 2, '正文内容完整');
ok(Saves.readAuto(uid, 'reversi', 4, 'black').mv === 12, '按坐标取回正文');
ok(Saves.listAuto(uid)[0].game === 'reversi', '新档排最前');

/* ---- 四、同格覆盖：索引不新增 ---- */
Saves.writeAuto(uid, 'reversi', 4, 'black', { e: { bd: '2' }, lv: 4, mv: 20, ts: 40 });
const same = (store[IDX] || []).filter(function (x) {
  return x.game === 'reversi' && x.lv === 4 && x.side === 'black';
});
ok(same.length === 1 && same[0].mv === 20, '同格新局覆盖旧局', same.length);
ok((store[IDX] || []).length === 3, '索引仍三条', (store[IDX] || []).length);

/* ---- 五、删一格：正文与索引一起清 ---- */
Saves.clearAuto(uid, 'gomoku', 2, 'black');
ok(!store[AK('gomoku', 2, 'black')], '正文已删');
ok(!(store[IDX] || []).some(function (x) {
  return x.game === 'gomoku' && x.lv === 2 && x.side === 'black';
}), '索引少一条');
ok(Saves.listAuto(uid).length === 2, '列表剩两格', Saves.listAuto(uid).length);

/* ---- 六、删账号：索引与标记一并清 ---- */
Saves.dropAll(uid);
ok(!store[IDX] && !store[MIG], '删账号清索引与标记');
ok(!store[AK('go', 3, 'white')], '删账号清正文');

/* ---- 七、访客只写正文，不建索引 ---- */
Saves.writeAuto('', 'gomoku', 1, 'black', { e: { bd: '0' }, mv: 1, ts: 1 });
ok(!!store['yj_auto_v3_guest|gomoku|1|black'], '访客正文照写');
ok(!store['yj_auto_idx_guest'], '访客不建索引');

/* ---- 八、配额不足：报 full，不落正文也不碰索引 ----
   配额按索引口径（bytes）快查，这里用一条 3.1MB 的手动索引项把额度吃满 */
const uid2 = 'a2';
const AK2 = function (g, lv, side) { return Saves.autoKey(uid2, g, lv, side); };
store['yj_man_idx_' + uid2] = [{
  id: 'm1', game: 'gomoku', side: 'black', lv: 1, mv: 1, ts: 1,
  bytes: 3100 * 1024, hasSteps: true
}];
const err = {};
const w = Saves.writeAuto(uid2, 'gomoku', 1, 'black', { e: { bd: '0' }, mv: 3, ts: 1 }, err);
ok(w === false && err.code === 'full', '配额不足报 full', err.code);
ok(!store[AK2('gomoku', 1, 'black')], '空间不足不落正文');
const idx2 = store['yj_auto_idx_' + uid2];
ok(!idx2 || idx2.length === 0, '空间不足不新增索引条目', idx2 && idx2.length);

/* ---- 九、v1 旧格档位与格位不一致时，索引记格位，续弈按格位回查 ---- */
const uid3 = 'a3';
store['yj_save_v1_' + uid3 + '|gomoku|4|black'] = { e: { bd: '0' }, lv: 2, mv: 6, ts: 5 };
const l3 = Saves.listAuto(uid3);
ok(l3.length === 1 && l3[0].lv === 4, '索引记格位 4，不记快照里的 2', l3[0] && l3[0].lv);
ok(!!Saves.readAuto(uid3, 'gomoku', 4, 'black'), '按格位能取回正文');

/* ---- 十、迁移写失败：旧键与旧数组都保留，不落标记，下次重试 ---- */
const uid4 = 'a4';
store['yj_save_v1_' + uid4 + '|gomoku|1|black'] = { e: { bd: '0' }, lv: 1, mv: 3, ts: 1 };
const realSet = wx.setStorageSync;
wx.setStorageSync = function (k, v) {
  if (k.indexOf('yj_auto_v3_' + uid4 + '|') === 0) throw new Error('io');
  realSet(k, v);
};
Saves.listAuto(uid4);
wx.setStorageSync = realSet;
ok(!!store['yj_save_v1_' + uid4 + '|gomoku|1|black'], '自动档迁移失败保留旧键');
ok(!store['yj_save_mig_v3|' + uid4], '自动档迁移失败不落标记');

const uid5 = 'a5';
store['yj_man_v2_' + uid5] = [{
  id: 'm1', game: 'gomoku', side: 'black', lv: 1, mv: 2, ts: 1,
  snap: { e: { bd: '0' }, mv: 2 }
}];
const realSet2 = wx.setStorageSync;
wx.setStorageSync = function (k, v) {
  if (k === 'yj_man_idx_' + uid5) throw new Error('io');
  realSet2(k, v);
};
Saves.listManual(uid5);
wx.setStorageSync = realSet2;
ok(Array.isArray(store['yj_man_v2_' + uid5]), '手动档迁移失败保留旧数组');
ok(!store['yj_man_mig_v3|' + uid5], '手动档迁移失败不落标记');
const lm = Saves.listManual(uid5);
ok(lm.length === 1 && !store['yj_man_v2_' + uid5], '写入恢复后重试迁移成功', lm.length);

console.log('结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
