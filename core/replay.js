/* 弈境 · 棋谱
   yj_hist_v1 只存结果摘要（棋种/胜负/手数/时长），回放需要每一手的局面，
   故另立一档：终局时把对局中逐手抓的引擎快照一并存下。

   存的是「快照」而不是「着法」：五种棋的着法编码各不相同，而 snapshot()
   是各引擎自己的口径，restore() 回来就能画。快照里只删三样与绘制无关的
   大件：悔棋栈 h、重复局面表 rk、五子棋手顺 sq。

   一局只有一条记录，用两个独立的归属标记分出两组，不复制快照：
     · recent：在「最近」——最近十局终局，满十自动淘汰最旧；
     · pinned：在「存谱」——用户「存谱」后一直在，最多 100 局。
   两组互不影响：存谱不会把棋谱从最近移走；在存谱里删除只是取消存谱，
   最近里那条还在（按钮恢复「存谱」）；在最近里删除只移出最近，存谱仍在；
   两个标记都没了才真正删掉这条快照。
   ts 是终局时刻，pinTs 是每次存谱的时刻（存谱页按它排序，新存的最上面）。
   存谱满 100 或总量超 800KB 时拒绝新存并提示先删旧谱。

   体积：棋盘按每格一位 base36（先 +20 偏置，覆盖各棋种的负数编码），
   19 路围棋一步约 370 字节。全机总量压在 800KB（wx 单个 key 上限 1MB），
   超出时只丢未存谱的旧局，存谱不静默淘汰。 */

const KEY = 'yj_replay_v1';
const MAX_RECENT = 10;         /* 最近：在「最近」里的局数 */
const MAX_PINNED = 100;        /* 存谱：在「存谱」里的局数 */
const MAX_TOTAL = 800 * 1024;  /* 全机序列化长度 */

function all() {
  let a;
  try {
    const v = wx.getStorageSync(KEY);
    a = (v && typeof v === 'object') ? v : {};
  } catch (e) {
    return {};
  }
  /* 旧数据没有 id / pinned：读时补齐并顺手裁到新口径，只写一次 */
  if (normalizeAll(a)) save(a);
  return a;
}

function save(a) {
  try { wx.setStorageSync(KEY, a); } catch (e) {}
}

function arrOf(a, uid) {
  if (!uid) return null;
  let arr = a[uid];
  if (Object.prototype.toString.call(arr) !== '[object Array]') arr = a[uid] = [];
  return arr;
}

function newId(ts) {
  return 'r' + (ts || Date.now()).toString(36) + Math.random().toString(36).slice(2, 6);
}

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

/* 读入时的整理：补 id、pinned、inRecent、pinTs，去重、按上限裁剪。
   每人的数组都是「新的在前」，故超额时直接丢后面的。
   返回是否改动过（改动过才回写）。 */
function normalizeAll(a) {
  let changed = false;
  for (const u in a) {
    const arr = a[u];
    if (Object.prototype.toString.call(arr) !== '[object Array]') {
      a[u] = [];
      changed = true;
      continue;
    }
    /* 一律按时间倒序整理：正常写入本就是新在前，这里顺带修好旧档里可能颠倒的顺序 */
    const sorted = arr.slice().sort(function (x, y) {
      return ((y && y.ts) || 0) - ((x && x.ts) || 0);
    });
    for (let i = 0; i < sorted.length; i++) if (sorted[i] !== arr[i]) { changed = true; break; }

    const out = [];
    const seen = {};
    let nRecent = 0, nPinned = 0;
    for (let i = 0; i < sorted.length; i++) {
      const r = sorted[i];
      if (!r || !r.steps || !r.steps.length) { changed = true; continue; }
      if (!r.id) { r.id = newId(r.ts); changed = true; }
      if (typeof r.pinned !== 'boolean') { r.pinned = !!r.pinned; changed = true; }
      /* 旧存谱没有 pinTs：沿用终局时刻，不把「现在」当存谱时间 */
      if (r.pinned && typeof r.pinTs !== 'number') { r.pinTs = r.ts || 0; changed = true; }
      /* 旧数据没有 inRecent：沿用当时的两个列表 —— 未存谱的在最近，已存谱的只留在存谱 */
      if (typeof r.inRecent !== 'boolean') { r.inRecent = !r.pinned; changed = true; }
      if (seen[r.id]) { changed = true; continue; }
      seen[r.id] = true;
      if (r.pinned && ++nPinned > MAX_PINNED) { changed = true; continue; }
      if (r.inRecent && ++nRecent > MAX_RECENT) { r.inRecent = false; changed = true; }
      if (!r.inRecent && !r.pinned) { changed = true; continue; }
      out.push(r);
    }
    if (out.length !== arr.length) changed = true;
    a[u] = out;
  }
  return changed;
}

function totalLen(a) {
  let n = 0;
  for (const u in a) {
    if (Object.prototype.toString.call(a[u]) !== '[object Array]') continue;
    for (let i = 0; i < a[u].length; i++) n += JSON.stringify(a[u][i]).length;
  }
  return n;
}

/* 按总长度淘汰：只丢未存谱的旧局；存谱不静默丢，改由 pin 时拒收 */
function trimAll(a) {
  let len = totalLen(a);
  if (len <= MAX_TOTAL) return;
  const items = [];
  for (const u in a) {
    for (let i = 0; i < a[u].length; i++) {
      const s = JSON.stringify(a[u][i]);
      items.push({ u: u, rec: a[u][i], len: s.length });
    }
  }
  items.sort(function (x, y) {
    const px = x.rec.pinned ? 1 : 0, py = y.rec.pinned ? 1 : 0;
    if (px !== py) return px - py;
    return (x.rec.ts || 0) - (y.rec.ts || 0);
  });
  for (let i = 0; i < items.length && len > MAX_TOTAL; i++) {
    if (items[i].rec.pinned) break;      /* 未存的已丢完，存谱到此为止 */
    const arr = a[items[i].u];
    const j = arr.indexOf(items[i].rec);
    if (j >= 0) arr.splice(j, 1);
    len -= items[i].len;
  }
}

/* 新局一律进「最近」，要收藏由用户点「存谱」 */
function push(rec, uid) {
  if (!uid || !rec || !rec.steps || !rec.steps.length) return false;
  const a = all();
  const arr = arrOf(a, uid);
  if (!arr) return false;
  rec.id = rec.id || newId(rec.ts);
  rec.pinned = false;
  rec.inRecent = true;
  delete rec.pinTs;
  arr.unshift(rec);
  normalizeAll(a);
  trimAll(a);
  save(a);
  return rec.id;
}

/* 新的在前；返回的是存储里的紧凑对象，回放时再 unpack */
function list(uid) {
  const a = all();
  const arr = a[uid];
  return Object.prototype.toString.call(arr) === '[object Array]' ? arr.slice() : [];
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

function find(uid, id) {
  if (!uid || !id) return null;
  const arr = list(uid);
  for (let i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
  return null;
}

/* 存谱：置 pinned 并刷新 pinTs（存谱页因此排到最上）；最近那边不动 */
function pin(uid, id) {
  if (!uid || !id) return { ok: false, msg: '棋谱不存在' };
  const a = all();
  const arr = arrOf(a, uid);
  let rec = null, n = 0;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i].id === id) rec = arr[i];
    if (arr[i].pinned) n++;
  }
  if (!rec) return { ok: false, msg: '棋谱不存在' };
  if (rec.pinned) return { ok: true };
  if (n >= MAX_PINNED) return { ok: false, msg: '手动存谱已满 ' + MAX_PINNED + ' 局，删几局旧谱再存' };
  rec.pinned = true;
  rec.pinTs = Date.now();
  /* 存谱不静默挤掉旧谱：超总量就撤回，让用户先删 */
  if (totalLen(a) > MAX_TOTAL) {
    rec.pinned = false;
    delete rec.pinTs;
    return { ok: false, msg: '存储空间不足，删几局旧谱再存' };
  }
  save(a);
  return { ok: true };
}

/* 取消存谱：只去掉存谱标记；若它已不在最近，才真删这条 */
function unpin(uid, id) {
  if (!uid || !id) return false;
  const a = all();
  const arr = arrOf(a, uid);
  for (let i = 0; i < arr.length; i++) {
    if (arr[i].id !== id) continue;
    const rec = arr[i];
    rec.pinned = false;
    delete rec.pinTs;
    if (!rec.inRecent) arr.splice(i, 1);
    save(a);
    return true;
  }
  return false;
}

/* 移出最近：存谱里的仍在；两边都不在才真删这条 */
function removeRecent(uid, id) {
  if (!uid || !id) return false;
  const a = all();
  const arr = arrOf(a, uid);
  for (let i = 0; i < arr.length; i++) {
    if (arr[i].id !== id) continue;
    const rec = arr[i];
    rec.inRecent = false;
    if (!rec.pinned) arr.splice(i, 1);
    save(a);
    return true;
  }
  return false;
}

/* 彻底删除（删号、测试用） */
function remove(uid, id) {
  if (!uid || !id) return false;
  const a = all();
  const arr = arrOf(a, uid);
  for (let i = 0; i < arr.length; i++) {
    if (arr[i].id !== id) continue;
    arr.splice(i, 1);
    save(a);
    return true;
  }
  return false;
}

function count() {
  const a = all();
  let n = 0;
  for (const u in a) if (Object.prototype.toString.call(a[u]) === '[object Array]') n += a[u].length;
  return n;
}

function drop(uid) {
  if (!uid) return;
  const a = all();
  if (!a[uid]) return;
  delete a[uid];
  save(a);
}

module.exports = {
  KEY: KEY,
  MAX_RECENT: MAX_RECENT,
  MAX_PINNED: MAX_PINNED,
  MAX_TOTAL: MAX_TOTAL,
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
