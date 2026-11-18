/* 弈境 · 存档（自动十格 + 手动百局）
   自动：每棋种 × 每个执子各一格，共十格，互不挤占；对局落子即写，终局清掉。
   手动：用户按「当前存档」扎下的一册，最多一百局，终局也不消失，直到手动删除。
   旧版按「棋种 × 五档 × 执子」分散的五十个键，首次读取时迁入自动十格
   （同棋种同执子取最新的一局），随后清掉旧键，不再重复迁移。 */

const MOD = require('./games.js');

const AUTO_PREFIX = 'yj_auto_v2_';
const MANUAL_KEY = 'yj_man_v2_';
const MIGRATED_KEY = 'yj_save_mig_v2';
const LEGACY_PREFIX = 'yj_save_v1_';
const MAX_MANUAL = 100;

function keyOf(uid) { return uid || 'guest'; }

function autoKey(uid, game, side) {
  return AUTO_PREFIX + keyOf(uid) + '|' + game + '|' + side;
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
  const best = {};
  for (let i = 0; i < MOD.META.length; i++) {
    const gid = MOD.META[i].id;
    const sides = MOD.sides(gid);
    for (let lv = 1; lv <= 5; lv++) {
      for (let s = 0; s < sides.length; s++) {
        const old = LEGACY_PREFIX + uid + '|' + gid + '|' + lv + '|' + sides[s].id;
        const st = read(old);
        if (!st || !st.e || !(st.mv | 0)) continue;
        const slot = gid + '|' + sides[s].id;
        const prev = best[slot];
        if (!prev || (st.ts || st.t || 0) > (prev.st.ts || prev.st.t || 0)) {
          best[slot] = { st: st, key: old };
        } else {
          drop(old);
        }
      }
    }
  }
  Object.keys(best).forEach(function (slot) {
    const parts = slot.split('|');
    const dst = autoKey(uid, parts[0], parts[1]);
    if (!read(dst)) write(dst, best[slot].st);
    drop(best[slot].key);
  });
  write(flag, 1);
}

function listAuto(uid) {
  if (!uid) return [];
  migrate(uid);
  const out = [];
  for (let i = 0; i < MOD.META.length; i++) {
    const gid = MOD.META[i].id;
    const sides = MOD.sides(gid);
    for (let s = 0; s < sides.length; s++) {
      const st = read(autoKey(uid, gid, sides[s].id));
      if (!st || !st.e || !(st.mv | 0)) continue;
      out.push({
        game: gid, side: sides[s].id, sideName: sides[s].name,
        lv: st.lv || 3, mv: st.mv | 0, ts: st.ts || st.t || 0, snap: st
      });
    }
  }
  out.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  return out;
}

function clearAuto(uid, game, side) {
  drop(autoKey(uid, game, side));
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
  arr.unshift({
    id: id, game: meta.game, side: meta.side, lv: meta.lv,
    mv: snap.mv | 0, ts: Date.now(), snap: snap
  });
  if (!write(MANUAL_KEY + uid, arr.slice(0, MAX_MANUAL))) return { ok: false, msg: '存储空间不足' };
  return { ok: true, id: id, n: arr.length };
}

function removeManual(uid, id) {
  if (!uid) return;
  const arr = listManual(uid).filter(function (it) { return it.id !== id; });
  write(MANUAL_KEY + uid, arr);
}

function countManual(uid) { return listManual(uid).length; }

module.exports = {
  MAX_MANUAL: MAX_MANUAL,
  autoKey: autoKey,
  listAuto: listAuto,
  clearAuto: clearAuto,
  listManual: listManual,
  addManual: addManual,
  removeManual: removeManual,
  countManual: countManual,
  migrate: migrate
};
