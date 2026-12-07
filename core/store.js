/* 弈境 · 本地账户与战绩（小游戏版）
   从 App 版 shell.js 的 Users / Stats 移植：校验规则、截断口径、统计键一律照旧，
   只把 localStorage 换成 wx 的同步存储。访客不记账。 */

const KEY_USERS = 'yj_users_v1';
const KEY_STATS = 'yj_stats_v2';
const MAX = 3;
const RESERVED = ['访客', '无迹访客', '游客', '电脑', 'ai', 'guest'];

/* 流水独立成模块；hist 不反过来依赖 store，故无循环 require */
const Hist = require('./hist.js');
const Replay = require('./replay.js');
const Saves = require('./saves.js');

function read(key, fallback) {
  try {
    const v = wx.getStorageSync(key);
    if (v === '' || v === undefined || v === null) return fallback;
    return typeof v === 'string' ? JSON.parse(v) : v;
  } catch (e) {
    return fallback;
  }
}

function write(key, val) {
  try { wx.setStorageSync(key, JSON.stringify(val)); } catch (e) {}
}

function genId() {
  const d = new Date();
  const ymd = '' + d.getFullYear() +
    ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return 'u' + ymd + '_' + rnd;
}

/* 去掉控制符 / 零宽 / 双向控制符，压缩空白 */
function normalize(name) {
  return String(name == null ? '' : name)
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^ +| +$/g, '');
}

/* 按 Unicode 码点计数：一个表情算一个字符 */
function cpLen(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xDC00 && d <= 0xDFFF) i++;
    }
    n++;
  }
  return n;
}

/* 显示用：超过 7 字截成「前 6 字 + …」，存储仍用全名 */
function short(name) {
  const pts = Array.from(String(name == null ? '' : name));
  if (pts.length <= 7) return pts.join('');
  return pts.slice(0, 6).join('') + '…';
}

/* 存档被写坏时逐条修复，无 id 的丢弃 */
function sanitize(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it || typeof it !== 'object') continue;
    let id = '';
    if (typeof it.id === 'string') id = it.id;
    else if (typeof it.id === 'number' && isFinite(it.id)) id = String(it.id);
    if (!id) continue;
    out.push({
      id: id,
      name: typeof it.name === 'string' ? it.name : '',
      at: (typeof it.at === 'number' && isFinite(it.at)) ? it.at : 0
    });
  }
  return out;
}

let usersCache = null;

function loadUsers() {
  if (usersCache) return usersCache;
  let d = read(KEY_USERS, null);
  if (!d || Object.prototype.toString.call(d.list) !== '[object Array]') {
    d = { active: '', list: [] };
    write(KEY_USERS, d);
  } else {
    d.list = sanitize(d.list);
    if (typeof d.active !== 'string') d.active = '';
    /* active 必须指向在册账号，否则置空 */
    if (d.active) {
      let alive = false;
      for (let k = 0; k < d.list.length; k++) {
        if (d.list[k].id === d.active) { alive = true; break; }
      }
      if (!alive) d.active = '';
    }
  }
  usersCache = d;
  return d;
}

function list() { return loadUsers().list.slice(); }
function active() { return loadUsers().active || ''; }

function find(id) {
  const l = loadUsers().list;
  for (let i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
  return null;
}

function setActive(id) {
  const d = loadUsers();
  d.active = (id && find(id)) ? id : '';
  write(KEY_USERS, d);
}

/* exceptId：改名时放行自己 */
function validate(name, exceptId) {
  const n = normalize(name);
  if (!n) return { ok: false, msg: '名号不可为空' };
  if (cpLen(n) > 7) return { ok: false, msg: '名字最长 7 字' };
  const low = n.toLowerCase();
  for (let i = 0; i < RESERVED.length; i++) {
    if (low === RESERVED[i].toLowerCase()) return { ok: false, msg: '「' + n + '」为保留名号' };
  }
  const l = loadUsers().list;
  for (let j = 0; j < l.length; j++) {
    if (l[j].id === exceptId) continue;
    if (l[j].name.toLowerCase() === low) return { ok: false, msg: '已有同名账号' };
  }
  return { ok: true, name: n };
}

function add(name) {
  const v = validate(name);
  if (!v.ok) return v;
  const d = loadUsers();
  if (d.list.length >= MAX) return { ok: false, msg: '最多 3 位账号，请先删除一位' };
  const u = { id: genId(), name: v.name, at: Date.now() };
  d.list.push(u);
  write(KEY_USERS, d);
  return { ok: true, user: u };
}

function remove(id) {
  const d = loadUsers();
  for (let i = 0; i < d.list.length; i++) {
    if (d.list[i].id === id) { d.list.splice(i, 1); break; }
  }
  if (d.active === id) d.active = '';
  write(KEY_USERS, d);
  dropStats(id);
  try { wx.removeStorageSync(savePrefix(id)); } catch (e) {}
  Saves.dropAll(id);  /* 自动档每格一 key、手动档一 key，都要一并清掉 */
  Replay.drop(id);    /* 棋谱一并清掉，否则会一直占着全机的棋谱配额 */
  Hist.drop(id);      /* 流水一并清掉，同 App 版 deleteUser */
}

function rename(id, name) {
  const d = loadUsers();
  let u = null;
  for (let i = 0; i < d.list.length; i++) {
    if (d.list[i].id === id) { u = d.list[i]; break; }
  }
  if (!u) return { ok: false, msg: '账号不存在' };
  const v = validate(name, id);
  if (!v.ok) return v;
  u.name = v.name;
  write(KEY_USERS, d);
  return { ok: true, user: u };
}

/* 旧版遗留的超 7 字账号：启动即清，连同战绩 */
function pruneLong() {
  const d = read(KEY_USERS, null);
  if (!d || Object.prototype.toString.call(d.list) !== '[object Array]') return 0;
  const gone = [];
  for (let i = d.list.length - 1; i >= 0; i--) {
    if (cpLen(String(d.list[i].name == null ? '' : d.list[i].name)) > 7) {
      gone.push(d.list[i].id);
      d.list.splice(i, 1);
    }
  }
  if (!gone.length) return 0;
  if (gone.indexOf(d.active) >= 0) d.active = '';
  write(KEY_USERS, d);
  usersCache = null;
  for (let k = 0; k < gone.length; k++) {
    dropStats(gone[k]);
    try { wx.removeStorageSync(savePrefix(gone[k])); } catch (e) {}
    Saves.dropAll(gone[k]);
    Replay.drop(gone[k]);
    Hist.drop(gone[k]);
  }
  return gone.length;
}

function savePrefix(uid) { return 'yj_save_u_' + uid; }

/* ---------- 开机清残留 ----------
   只认「按账号存放」的前缀；key 名里找不到任何一个现存 uid，就是孤儿，直接删。
   这样删号漏掉的格子、开发机上的测试账号、旧版本前缀都会自己消失。 */
const USER_KEY_PREFIXES = [
  'yj_auto_v3_', 'yj_auto_v2_', 'yj_save_v1_', 'yj_man_v2_',
  'yj_rep_idx_', 'yj_rep_', 'yj_auto_idx_', 'yj_man_', 'yj_save_mig_v3|'
];

function sweep() {
  let ks = [];
  try { ks = (wx.getStorageInfoSync() || {}).keys || []; } catch (e) { return 0; }
  const alive = loadUsers().list.map(function (u) { return u.id; });
  let n = 0;
  for (let i = 0; i < ks.length; i++) {
    const k = ks[i];
    let ours = false;
    for (let j = 0; j < USER_KEY_PREFIXES.length; j++) {
      if (k.indexOf(USER_KEY_PREFIXES[j]) === 0) { ours = true; break; }
    }
    if (!ours) continue;
    let hit = false;
    for (let j = 0; j < alive.length; j++) {
      if (k.indexOf(alive[j]) >= 0) { hit = true; break; }
    }
    if (hit) continue;
    try { wx.removeStorageSync(k); n++; } catch (e) {}
  }
  /* 流水共用一个全局 key，按 uid 剔除不在册的段落 */
  const h = read('yj_hist_v1', null);
  if (h && typeof h === 'object') {
    let changed = false;
    for (const u in h) {
      if (alive.indexOf(u) < 0) { delete h[u]; changed = true; }
    }
    if (changed) { write('yj_hist_v1', h); n++; }
  }
  return n;
}

/* ---------- 战绩 ---------- */
let statsCache = null;

function allStats() {
  if (statsCache) return statsCache;
  statsCache = read(KEY_STATS, {}) || {};
  return statsCache;
}

function persistStats() { write(KEY_STATS, allStats()); }

function statKey(sideId, levelN) { return sideId + '@' + (levelN | 0); }

function record(gameId, sideId, levelN, result) {
  const uid = active();
  if (!uid || !gameId || !sideId) return;      /* 访客不累计 */
  const a = allStats();
  const byGame = a[uid] || (a[uid] = {});
  const g = byGame[gameId] || (byGame[gameId] = {});
  const k = statKey(sideId, levelN);
  const r = g[k] || (g[k] = { w: 0, l: 0, d: 0 });
  if (result === 'win') r.w = (r.w | 0) + 1;
  else if (result === 'draw') r.d = (r.d | 0) + 1;
  else r.l = (r.l | 0) + 1;
  persistStats();
}

function joinRec(t) {
  const out = [];
  if (t.w) out.push(t.w + ' 胜');
  if (t.l) out.push(t.l + ' 负');
  if (t.d) out.push(t.d + ' 和');
  return out.join(' · ');
}

/* 某一执子 + 某一难度 */
function label(gameId, sideId, levelN) {
  const uid = active();
  if (!uid) return '';
  const g = (allStats()[uid] || {})[gameId];
  const r = g && g[statKey(sideId, levelN)];
  if (!r) return '';
  return joinRec(r);
}

/* 某一难度下的总战绩（双执子合并），难度页名字后缀用 */
function levelLabel(gameId, levelN) {
  const uid = active();
  if (!uid) return '';
  const g = (allStats()[uid] || {})[gameId];
  if (!g) return '';
  const suffix = '@' + (levelN | 0);
  const t = { w: 0, l: 0, d: 0 };
  for (const k in g) {
    if (k.length <= suffix.length || k.slice(-suffix.length) !== suffix) continue;
    const r = g[k];
    t.w += r.w | 0; t.l += r.l | 0; t.d += r.d | 0;
  }
  return joinRec(t);
}

/* 某一棋种的总战绩（各难度、双方合并），用户页用 */
function gameLabel(uid, gameId) {
  const g = (allStats()[uid] || {})[gameId];
  if (!g) return '';
  const t = { w: 0, l: 0, d: 0 };
  for (const k in g) {
    const r = g[k];
    t.w += r.w | 0; t.l += r.l | 0; t.d += r.d | 0;
  }
  return joinRec(t);
}

function dropStats(uid) {
  const a = allStats();
  if (a[uid]) { delete a[uid]; persistStats(); }
}

/* 备份恢复后清缓存：账号与战绩都从存储重新读 */
function resetCache() {
  usersCache = null;
  statsCache = null;
}

module.exports = {
  MAX: MAX,
  list: list,
  active: active,
  find: find,
  setActive: setActive,
  validate: validate,
  add: add,
  remove: remove,
  rename: rename,
  short: short,
  pruneLong: pruneLong,
  sweep: sweep,
  record: record,
  label: label,
  levelLabel: levelLabel,
  gameLabel: gameLabel,
  dropStats: dropStats,
  cpLen: cpLen,
  normalize: normalize,
  resetCache: resetCache
};
