/* 弈境 · 复盘棋谱
   yj_hist_v1 只存结果摘要（棋种/胜负/手数/时长），回放需要每一手的局面，
   故另立一档：终局时把对局中逐手抓的引擎快照一并存下。

   存的是「快照」而不是「着法」：五种棋的着法编码各不相同，而 snapshot()
   是各引擎自己的口径，restore() 回来就能画。快照里只删三样与绘制无关的
   大件：悔棋栈 h、重复局面表 rk、五子棋手顺 sq。

   体积：棋盘按每格一位 base36（先 +20 偏置，覆盖各棋种的负数编码），
   19 路围棋一步约 370 字节。每人最多留 100 局，但真正先撞到的是全机总量：
   wx 单个 key 上限 1MB，这里压在 800KB，超出按时间淘汰最旧的整局。
   故「100 局」是上限而非保证——长局多的账号会先按时间丢老局。 */

const KEY = 'yj_replay_v1';
const MAX_GAMES = 100;         /* 每人 */
const MAX_TOTAL = 800 * 1024;  /* 全机序列化长度 */

function all() {
  try {
    const v = wx.getStorageSync(KEY);
    return (v && typeof v === 'object') ? v : {};
  } catch (e) {
    return {};
  }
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

/* 按总长度淘汰最旧的整局：每人的数组都是「新的在前」 */
function trimAll(a) {
  let len = 0;
  const owner = [];
  for (const u in a) {
    if (Object.prototype.toString.call(a[u]) !== '[object Array]') { a[u] = []; continue; }
    for (let i = 0; i < a[u].length; i++) {
      const s = JSON.stringify(a[u][i]);
      len += s.length;
      owner.push({ u: u, i: i, len: s.length, ts: a[u][i].ts || 0 });
    }
  }
  if (len <= MAX_TOTAL) return;
  /* 旧的先删；同一账号内也要保持「新的在前」 */
  owner.sort(function (x, y) { return x.ts - y.ts; });
  const drop = {};
  for (let i = 0; i < owner.length && len > MAX_TOTAL; i++) {
    drop[owner[i].u + '#' + owner[i].i] = true;
    len -= owner[i].len;
  }
  for (const u in a) {
    const src = a[u], out = [];
    for (let i = 0; i < src.length; i++) if (!drop[u + '#' + i]) out.push(src[i]);
    a[u] = out;
  }
}

function push(rec, uid) {
  if (!uid || !rec || !rec.steps || !rec.steps.length) return false;
  const a = all();
  const arr = arrOf(a, uid);
  if (!arr) return false;
  arr.unshift(rec);
  if (arr.length > MAX_GAMES) arr.length = MAX_GAMES;
  trimAll(a);
  save(a);
  return true;
}

/* 新的在前；返回的是存储里的紧凑对象，回放时再 unpack */
function list(uid) {
  const a = all();
  const arr = a[uid];
  return Object.prototype.toString.call(arr) === '[object Array]' ? arr.slice() : [];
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
  MAX_GAMES: MAX_GAMES,
  MAX_TOTAL: MAX_TOTAL,
  push: push,
  list: list,
  count: count,
  drop: drop,
  pack: pack,
  unpack: unpack
};
