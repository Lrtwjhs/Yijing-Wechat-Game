/* 弈境 · 每人存储配额
   全机用户池 9.3MB，账号上限 3 人 → 每人 3.1MB。
   配额覆盖该账号的全部数据：自动存档、手动存档、棋谱（索引 + 单局）。
   流水共用全局 key，按人拆出来另算。写满不静默淘汰，由上层开「存储已满」。 */

const PER_USER = 3100 * 1024;   /* 每人配额 */
const RESERVE = 200 * 1024;     /* 全机写完至少留出的余量 */

function get(k) {
  try {
    const v = wx.getStorageSync(k);
    return (v === undefined || v === null) ? '' : v;
  } catch (e) {
    return '';
  }
}

function size(k) {
  const v = get(k);
  if (v === '') return 0;
  return typeof v === 'string' ? v.length : JSON.stringify(v).length;
}

/* 全部 key 名：靠 wx 的 keys 列表，拿不到就当空（写盘仍由微信兜底） */
function keys() {
  try {
    const i = wx.getStorageInfoSync();
    return (i && i.keys) || [];
  } catch (e) {
    return [];
  }
}

/* 该账号已占字节：key 名里带 uid 的项 + 流水里属于他的那一段 */
function used(uid) {
  if (!uid) return 0;
  const ks = keys();
  let n = 0;
  for (let i = 0; i < ks.length; i++) {
    if (ks[i].indexOf(uid) < 0) continue;
    n += size(ks[i]);
  }
  const h = get('yj_hist_v1');
  if (h && typeof h === 'object' && h[uid]) n += JSON.stringify(h[uid]).length;
  return n;
}

/* 再写 add 字节是否仍在配额内 */
function fits(uid, add) {
  return used(uid) + (add || 0) <= PER_USER;
}

/* 全机剩余字节；拿不到就当作宽裕 */
function free() {
  try {
    const i = wx.getStorageInfoSync();
    if (!i || typeof i.limitSize !== 'number') return Infinity;
    return (i.limitSize - i.currentSize) * 1024;
  } catch (e) {
    return Infinity;
  }
}

module.exports = {
  PER_USER: PER_USER,
  RESERVE: RESERVE,
  used: used,
  fits: fits,
  free: free
};
