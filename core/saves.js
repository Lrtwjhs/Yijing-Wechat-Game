/* 弈境 · 存档（自动五十格 + 手动百局）
   自动：每棋种 × 每档境界 × 每个执子各一格，共五十格，互不挤占；
         对局落子即写，终局清掉。同格新局覆盖同格旧局。
   手动：用户按「当前存档」扎下的一册，最多一百局，终局也不消失，直到手动删除。
   迁移：更早的 v1 键是「棋种|难度|执子」五十格，直接对位搬进 v3；
         v2 键是「棋种|执子」十格（丢掉难度），按存档自带的 lv 归位，缺省入微境。 */

const MOD = require('./games.js');
const Budget = require('./budget.js');

const AUTO_PREFIX = 'yj_auto_v3_';
const V2_PREFIX = 'yj_auto_v2_';
const MANUAL_KEY = 'yj_man_v2_';
const MIGRATED_KEY = 'yj_save_mig_v3';
const LEGACY_PREFIX = 'yj_save_v1_';
const MAX_MANUAL = 100;
const LV_MAX = 5;

function keyOf(uid) { return uid || 'guest'; }

function autoKey(uid, game, lv, side) {
  return AUTO_PREFIX + keyOf(uid) + '|' + game + '|' + (lv | 0) + '|' + side;
}

function read(key) {
  try {
    const v = wx.getStorageSync(key);
    return v && typeof v === 'object' ? v : null;
  } catch (e) { return null; }
}

function write(key, v) {
  try { wx.setStorageSync(key, v); return true; } catch (e) { return false; }
}

function drop(key) {
  try { wx.removeStorageSync(key); } catch (e) {}
}

/* 旧键迁移：只在首次读取该账号时跑一次 */
function migrate(uid) {
  if (!uid) return;
  const flag = MIGRATED_KEY + '|' + uid;
  if (read(flag)) return;
  for (let i = 0; i < MOD.META.length; i++) {
    const gid = MOD.META[i].id;
    const sides = MOD.sides(gid);
    for (let s = 0; s < sides.length; s++) {
      const sid = sides[s].id;
      /* v1：棋种|难度|执子，与 v3 同构，直接对位 */
      for (let lv = 1; lv <= LV_MAX; lv++) {
        const old = LEGACY_PREFIX + uid + '|' + gid + '|' + lv + '|' + sid;
        const st = read(old);
        if (st && st.e && (st.mv | 0)) {
          const dst = autoKey(uid, gid, lv, sid);
          if (!read(dst)) write(dst, st);
        }
        drop(old);
      }
      /* v2：棋种|执子，档位只存在记录里，按它归位；同格已有则丢弃 */
      const v2 = V2_PREFIX + uid + '|' + gid + '|' + sid;
      const st2 = read(v2);
      if (st2 && st2.e) {
        const lv = Math.max(1, Math.min(LV_MAX, st2.lv || 3));
        const dst = autoKey(uid, gid, lv, sid);
        if (!read(dst)) write(dst, st2);
      }
      drop(v2);
    }
  }
  write(flag, 1);
}

function listAuto(uid) {
  if (!uid) return [];
  migrate(uid);
  const out = [];
  for (let i = 0; i < MOD.META.length; i++) {
    const gid = MOD.META[i].id;
    const sides = MOD.sides(gid);
    for (let lv = 1; lv <= LV_MAX; lv++) {
      for (let s = 0; s < sides.length; s++) {
        const st = read(autoKey(uid, gid, lv, sides[s].id));
        if (!st || !st.e || !(st.mv | 0)) continue;
        out.push({
          game: gid, side: sides[s].id, sideName: sides[s].name,
          lv: st.lv || lv, mv: st.mv | 0, ts: st.ts || st.t || 0, snap: st
        });
      }
    }
  }
  out.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  return out;
}

function clearAuto(uid, game, lv, side) {
  drop(autoKey(uid, game, lv, side));
}

function listManual(uid) {
  if (!uid) return [];
  const arr = read(MANUAL_KEY + uid);
  if (!arr || !arr.length) return [];
  return arr.slice();
}

function addManual(uid, snap, meta) {
  if (!uid) return { ok: false, msg: '访客不留存档' };
  const arr = listManual(uid);
  if (arr.length >= MAX_MANUAL) return { ok: false, msg: '手动存档已满 ' + MAX_MANUAL + ' 局' };
  const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const rec = {
    id: id, game: meta.game, side: meta.side, lv: meta.lv,
    mv: snap.mv | 0, ts: Date.now(), snap: snap
  };
  /* 每人 3.1MB：这一册写下去是否还装得下 */
  if (!Budget.fits(uid, JSON.stringify(rec).length + 16)) {
    return { ok: false, code: 'full', msg: '存储空间不足，删几册再存' };
  }
  arr.unshift(rec);
  if (!write(MANUAL_KEY + uid, arr.slice(0, MAX_MANUAL))) {
    return { ok: false, code: 'io', msg: '存储写入失败 · 异常暂时不可写 · 请稍后重试' };
  }
  return { ok: true, id: id, n: arr.length };
}

function removeManual(uid, id) {
  if (!uid) return;
  const arr = listManual(uid).filter(function (it) { return it.id !== id; });
  write(MANUAL_KEY + uid, arr);
}

function countManual(uid) { return listManual(uid).length; }

/* 删账号时清掉它名下所有存档：自动档每格一 key、手动档、迁移标记与索引 */
function dropAll(uid) {
  if (!uid) return;
  const ks = keyNames();
  const bases = [
    AUTO_PREFIX + keyOf(uid) + '|',
    V2_PREFIX + keyOf(uid) + '|',
    LEGACY_PREFIX + keyOf(uid) + '|'
  ];
  for (let i = 0; i < ks.length; i++) {
    for (let j = 0; j < bases.length; j++) {
      if (ks[i].indexOf(bases[j]) === 0) { drop(ks[i]); break; }
    }
  }
  drop(MANUAL_KEY + uid);
  drop('yj_auto_idx_' + uid);
  drop('yj_man_idx_' + uid);
  drop(MIGRATED_KEY + '|' + uid);
}

function keyNames() {
  try {
    const i = wx.getStorageInfoSync();
    return (i && i.keys) || [];
  } catch (e) {
    return [];
  }
}

module.exports = {
  MAX_MANUAL: MAX_MANUAL,
  autoKey: autoKey,
  listAuto: listAuto,
  clearAuto: clearAuto,
  listManual: listManual,
  addManual: addManual,
  removeManual: removeManual,
  countManual: countManual,
  dropAll: dropAll,
  migrate: migrate
};
