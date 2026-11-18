/* 弈境 · 棋谱（v2：索引 + 一局一 key + 逐手差分）
   旧版把同一个人的所有棋谱塞进一个 yj_replay_v1：读一次要反序列化几十局，
   写一局又要把全部重写一遍，长局多了单个 key 逼近 wx 的 1MB 上限。
   v2 拆成三层：
     · yj_rep_idx_<uid>  索引，只放每局的摘录（不带 steps），一屏列表够用；
     · yj_rep_<uid>_<id> 一局一个 key，放首帧快照与逐手差分；
     · 旧 key yj_replay_v1 读到即搬，搬完删掉。

   快照仍是「引擎自己的口径」：五种棋的着法编码各不相同，restore() 回来就能画。
   快照里只删三样与绘制无关的大件：悔棋栈 h、重复局面表 rk、五子棋手顺 sq；
   棋盘一格一位 base36（先 +20 偏置，覆盖各棋种的负数编码）。

   一局一 key 内不再存全量快照，而是 { v:2, s0:首帧, d:[逐手差分] }。
   差分是 [棋盘变化, 其余字段变化]：棋盘只记变动格 [下标, 新值]，
   长度或形态变了就退化成整盘重写 [[-1, 新盘]]。19 路围棋一手通常十几字节。

   索引条目保留原有字段：id / game / side / lv / res / why / n / dur / ts，
   外加 pinned / inRecent / pinTs / bytes。最近十局、存谱最多 100 局，
   存谱总量每人 1.4MB；每人全部数据（自动 / 手动 / 棋谱）合计 3.1MB，
   账号上限 3 人。超了拒收并提示先删旧谱。
   单局不设上限（500 手约 20KB），由总量兜底。
   写盘顺序一律「先本体后索引」；删除一律「先本体后索引」，避免留下空壳。 */

const Budget = require('./budget.js');

const IDX_PREFIX = 'yj_rep_idx_';
const REC_PREFIX = 'yj_rep_';
const KEY = 'yj_replay_v1';          /* 旧版唯一 key，只用于迁移 */
const MAX_RECENT = 10;               /* 最近：在「最近」里的局数 */
const MAX_PINNED = 100;              /* 存谱：在「存谱」里的局数 */
const PIN_BUDGET = 1400 * 1024;      /* 每人存谱总量 */
const USER_BUDGET = Budget.PER_USER;  /* 每人全部数据（自动 / 手动 / 棋谱） */

function get(k) {
  try {
    const v = wx.getStorageSync(k);
    return (v === undefined || v === null) ? '' : v;
  } catch (e) {
    return '';
  }
}

function set(k, v) {
  try { wx.setStorageSync(k, v); return true; } catch (e) { return false; }
}

function del(k) {
  try { wx.removeStorageSync(k); } catch (e) {}
}

function isArr(v) {
  return Object.prototype.toString.call(v) === '[object Array]';
}

function idxKey(uid) { return IDX_PREFIX + uid; }
function recKey(uid, id) { return REC_PREFIX + uid + '_' + id; }

function newId(ts) {
  return 'r' + (ts || Date.now()).toString(36) + Math.random().toString(36).slice(2, 6);
}

/* 旧记录没有 id 时给个确定的：重复迁移也是同一个 id，不会写出两份 */
function legacyId(r, i) {
  return 'r' + ((r && r.ts ? r.ts : 0).toString(36)) + 'q' + i;
}

/* ---------- 快照压缩 ---------- */

/* 一格一字符；超出 [-20, 15] 的编码退回数字数组，宁大勿错 */
function packBoard(bd) {
  let s = '';
  for (let i = 0; i < bd.length; i++) {
    const v = (bd[i] | 0) + 20;
    if (v < 0 || v > 35) return bd.slice();
    s += v.toString(36);
  }
  return s;
}

function unpackBoard(v) {
  if (typeof v !== 'string') return v;
  const out = [];
  for (let i = 0; i < v.length; i++) out.push(parseInt(v.charAt(i), 36) - 20);
  return out;
}

/* 快照 → 可入库的紧凑对象；_b 标记棋盘字段名是 board（围棋）还是 bd（其余四棋） */
function pack(st) {
  const o = {};
  for (const k in st) {
    if (k === 'h' || k === 'rk' || k === 'sq' || k === 'hashes') continue;
    o[k] = st[k];
  }
  if (st.board) {
    o.board = packBoard(st.board);
    o._b = 1;
  } else if (st.bd) {
    o.bd = packBoard(st.bd);
  }
  return o;
}

function unpack(o) {
  const st = {};
  for (const k in o) {
    if (k === '_b' || k === 'board' || k === 'bd') continue;
    st[k] = o[k];
  }
  if (o._b) st.board = unpackBoard(o.board);
  else st.bd = unpackBoard(o.bd);
  return st;
}

/* ---------- 逐手差分 ---------- */

function boardField(o) { return o._b ? 'board' : 'bd'; }

function sameVal(a, b) {
  if (a === b) return true;
  if (a === undefined || a === null || b === undefined || b === null) return false;
  if (typeof a !== typeof b) return false;
  if (typeof a === 'object') return JSON.stringify(a) === JSON.stringify(b);
  return false;
}

function diffStep(prev, cur) {
  prev = prev || {};
  cur = cur || {};
  const bf = boardField(cur);
  const pb = prev[bf], cb = cur[bf];
  let bc = null;
  if (typeof cb === 'string' && typeof pb === 'string' && pb.length === cb.length) {
    for (let i = 0; i < cb.length; i++) {
      if (pb.charAt(i) !== cb.charAt(i)) (bc || (bc = [])).push([i, cb.charAt(i)]);
    }
  } else if (isArr(cb) && isArr(pb) && pb.length === cb.length) {
    for (let i = 0; i < cb.length; i++) {
      if (pb[i] !== cb[i]) (bc || (bc = [])).push([i, cb[i]]);
    }
  } else {
    bc = [[-1, cb]];      /* 长度或形态变了：整盘重写 */
  }

  let fc = null;
  for (const k in cur) {
    if (k === 'board' || k === 'bd' || k === '_b') continue;
    if (!sameVal(prev[k], cur[k])) (fc || (fc = {}))[k] = cur[k];
  }
  /* 旧快照里有、新快照里没了的字段：记 null 抹掉（正常对局不会发生，兜底） */
  for (const k in prev) {
    if (k === 'board' || k === 'bd' || k === '_b') continue;
    if (!(k in cur)) (fc || (fc = {}))[k] = null;
  }
  if (prev._b !== cur._b) (fc || (fc = {}))['_b'] = cur._b;
  return (bc || fc) ? [bc, fc] : null;
}

function applyDiff(prev, diff) {
  if (!diff) return prev;
  const out = {};
  for (const k in prev) out[k] = prev[k];
  const fc = diff[1];
  if (fc) for (const k in fc) out[k] = fc[k];
  const bc = diff[0];
  if (bc && bc.length) {
    const bf = boardField(out);
    if (bc[0][0] === -1) {
      out[bf] = bc[0][1];
    } else {
      const cur = out[bf];
      if (typeof cur === 'string') {
        const a = cur.split('');
        for (let i = 0; i < bc.length; i++) a[bc[i][0]] = bc[i][1];
        out[bf] = a.join('');
      } else {
        const a = (cur || []).slice();
        for (let i = 0; i < bc.length; i++) a[bc[i][0]] = bc[i][1];
        out[bf] = a;
      }
    }
  }
  return out;
}

/* 一步不落展开回全量快照数组（回放屏照旧 Replay.unpack(rec.steps[k])） */
function bodyOf(steps) {
  const s0 = steps[0] || {};
  const d = [];
  for (let i = 1; i < steps.length; i++) d.push(diffStep(steps[i - 1], steps[i]));
  return { v: 2, s0: s0, d: d };
}

function stepsOf(body) {
  let prev = body.s0 || {};
  const out = [prev];
  const d = body.d || [];
  for (let i = 0; i < d.length; i++) {
    prev = applyDiff(prev, d[i]);
    out.push(prev);
  }
  return out;
}

/* ---------- 索引 ---------- */

function readIdxRaw(uid) {
  const v = get(idxKey(uid));
  return isArr(v) ? v : [];
}

function saveIdx(uid, arr) {
  return set(idxKey(uid), arr);
}

/* 最近一次 push 失败的原因：'' / 'budget'（超 1.9MB）/ 'io'（写盘异常）/ 'bad' */
let lastError = '';

function error() { return lastError; }

/* 补字段、去重、按时间倒序、裁掉两边的超额。
   返回 { changed, gone }；gone 是彻底不要了的 id（调用方负责删本体）。 */
function normalizeIdx(arr) {
  let changed = false;
  const gone = [];
  const sorted = arr.slice().sort(function (x, y) {
    return ((y && y.ts) || 0) - ((x && x.ts) || 0);
  });
  for (let i = 0; i < sorted.length; i++) if (sorted[i] !== arr[i]) { changed = true; break; }

  const out = [];
  const seen = {};
  let nRecent = 0, nPinned = 0;
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    if (!r || !r.id) { changed = true; continue; }
    if (seen[r.id]) { changed = true; continue; }
    seen[r.id] = true;
    if (typeof r.pinned !== 'boolean') { r.pinned = !!r.pinned; changed = true; }
    if (typeof r.inRecent !== 'boolean') { r.inRecent = !r.pinned; changed = true; }
    if (r.pinned && typeof r.pinTs !== 'number') { r.pinTs = r.ts || 0; changed = true; }
    if (r.pinned && ++nPinned > MAX_PINNED) { changed = true; gone.push(r.id); continue; }
    if (r.inRecent && ++nRecent > MAX_RECENT) { r.inRecent = false; changed = true; }
    if (!r.inRecent && !r.pinned) { changed = true; gone.push(r.id); continue; }
    out.push(r);
  }
  arr.length = 0;
  for (let i = 0; i < out.length; i++) arr.push(out[i]);
  return { changed: changed, gone: gone };
}

function loadIdx(uid) {
  migrateLegacy();
  const arr = readIdxRaw(uid);
  const rs = normalizeIdx(arr);
  if (rs.changed) saveIdx(uid, arr);
  for (let i = 0; i < rs.gone.length; i++) del(recKey(uid, rs.gone[i]));
  return arr;
}

/* ---------- 本体 ---------- */

/* 写一局：先算差分再落盘。返回序列化长度；<0 表示失败 */
function writeBody(uid, id, steps) {
  const body = bodyOf(steps);
  let s;
  try { s = JSON.stringify(body); } catch (e) { return -1; }
  return set(recKey(uid, id), body) ? s.length : -2;
}

function metaOf(rec) {
  const o = {};
  for (const k in rec) {
    if (k !== 'steps' && k !== 'bytes') o[k] = rec[k];
  }
  return o;
}

/* 只量体积不落盘 */
function measure(steps) {
  try { return JSON.stringify(bodyOf(steps)).length; } catch (e) { return -1; }
}

/* ---------- 迁移：yj_replay_v1 → 新结构，搬完删旧 key ---------- */

function migrateLegacy() {
  const old = get(KEY);
  if (!old || typeof old !== 'object' || isArr(old)) return;
  for (const u in old) {
    const list = old[u];
    if (!isArr(list) || !list.length) continue;
    const arr = readIdxRaw(u);
    const at = {};
    for (let i = 0; i < arr.length; i++) if (arr[i] && arr[i].id) at[arr[i].id] = i;

    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r || !r.steps || !r.steps.length) continue;
      const id = r.id || legacyId(r, i);
      const bytes = writeBody(u, id, r.steps);
      if (bytes < 0) continue;      /* 单局超限的旧档只能舍弃 */

      const meta = metaOf(r);
      meta.id = id;
      if (typeof meta.pinned !== 'boolean') meta.pinned = !!meta.pinned;
      /* 旧数据没有 inRecent：未存谱的在最近，已存谱的只留在存谱 */
      if (typeof meta.inRecent !== 'boolean') meta.inRecent = !meta.pinned;
      if (meta.pinned && typeof meta.pinTs !== 'number') meta.pinTs = meta.ts || 0;
      if (!meta.pinned && !meta.inRecent) meta.inRecent = true;
      meta.bytes = bytes;

      if (at[id] !== undefined) arr[at[id]] = meta;
      else { at[id] = arr.length; arr.push(meta); }
    }

    const rs = normalizeIdx(arr);
    saveIdx(u, arr);
    for (let i = 0; i < rs.gone.length; i++) del(recKey(u, rs.gone[i]));
  }
  del(KEY);
}

/* ---------- 对外接口（与 v1 一致） ---------- */

/* 新局一律进「最近」，要收藏由用户点「存谱」 */
function push(rec, uid) {
  lastError = '';
  if (!uid || !rec || !rec.steps || !rec.steps.length) return false;
  const bytes0 = measure(rec.steps);
  if (bytes0 < 0) { lastError = 'bad'; return false; }
  const id = rec.id || newId(rec.ts);
  rec.id = id;         /* 回写到记录上：失败后重试沿同一个 id，重复推是覆盖不是新增 */

  const arr = loadIdx(uid);
  const meta = metaOf(rec);
  meta.id = id;
  meta.pinned = false;
  meta.inRecent = true;
  delete meta.pinTs;
  meta.bytes = bytes0;
  /* 每人 3.1MB：先试算，超了不写盘 */
  if (!Budget.fits(uid, bytes0)) { lastError = 'budget'; return false; }

  const bytes = writeBody(uid, id, rec.steps);
  if (bytes === -2) { lastError = 'io'; return false; }
  if (bytes < 0) { lastError = 'bad'; return false; }
  meta.bytes = bytes;

  for (let i = arr.length - 1; i >= 0; i--) if (arr[i].id === id) arr.splice(i, 1);
  arr.unshift(meta);

  const rs = normalizeIdx(arr);
  if (!saveIdx(uid, arr)) {
    del(recKey(uid, id));
    lastError = 'io';
    return false;
  }
  for (let i = 0; i < rs.gone.length; i++) del(recKey(uid, rs.gone[i]));
  return id;
}

/* 新的在前；只给索引条目（不含 steps），点开复盘再用 find 取本体 */
function list(uid) {
  if (!uid) return [];
  return loadIdx(uid).slice();
}

function recent(uid) {
  return list(uid).filter(function (r) { return !!r.inRecent; });
}

function pinned(uid) {
  /* 存谱页按「存谱时间」排，不按终局时间：新存的最上面 */
  return list(uid).filter(function (r) { return !!r.pinned; }).sort(function (x, y) {
    return ((y.pinTs || y.ts) || 0) - ((x.pinTs || x.ts) || 0);
  });
}

/* 取出完整一局：索引摘录 + 展开的 steps（与旧版 find 返回同形） */
function find(uid, id) {
  if (!uid || !id) return null;
  const arr = loadIdx(uid);
  let meta = null;
  for (let i = 0; i < arr.length; i++) if (arr[i].id === id) { meta = arr[i]; break; }
  if (!meta) return null;
  const body = get(recKey(uid, id));
  if (!body || typeof body !== 'object') {
    /* 本体丢了：索引里的空壳也清掉，免得回放页拿着空局 */
    remove(uid, id);
    return null;
  }
  const out = {};
  for (const k in meta) {
    if (k !== 'bytes') out[k] = meta[k];
  }
  out.steps = stepsOf(body);
  return out;
}

/* 存谱：置 pinned 并刷新 pinTs（存谱页因此排到最上）；最近那边不动 */
function pin(uid, id) {
  if (!uid || !id) return { ok: false, msg: '棋谱不存在' };
  const arr = loadIdx(uid);
  let rec = null, n = 0, used = 0;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i].id === id) rec = arr[i];
    if (arr[i].pinned) { n++; used += (arr[i].bytes || 0); }
  }
  if (!rec) return { ok: false, msg: '棋谱不存在' };
  if (rec.pinned) return { ok: true };
  if (n >= MAX_PINNED) return { ok: false, msg: '手动存谱已满 ' + MAX_PINNED + ' 局，删几局旧谱再存' };
  /* 存谱不静默挤掉旧谱：超总量就撤回，让用户先删 */
  if (used + (rec.bytes || 0) > PIN_BUDGET) {
    return { ok: false, msg: '存谱空间已满，删几局旧谱再存' };
  }
  rec.pinned = true;
  rec.pinTs = Date.now();
  if (!saveIdx(uid, arr)) {
    rec.pinned = false;
    delete rec.pinTs;
    return { ok: false, code: 'io', msg: '存储写入失败 · 异常暂时不可写 · 请稍后重试' };
  }
  return { ok: true };
}

/* 取消存谱：只去掉存谱标记；若它已不在最近，才真删这条 */
function unpin(uid, id) {
  if (!uid || !id) return false;
  const arr = loadIdx(uid);
  for (let i = 0; i < arr.length; i++) {
    if (arr[i].id !== id) continue;
    const rec = arr[i];
    rec.pinned = false;
    delete rec.pinTs;
    if (!rec.inRecent) {
      arr.splice(i, 1);
      del(recKey(uid, id));
    }
    saveIdx(uid, arr);
    return true;
  }
  return false;
}

/* 移出最近：存谱里的仍在；两边都不在才真删这条 */
function removeRecent(uid, id) {
  if (!uid || !id) return false;
  const arr = loadIdx(uid);
  for (let i = 0; i < arr.length; i++) {
    if (arr[i].id !== id) continue;
    const rec = arr[i];
    rec.inRecent = false;
    if (!rec.pinned) {
      arr.splice(i, 1);
      del(recKey(uid, id));
    }
    saveIdx(uid, arr);
    return true;
  }
  return false;
}

/* 彻底删除（删号、测试用） */
function remove(uid, id) {
  if (!uid || !id) return false;
  const arr = loadIdx(uid);
  for (let i = 0; i < arr.length; i++) {
    if (arr[i].id !== id) continue;
    arr.splice(i, 1);
    del(recKey(uid, id));
    saveIdx(uid, arr);
    return true;
  }
  return false;
}

function count() {
  migrateLegacy();
  let keys = [];
  try { keys = (wx.getStorageInfoSync() || {}).keys || []; } catch (e) { keys = []; }
  let n = 0;
  for (let i = 0; i < keys.length; i++) {
    const k = String(keys[i]);
    if (k.indexOf(IDX_PREFIX) !== 0) continue;
    n += readIdxRaw(k.slice(IDX_PREFIX.length)).length;
  }
  return n;
}

function drop(uid) {
  if (!uid) return;
  migrateLegacy();
  const arr = readIdxRaw(uid);
  for (let i = 0; i < arr.length; i++) if (arr[i] && arr[i].id) del(recKey(uid, arr[i].id));
  del(idxKey(uid));
}

module.exports = {
  KEY: KEY,
  IDX_PREFIX: IDX_PREFIX,
  REC_PREFIX: REC_PREFIX,
  MAX_RECENT: MAX_RECENT,
  MAX_PINNED: MAX_PINNED,
  PIN_BUDGET: PIN_BUDGET,
  USER_BUDGET: USER_BUDGET,
  measure: measure,
  error: error,
  push: push,
  list: list,
  recent: recent,
  pinned: pinned,
  find: find,
  pin: pin,
  unpin: unpin,
  remove: remove,
  removeRecent: removeRecent,
  count: count,
  drop: drop,
  pack: pack,
  unpack: unpack
};
