/* 弈境 · 终局流水（对自 App 版 shell.js 的 Hist）
   只写不读：眼下没有任何界面消费它，留底给将来的「最近对局」。
   容量取每人 200 条、全机 1000 条：一人一年也就两三百局，足够翻，
   又不必为一个没人读的流水长期占着存储。
   读取时顺手裁旧：旧版本留下的 500 条会在第一次读到时压到 200。

   字段与 App 版一字不差，方便日后直接把两端的流水并到一起：
     ts    终局时刻（毫秒）
     game  棋种 id
     side  执子（black / white / red …）
     lv    档位 1..5
     res   win / draw / lose
     why   终局缘由（引擎给的短词，如「连五」「认输」）
     n     总手数
     dur   本局时长（秒） */

const KEY = 'yj_hist_v1';
const MAX = 200;       /* 每人 */
const TOTAL = 1000;    /* 全机 */

function all() {
  let a;
  try {
    const v = wx.getStorageSync(KEY);
    a = (v && typeof v === 'object') ? v : {};
  } catch (e) {
    return {};
  }
  /* 读时裁旧：超额的旧档在这里压回新口径，只写一次 */
  if (trimAll(a)) save(a);
  return a;
}

function save(a) {
  try { wx.setStorageSync(KEY, a); } catch (e) {}
}

/* 该用户的记录被写坏成非数组时就地重置：否则 push 抛 TypeError，
   整轮记账写不进去（App 版同样处理） */
function arrOf(a, uid) {
  if (!uid) return null;
  let arr = a[uid];
  if (Object.prototype.toString.call(arr) !== '[object Array]') arr = a[uid] = [];
  return arr;
}

/* 每人裁到 MAX、全机裁到 TOTAL；有改动返回 true（调用方负责回写） */
function trimAll(a) {
  let changed = false;
  for (const u in a) {
    const arr = a[u];
    if (Object.prototype.toString.call(arr) !== '[object Array]') {
      a[u] = [];
      changed = true;
      continue;
    }
    if (arr.length > MAX) {
      arr.splice(0, arr.length - MAX);
      changed = true;
    }
  }

  /* 全机超限：按时间保留最新 TOTAL 条 */
  const rows = [];
  for (const u in a) {
    for (let i = 0; i < a[u].length; i++) rows.push({ u: u, i: i, ts: a[u][i].ts || 0 });
  }
  if (rows.length <= TOTAL) return changed;
  rows.sort(function (x, y) { return y.ts - x.ts; });
  const keep = {};
  for (let i = 0; i < TOTAL; i++) keep[rows[i].u + '#' + rows[i].i] = true;
  for (const u in a) {
    const src = a[u], out = [];
    for (let i = 0; i < src.length; i++) if (keep[u + '#' + i]) out.push(src[i]);
    a[u] = out;
  }
  return true;
}

/* 记一条：uid 为空（访客）直接丢弃，与战绩口径一致 */
function push(rec, uid) {
  if (!uid || !rec) return false;
  const a = all();
  const arr = arrOf(a, uid);
  if (!arr) return false;
  arr.push(rec);
  trimAll(a);
  save(a);
  return true;
}

/* 只看不写：给测试与将来的复盘页用（读时已裁旧） */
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

/* 删账号时连流水一并清掉（App 版 deleteUser 同处置） */
function drop(uid) {
  if (!uid) return;
  const a = all();
  if (!a[uid]) return;
  delete a[uid];
  save(a);
}

module.exports = {
  KEY: KEY,
  MAX: MAX,
  TOTAL: TOTAL,
  push: push,
  list: list,
  count: count,
  drop: drop
};
