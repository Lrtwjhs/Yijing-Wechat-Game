/* 弈境 · 存档（自动五十格 + 手动百局）
   自动：每棋种 × 每档境界 × 每个执子各一格，共五十格，互不挤占；
         对局落子即写，终局清掉。同格新局覆盖同格旧局。
   手动：用户按「当前存档」扎下的一册，最多一百局，终局也不消失，直到手动删除。
   迁移：更早的 v1 键是「棋种|难度|执子」五十格，直接对位搬进 v3；
         v2 键是「棋种|执子」十格（丢掉难度），按存档自带的 lv 归位，缺省入微境。 */

const MOD = require('./games.js');
const Budget = require('./budget.js');

const AUTO_PREFIX = 'yj_auto_v3_';
const AUTO_INDEX = 'yj_auto_idx_';       /* 自动档索引：一格一条摘要，列表只读它 */
const AUTO_INDEX_MIG = 'yj_auto_idx_mig'; /* 旧档补索引标记：只扫一遍五十格 */
const V2_PREFIX = 'yj_auto_v2_';
const MANUAL_KEY = 'yj_man_v2_';      /* 旧结构：一人一 key 存全部，仅作迁移来源 */
const MAN_INDEX = 'yj_man_idx_';      /* 手动档索引：id/game/side/lv/mv/ts/bytes/hasSteps */
const MAN_ITEM = 'yj_man_';           /* 每册一 key：yj_man_<uid>_<id> */
const MAN_MIGRATED = 'yj_man_mig_v3'; /* 手动档拆分迁移标记 */
const MIGRATED_KEY = 'yj_save_mig_v3';
const LEGACY_PREFIX = 'yj_save_v1_';
const MAX_MANUAL = 100;
const LV_MAX = 5;

function keyOf(uid) { return uid || 'guest'; }

function autoKey(uid, game, lv, side) {
  return AUTO_PREFIX + keyOf(uid) + '|' + game + '|' + (lv | 0) + '|' + side;
}

function autoIdxKey(uid) { return AUTO_INDEX + keyOf(uid); }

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

/* 标记位：read() 只认对象，数字/布尔标记要单独读 */
function flagOn(key) {
  try {
    const v = wx.getStorageSync(key);
    return v === 1 || v === true || v === '1';
  } catch (e) { return false; }
}

/* 旧键迁移：只在首次读取该账号时跑一次。
   写新格失败就保留旧键、不落标记，下次再试 —— 迁移绝不能把旧档丢掉。 */
function migrate(uid) {
  if (!uid) return;
  const flag = MIGRATED_KEY + '|' + uid;
  if (flagOn(flag)) return;
  let bad = false;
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
          const ok = !!read(dst) || write(dst, st);
          if (!ok) { bad = true; continue; }
        }
        drop(old);
      }
      /* v2：棋种|执子，档位只存在记录里，按它归位；同格已有则丢弃 */
      const v2 = V2_PREFIX + uid + '|' + gid + '|' + sid;
      const st2 = read(v2);
      if (st2 && st2.e) {
        const lv = Math.max(1, Math.min(LV_MAX, st2.lv || 3));
        const dst = autoKey(uid, gid, lv, sid);
        const ok = !!read(dst) || write(dst, st2);
        if (!ok) { bad = true; continue; }
      }
      drop(v2);
    }
  }
  if (!bad) write(flag, 1);
}

/* 索引摘要：一格一条，列表与续弈入口都只认它。
   lv 必须记「格位」的档位，不能记快照自带的 lv —— 续弈是按格位回查 key 的。 */
function autoMeta(game, lv, side, st, bytes) {
  return {
    game: game, side: side, lv: lv | 0,
    mv: st.mv | 0, ts: st.ts || st.t || 0,
    hasSteps: !!(st.steps && st.steps.length),
    bytes: bytes | 0
  };
}

/* 该账号已占字节（索引口径）：落子每手都要查配额，只读三张索引，不碰正文。
   手动、棋谱的索引本来就带 bytes；自动索引在 autoMeta 里一并记上。
   索引自身的体积也算进去，否则每手都少算三五十 KB。 */
function usedBytes(uid) {
  if (!uid) return 0;
  const ks = [manIdxKey(uid), autoIdxKey(uid), 'yj_rep_idx_' + uid];
  let n = 0;
  for (let i = 0; i < ks.length; i++) {
    const a = read(ks[i]);
    if (!Array.isArray(a)) continue;
    for (let j = 0; j < a.length; j++) n += (a[j] && a[j].bytes) || 0;
    try { n += JSON.stringify(a).length; } catch (e) {}
  }
  return n;
}

function sideNameOf(game, side) {
  const sides = MOD.sides(game) || [];
  for (let i = 0; i < sides.length; i++) {
    if (sides[i].id === side) return sides[i].name;
  }
  return side;
}

/* 扫一遍五十格重建索引：首次升级 / 索引丢失时补一次 */
function buildAutoIdx(uid) {
  const idx = [];
  for (let i = 0; i < MOD.META.length; i++) {
    const gid = MOD.META[i].id;
    const sides = MOD.sides(gid);
    for (let lv = 1; lv <= LV_MAX; lv++) {
      for (let s = 0; s < sides.length; s++) {
        const st = read(autoKey(uid, gid, lv, sides[s].id));
        if (!st || !st.e || !(st.mv | 0)) continue;
        let bytes = 0;
        try { bytes = JSON.stringify(st).length; } catch (e) { bytes = 0; }
        idx.push(autoMeta(gid, lv, sides[s].id, st, bytes));
      }
    }
  }
  return idx;
}

function ensureAutoIdx(uid) {
  if (!uid) return [];
  migrate(uid);
  const flag = AUTO_INDEX_MIG + '|' + uid;
  let idx = read(autoIdxKey(uid));
  if (!flagOn(flag) || !Array.isArray(idx)) {
    idx = buildAutoIdx(uid);
    write(autoIdxKey(uid), idx);
    write(flag, 1);
  }
  return idx;
}

/* 写一格：正文与索引一起写。配额不足 / 写盘异常分别以 err.code='full' | 'io' 报出；
   本格旧局会被覆盖，先从增量里扣掉它，免得每落一手都按「旧+新」重复计满。 */
function writeAuto(uid, game, lv, side, st, err) {
  const key = autoKey(uid, game, lv, side);
  let newBytes = 0;
  try { newBytes = JSON.stringify(st).length; } catch (e) { newBytes = 0; }
  if (!uid) {
    if (!write(key, st)) { if (err) err.code = 'io'; return false; }
    return true;                         /* 访客不建索引 */
  }
  /* 先补齐索引（首次升级会扫一遍），配额才按最新索引口径算 */
  const idx = ensureAutoIdx(uid);
  const old = read(key);
  let oldBytes = 0;
  try { oldBytes = old ? JSON.stringify(old).length : 0; } catch (e) { oldBytes = 0; }
  /* 索引口径 + 32KB 余量（流水段、key 名与迁移零头）；本格旧局会被覆盖，先扣掉 */
  const add = Math.max(0, newBytes - oldBytes) + 128 + 32 * 1024;
  if (usedBytes(uid) + add > Budget.PER_USER) {
    if (err) err.code = 'full';
    return false;
  }
  if (!write(key, st)) {
    if (err) err.code = 'io';
    return false;
  }
  const meta = autoMeta(game, lv, side, st, newBytes);
  const out = [];
  let hit = false;
  for (let i = 0; i < idx.length; i++) {
    const it = idx[i];
    if (it && it.game === game && (it.lv | 0) === (lv | 0) && it.side === side) {
      out.push(meta);
      hit = true;
    } else {
      out.push(it);
    }
  }
  if (!hit) out.unshift(meta);
  if (!write(autoIdxKey(uid), out)) {
    /* 索引没写成：撤掉「已补索引」标记，下次按实体重建，别把这局正文删掉 */
    drop(AUTO_INDEX_MIG + '|' + uid);
    if (err) err.code = 'io';
    return false;
  }
  return true;
}

/* 取一格正文：列表不夹带快照，续弈时按坐标再读一次 */
function readAuto(uid, game, lv, side) {
  return read(autoKey(uid, game, lv, side));
}

function listAuto(uid) {
  if (!uid) return [];
  const idx = ensureAutoIdx(uid);
  const out = [];
  for (let i = 0; i < idx.length; i++) {
    const it = idx[i];
    if (!it || !it.game || !it.side) continue;
    out.push({
      game: it.game, side: it.side, sideName: sideNameOf(it.game, it.side),
      lv: it.lv | 0, mv: it.mv | 0, ts: it.ts || 0,
      hasSteps: !!it.hasSteps
    });
  }
  out.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  return out;
}

function clearAuto(uid, game, lv, side) {
  drop(autoKey(uid, game, lv, side));
  if (!uid) return;
  const idx = ensureAutoIdx(uid);
  const out = idx.filter(function (it) {
    return !(it && it.game === game && (it.lv | 0) === (lv | 0) && it.side === side);
  });
  if (out.length !== idx.length) write(autoIdxKey(uid), out);
}

/* ---------- 手动档：索引 + 每册一 key ---------- */

function manIdxKey(uid) { return MAN_INDEX + keyOf(uid); }
function manItemKey(uid, id) { return MAN_ITEM + keyOf(uid) + '_' + id; }

/* 旧结构（yj_man_v2_<uid> 一个大数组）拆成一册一 key，只在首次读到时跑一次。
   任一册写失败就保留旧数组、不落标记，下次重试（已写成的册按 key 跳过）。 */
function migrateManual(uid) {
  if (!uid) return;
  const flag = MAN_MIGRATED + '|' + uid;
  if (flagOn(flag)) return;
  const arr = read(MANUAL_KEY + uid);
  if (Array.isArray(arr) && arr.length) {
    const idx = [];
    let bad = false;
    for (let i = 0; i < arr.length && idx.length < MAX_MANUAL; i++) {
      const rec = arr[i];
      if (!rec || !rec.id || !rec.snap) continue;
      const ik = manItemKey(uid, rec.id);
      if (!read(ik) && !write(ik, rec)) { bad = true; continue; }
      idx.push({
        id: rec.id, game: rec.game, side: rec.side, lv: rec.lv,
        mv: rec.mv | 0, ts: rec.ts || 0,
        bytes: JSON.stringify(rec).length,
        hasSteps: !!(rec.steps && rec.steps.length)
      });
    }
    if (bad) return;                     /* 旧数组留着，下回再来 */
    if (!write(manIdxKey(uid), idx)) return;   /* 索引没写成：同样留旧数组 */
    drop(MANUAL_KEY + uid);
  }
  write(flag, 1);
}

/* 索引：列表、计数、删除都只读它，不再碰每册正文 */
function manIndex(uid) {
  if (!uid) return [];
  migrateManual(uid);
  const a = read(manIdxKey(uid));
  return Array.isArray(a) ? a : [];
}

function listManual(uid) {
  const idx = manIndex(uid);
  const out = [];
  for (let i = 0; i < idx.length; i++) {
    const rec = read(manItemKey(uid, idx[i].id));
    if (rec) out.push(rec);
  }
  return out;
}

function addManual(uid, snap, meta) {
  if (!uid) return { ok: false, msg: '访客不留存档' };
  const idx = manIndex(uid);
  if (idx.length >= MAX_MANUAL) return { ok: false, msg: '手动存档已满 ' + MAX_MANUAL + ' 局' };
  const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const rec = {
    id: id, game: meta.game, side: meta.side, lv: meta.lv,
    mv: snap.mv | 0, ts: Date.now(), snap: snap
  };
  const bytes = JSON.stringify(rec).length;
  /* 每人 3.1MB：这一册写下去是否还装得下 */
  if (!Budget.fits(uid, bytes + 32)) {
    return { ok: false, code: 'full', msg: '存储空间不足，删几册再存' };
  }
  if (!write(manItemKey(uid, id), rec)) {
    return { ok: false, code: 'io', msg: '存储写入失败 · 异常暂时不可写 · 请稍后重试' };
  }
  idx.unshift({
    id: id, game: rec.game, side: rec.side, lv: rec.lv, mv: rec.mv,
    ts: rec.ts, bytes: bytes, hasSteps: !!(snap.steps && snap.steps.length)
  });
  if (!write(manIdxKey(uid), idx)) {
    drop(manItemKey(uid, id));   /* 索引没写成，正文也撤回，不留孤儿 */
    return { ok: false, code: 'io', msg: '存储写入失败 · 异常暂时不可写 · 请稍后重试' };
  }
  return { ok: true, id: id, n: idx.length };
}

function removeManual(uid, id) {
  if (!uid || !id) return;
  drop(manItemKey(uid, id));
  write(manIdxKey(uid), manIndex(uid).filter(function (it) { return it.id !== id; }));
}

function countManual(uid) { return manIndex(uid).length; }

/* 删账号时清掉它名下所有存档：自动档每格一 key、手动档、迁移标记与索引 */
function dropAll(uid) {
  if (!uid) return;
  const ks = keyNames();
  const bases = [
    AUTO_PREFIX + keyOf(uid) + '|',
    V2_PREFIX + keyOf(uid) + '|',
    LEGACY_PREFIX + keyOf(uid) + '|',
    MAN_ITEM + keyOf(uid) + '_'
  ];
  for (let i = 0; i < ks.length; i++) {
    for (let j = 0; j < bases.length; j++) {
      if (ks[i].indexOf(bases[j]) === 0) { drop(ks[i]); break; }
    }
  }
  drop(MANUAL_KEY + uid);
  drop(MAN_INDEX + keyOf(uid));
  drop(MAN_MIGRATED + '|' + uid);
  drop(autoIdxKey(uid));
  drop(AUTO_INDEX_MIG + '|' + uid);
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
  manKey: manItemKey,
  autoIdxKey: autoIdxKey,
  manIdxKey: manIdxKey,
  writeAuto: writeAuto,
  readAuto: readAuto,
  listAuto: listAuto,
  clearAuto: clearAuto,
  listManual: listManual,
  addManual: addManual,
  removeManual: removeManual,
  countManual: countManual,
  dropAll: dropAll,
  migrate: migrate
};
