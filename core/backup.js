/* 弈境 · 本机备份与恢复
   微信本地缓存随小游戏删除一起清空，这里用「备份码」把数据带出沙盒：
     YJB1.<base64(JSON)>.<crc32>
   三档范围：
     lite     账号 + 战绩 + 设置
     standard 账号 + 战绩 + 设置 + 四类各最近 10 局（自动 / 手动 / 最近 / 存谱）
     full     账号 + 战绩 + 设置 + 全部存档与棋谱
   另外支持「单账号码」（scope='account'）：只含一位账号，恢复时只覆盖这一位，
   不动本机其他账号。 */

const Store = require('./store.js');
const Saves = require('./saves.js');
const Replay = require('./replay.js');
const T = require('../theme.js');
const Persona = require('../engine/persona.js');
const Sound = require('./sound.js');
const P = require('./page.js');

const PREFIX = 'YJB1.';
const TIERS = ['lite', 'standard', 'full'];
const TIER_NAME = { lite: '精简', standard: '标准', full: '完整' };
const KEEP = 10;                 /* 标准档每类取最近 10 局 */
const MAX_CODE = 6 * 1024 * 1024;

const KEY_USERS = 'yj_users_v1';
const KEY_STATS = 'yj_stats_v2';
const KEY_HIST = 'yj_hist_v1';
const KEY_THEME = 'yj_theme_v1';
const KEY_MUTE = 'yj_mute';
const KEY_PERSONA = 'yj_persona';

/* 恢复「全量码」时要清掉的本机数据；只清本游戏自己的键 */
const FIXED = [KEY_USERS, KEY_STATS, KEY_HIST, KEY_THEME, KEY_MUTE, KEY_PERSONA];
const PREFIXES = [
  'yj_auto_v3_', 'yj_auto_v2_', 'yj_save_v1_', 'yj_man_v2_',
  'yj_rep_idx_', 'yj_rep_', 'yj_auto_idx_', 'yj_man_idx_', 'yj_man_',
  'yj_save_mig_v3|', 'yj_auto_idx_mig|', 'yj_man_mig_v3|', 'yj_replay_v1'
];

function get(k) {
  try {
    const v = wx.getStorageSync(k);
    return (v === undefined || v === null) ? '' : v;
  } catch (e) { return ''; }
}
function set(k, v) {
  try { wx.setStorageSync(k, v); return true; } catch (e) { return false; }
}
function del(k) {
  try { wx.removeStorageSync(k); } catch (e) {}
}
function isArr(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
function isObj(v) { return !!v && typeof v === 'object' && !isArr(v); }
/* 存储里既有对象也有 JSON 字符串（Store 写的是字符串），读时统一成对象 */
function readObj(k, fallback) {
  const v = get(k);
  if (isObj(v)) return v;
  if (typeof v === 'string' && v) {
    try {
      const o = JSON.parse(v);
      return isObj(o) ? o : fallback;
    } catch (e) {}
  }
  return fallback;
}
function sizeOf(v) {
  try { return JSON.stringify(v).length; } catch (e) { return 0; }
}
function keys() {
  try {
    const i = wx.getStorageInfoSync();
    return (i && i.keys) || [];
  } catch (e) { return []; }
}

/* ---------- 打包 ---------- */
function collect(tier, opt) {
  opt = opt || {};
  const scope = opt.scope === 'account' ? 'account' : 'all';
  const all = Store.list();
  const picked = scope === 'account'
    ? all.filter(function (u) { return u.id === opt.uid; })
    : all;
  const uids = picked.map(function (u) { return u.id; });

  const statsAll = readObj(KEY_STATS, {});
  const histAll = readObj(KEY_HIST, {});
  const stats = {};
  const hist = {};
  for (let i = 0; i < uids.length; i++) {
    const uid = uids[i];
    if (isObj(statsAll) && isObj(statsAll[uid])) stats[uid] = statsAll[uid];
    if (isObj(histAll) && isArr(histAll[uid])) hist[uid] = histAll[uid].slice();
  }

  const accounts = {};
  for (let i = 0; i < uids.length; i++) {
    const uid = uids[i];
    accounts[uid] = {
      auto: collectAuto(uid, tier),
      man: collectManual(uid, tier),
      rep: collectReplay(uid, tier)
    };
  }

  const payload = {
    v: 1,
    app: P.APP_VER,
    ts: Date.now(),
    tier: tier,
    scope: scope,
    users: {
      active: scope === 'account' ? (uids[0] || '') : Store.active(),
      list: picked.map(function (u) { return { id: u.id, name: u.name, at: u.at || 0 }; })
    },
    stats: stats,
    hist: hist,
    settings: scope === 'account' ? null : {
      theme: String(get(KEY_THEME) || ''),
      mute: String(get(KEY_MUTE) || ''),
      persona: String(get(KEY_PERSONA) || '')
    },
    accounts: accounts
  };
  return { payload: payload, counts: countsOf(payload), bytes: sizeOf(payload) };
}

function collectAuto(uid, tier) {
  if (tier === 'lite') return [];
  let list = Saves.listAuto(uid);
  if (tier === 'standard') list = list.slice(0, KEEP);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    const st = get(Saves.autoKey(uid, m.game, m.lv, m.side));
    if (!isObj(st)) continue;
    out.push({ game: m.game, lv: m.lv | 0, side: m.side, st: st });
  }
  return out;
}

function collectManual(uid, tier) {
  if (tier === 'lite') return [];
  let list = Saves.listManual(uid).slice();
  list.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  if (tier === 'standard') list = list.slice(0, KEEP);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    out.push({ id: list[i].id, rec: list[i] });
  }
  return out;
}

function collectReplay(uid, tier) {
  if (tier === 'lite') return { idx: [], body: [] };
  const all = Replay.list(uid);
  let take;
  if (tier === 'standard') {
    const recent = all.filter(function (r) { return !!r.inRecent; });
    const pinned = all.filter(function (r) { return !!r.pinned; })
      .sort(function (a, b) { return ((b.pinTs || b.ts) || 0) - ((a.pinTs || a.ts) || 0); })
      .slice(0, KEEP);
    take = recent.concat(pinned);
  } else {
    take = all;
  }
  const ids = {};
  const idx = [];
  for (let i = 0; i < take.length; i++) {
    if (!take[i] || !take[i].id || ids[take[i].id]) continue;
    ids[take[i].id] = 1;
    idx.push(take[i]);
  }
  const body = [];
  for (let i = 0; i < idx.length; i++) {
    const raw = get(Replay.REC_PREFIX + uid + '_' + idx[i].id);
    if (isObj(raw)) body.push({ id: idx[i].id, raw: raw });
  }
  return { idx: idx, body: body };
}

function countsOf(payload) {
  const c = { accounts: 0, games: 0, auto: 0, manual: 0, recent: 0, pinned: 0 };
  if (!payload) return c;
  c.accounts = (payload.users && payload.users.list) ? payload.users.list.length : 0;
  const h = payload.hist || {};
  for (const uid in h) if (isArr(h[uid])) c.games += h[uid].length;
  const a = payload.accounts || {};
  for (const uid in a) {
    const x = a[uid] || {};
    c.auto += isArr(x.auto) ? x.auto.length : 0;
    c.manual += isArr(x.man) ? x.man.length : 0;
    const rep = x.rep || {};
    const idx = isArr(rep.idx) ? rep.idx : [];
    for (let i = 0; i < idx.length; i++) {
      if (idx[i] && idx[i].pinned) c.pinned++;
      else c.recent++;
    }
  }
  return c;
}

function plan(tier) {
  const t = TIERS.indexOf(tier) >= 0 ? tier : 'standard';
  const r = collect(t, { scope: 'all' });
  r.tier = t;
  return r;
}

function planAccount(uid) {
  const r = collect('full', { scope: 'account', uid: uid });
  r.tier = 'full';
  r.uid = uid;
  return r;
}

/* ---------- UTF-8 / base64 / crc32 ---------- */
function utf8(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
      const d = str.charCodeAt(i + 1);
      if (d >= 0xDC00 && d <= 0xDFFF) {
        c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function fromUtf8(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length;) {
    const c = bytes[i++];
    let cp;
    if (c < 0x80) cp = c;
    else if (c < 0xE0) cp = ((c & 31) << 6) | (bytes[i++] & 63);
    else if (c < 0xF0) cp = ((c & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else cp = ((c & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    if (cp < 0x10000) s += String.fromCharCode(cp);
    else {
      cp -= 0x10000;
      s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023));
    }
  }
  return s;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function b64enc(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    s += B64[a >> 2];
    s += B64[((a & 3) << 4) | (b === undefined ? 0 : b >> 4)];
    s += b === undefined ? '=' : B64[((b & 15) << 2) | (c === undefined ? 0 : c >> 6)];
    s += c === undefined ? '=' : B64[c & 63];
  }
  return s;
}

function b64dec(str) {
  const clean = String(str).replace(/[^A-Za-z0-9+/=]/g, '');
  if (clean.length % 4) throw new Error('bad base64');
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64.indexOf(clean[i]);
    const b = B64.indexOf(clean[i + 1]);
    const c = clean[i + 2] === '=' ? -1 : B64.indexOf(clean[i + 2]);
    const d = clean[i + 3] === '=' ? -1 : B64.indexOf(clean[i + 3]);
    if (a < 0 || b < 0) throw new Error('bad base64');
    out.push((a << 2) | (b >> 4));
    if (c >= 0) out.push(((b & 15) << 4) | (c >> 2));
    if (d >= 0) out.push(((c & 3) << 6) | d);
  }
  return out;
}

function crc32(str) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < str.length; i++) {
    c ^= str.charCodeAt(i);
    for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function pack(payload) {
  const b64 = b64enc(utf8(JSON.stringify(payload)));
  const crc = crc32(b64).toString(16);
  return PREFIX + b64 + '.' + ('00000000' + crc).slice(-8);
}

function unpack(code) {
  const s = String(code == null ? '' : code).replace(/^\s+|\s+$/g, '');
  if (s.length > MAX_CODE) return { ok: false, msg: '备份码过长' };
  if (s.indexOf(PREFIX) !== 0) return { ok: false, msg: '备份码无效或复制不完整' };
  const rest = s.slice(PREFIX.length);
  const dot = rest.lastIndexOf('.');
  if (dot <= 0) return { ok: false, msg: '备份码无效或复制不完整' };
  const b64 = rest.slice(0, dot).replace(/\s+/g, '');
  const crc = rest.slice(dot + 1).replace(/\s+/g, '');
  if (('00000000' + crc32(b64).toString(16)).slice(-8) !== crc) {
    return { ok: false, msg: '备份码校验失败，请重新复制完整一条' };
  }
  let payload;
  try { payload = JSON.parse(fromUtf8(b64dec(b64))); } catch (e) {
    return { ok: false, msg: '备份码无法解析' };
  }
  if (!isObj(payload) || payload.v !== 1 || !isObj(payload.users) || !isArr(payload.users.list)) {
    return { ok: false, msg: '备份码版本不支持' };
  }
  if (payload.scope !== 'account' && TIERS.indexOf(payload.tier) < 0) {
    return { ok: false, msg: '备份码版本不支持' };
  }
  return { ok: true, payload: payload, counts: countsOf(payload) };
}

/* ---------- 恢复 ---------- */
function clearManaged() {
  const ks = keys();
  for (let i = 0; i < ks.length; i++) {
    const k = ks[i];
    let hit = FIXED.indexOf(k) >= 0;
    if (!hit) {
      for (let j = 0; j < PREFIXES.length; j++) {
        if (k.indexOf(PREFIXES[j]) === 0) { hit = true; break; }
      }
    }
    if (hit) del(k);
  }
  /* 拿不到 keys 列表时至少把固定键清掉 */
  if (!ks.length) for (let i = 0; i < FIXED.length; i++) del(FIXED[i]);
}

function dropAccount(uid) {
  const ks = keys();
  /* 先留一份旧棋谱索引，正文要按 id 逐个删 */
  const oldIdx = get('yj_rep_idx_' + uid);
  const bases = [
    'yj_auto_v3_' + uid + '|', 'yj_auto_v2_' + uid + '|',
    'yj_save_v1_' + uid + '|', 'yj_man_' + uid + '_'
  ];
  for (let i = 0; i < ks.length; i++) {
    for (let j = 0; j < bases.length; j++) {
      if (ks[i].indexOf(bases[j]) === 0) { del(ks[i]); break; }
    }
  }
  if (isArr(oldIdx)) {
    for (let i = 0; i < oldIdx.length; i++) {
      if (oldIdx[i] && oldIdx[i].id) del(Replay.REC_PREFIX + uid + '_' + oldIdx[i].id);
    }
  }
  /* 索引坏了 / 没拿到时，按 key 前缀兜底清正文 */
  for (let i = 0; i < ks.length; i++) {
    if (ks[i].indexOf('yj_rep_' + uid + '_') === 0) del(ks[i]);
  }
  del('yj_auto_idx_' + uid);
  del('yj_man_idx_' + uid);
  del('yj_man_v2_' + uid);
  del('yj_rep_idx_' + uid);
  del('yj_auto_idx_mig|' + uid);
  del('yj_man_mig_v3|' + uid);
  del('yj_save_mig_v3|' + uid);
}

function apply(payload) {
  if (!isObj(payload) || payload.v !== 1 || !isObj(payload.users)) {
    return { ok: false, msg: '备份码版本不支持' };
  }
  const failed = [];
  const uidList = (payload.users.list || []).map(function (u) { return u.id; }).filter(Boolean);

  if (payload.scope === 'account') {
    const uid = uidList[0];
    if (!uid) return { ok: false, msg: '备份码里没有账号' };
    const cur = readObj(KEY_USERS, null);
    const box = isObj(cur) ? cur : { active: '', list: [] };
    if (!isArr(box.list)) box.list = [];
    let hit = false;
    for (let i = 0; i < box.list.length; i++) {
      if (box.list[i] && box.list[i].id === uid) {
        box.list[i].name = payload.users.list[0].name;
        hit = true;
        break;
      }
    }
    if (!hit) {
      if (box.list.length >= Store.MAX) return { ok: false, msg: '本机账号已满，先删一位再恢复' };
      box.list.push(payload.users.list[0]);
    }
    if (!box.active) box.active = uid;
    if (!set(KEY_USERS, box)) failed.push(KEY_USERS);

    const stats = readObj(KEY_STATS, {});
    const sb = isObj(stats) ? stats : {};
    if (isObj(payload.stats) && payload.stats[uid]) sb[uid] = payload.stats[uid];
    if (!set(KEY_STATS, sb)) failed.push(KEY_STATS);

    const hist = readObj(KEY_HIST, {});
    const hb = isObj(hist) ? hist : {};
    if (isObj(payload.hist) && payload.hist[uid]) hb[uid] = payload.hist[uid];
    if (!set(KEY_HIST, hb)) failed.push(KEY_HIST);

    dropAccount(uid);
  } else {
    clearManaged();
    if (!set(KEY_USERS, payload.users)) failed.push(KEY_USERS);
    if (!set(KEY_STATS, isObj(payload.stats) ? payload.stats : {})) failed.push(KEY_STATS);
    if (!set(KEY_HIST, isObj(payload.hist) ? payload.hist : {})) failed.push(KEY_HIST);
    const st = payload.settings || {};
    if (st.theme) set(KEY_THEME, st.theme);
    if (st.mute !== undefined) set(KEY_MUTE, st.mute);
    if (st.persona !== undefined) set(KEY_PERSONA, st.persona);
  }

  const accs = isObj(payload.accounts) ? payload.accounts : {};
  for (const uid in accs) {
    if (payload.scope === 'account' && uid !== uidList[0]) continue;
    writeOne(uid, accs[uid], failed);
  }

  Store.resetCache();
  if (payload.scope !== 'account') {
    try { T.reload(); } catch (e) {}
    try { Persona.reload(); } catch (e) {}
    try { Sound.reload(); } catch (e) {}
  }
  return {
    ok: failed.length === 0,
    failed: failed,
    counts: countsOf(payload),
    msg: failed.length ? '部分数据未写入（空间不足）' : ''
  };
}

function writeOne(uid, box, failed) {
  box = box || {};

  /* 自动档：正文 + 索引 + 迁移标记 */
  const autos = isArr(box.auto) ? box.auto : [];
  const autoIdx = [];
  for (let i = 0; i < autos.length; i++) {
    const it = autos[i];
    if (!it || !it.st || !it.game || !it.side) continue;
    const k = Saves.autoKey(uid, it.game, it.lv | 0, it.side);
    if (!set(k, it.st)) { failed.push(k); continue; }
    autoIdx.push({
      game: it.game, side: it.side, lv: it.lv | 0,
      mv: (it.st.mv | 0), ts: it.st.ts || it.st.t || 0,
      hasSteps: !!(it.st.steps && it.st.steps.length),
      bytes: sizeOf(it.st)
    });
  }
  if (autoIdx.length) {
    set(Saves.autoIdxKey(uid), autoIdx);
    set('yj_auto_idx_mig|' + uid, 1);
  }

  /* 手动档：正文 + 索引 + 迁移标记 */
  const mans = isArr(box.man) ? box.man : [];
  const manIdx = [];
  for (let i = 0; i < mans.length; i++) {
    const it = mans[i];
    if (!it || !it.rec || !it.id) continue;
    const k = Saves.manKey(uid, it.id);
    if (!set(k, it.rec)) { failed.push(k); continue; }
    manIdx.push({
      id: it.id, game: it.rec.game, side: it.rec.side, lv: it.rec.lv,
      mv: it.rec.mv | 0, ts: it.rec.ts || 0,
      bytes: sizeOf(it.rec), hasSteps: !!(it.rec.snap && it.rec.snap.steps && it.rec.snap.steps.length)
    });
  }
  if (manIdx.length) {
    set(Saves.manIdxKey(uid), manIdx);
    set('yj_man_mig_v3|' + uid, 1);
  }

  /* 棋谱：正文 + 索引 */
  const rep = box.rep || {};
  const idx = isArr(rep.idx) ? rep.idx : [];
  const keep = [];
  for (let i = 0; i < idx.length; i++) {
    const it = idx[i];
    if (!it || !it.id) continue;
    const body = findBody(rep.body, it.id);
    if (!body) continue;
    const k = Replay.REC_PREFIX + uid + '_' + it.id;
    if (!set(k, body)) { failed.push(k); continue; }
    keep.push(it);
  }
  if (keep.length) set(Replay.IDX_PREFIX + uid, keep);
}

function findBody(list, id) {
  if (!isArr(list)) return null;
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].id === id) return list[i].raw;
  }
  return null;
}

/* 本机现状：恢复确认页用来对照 */
function localCounts() {
  const c = { accounts: 0, games: 0, auto: 0, manual: 0, recent: 0, pinned: 0 };
  const users = Store.list();
  c.accounts = users.length;
  const h = readObj(KEY_HIST, {});
  if (isObj(h)) {
    for (const uid in h) if (isArr(h[uid])) c.games += h[uid].length;
  }
  for (let i = 0; i < users.length; i++) {
    const uid = users[i].id;
    c.auto += Saves.listAuto(uid).length;
    c.manual += Saves.listManual(uid).length;
    const list = Replay.list(uid);
    for (let j = 0; j < list.length; j++) {
      if (list[j] && list[j].pinned) c.pinned++;
      else c.recent++;
    }
  }
  return c;
}

module.exports = {
  TIERS: TIERS,
  TIER_NAME: TIER_NAME,
  plan: plan,
  planAccount: planAccount,
  pack: pack,
  unpack: unpack,
  apply: apply,
  countsOf: countsOf,
  localCounts: localCounts
};
