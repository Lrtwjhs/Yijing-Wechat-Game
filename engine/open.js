/* 开局手气（原 App 版 shell.js 的 YJ_OPEN，原样移植为小程序模块）
   作用：每局抽一个 seed（1~100）与风格（0~4），供各棋开局在前几手做「近似等价变着」，
   避免千局一路。不参与搜索与评估，只影响开局落点。 */
const TABLE = 100;
const STYLES = 5;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function create() {
  const seed = 1 + ((Math.random() * TABLE) | 0);
  const rnd = mulberry32((seed * 0x9E3779B1) >>> 0);
  const style = (rnd() * STYLES) | 0;
  function pick(arr) { return arr[(rnd() * arr.length) | 0]; }
  function pickWeighted(arr, wOf) {
    let i, w, sum = 0;
    const ws = [];
    for (i = 0; i < arr.length; i++) {
      w = wOf ? wOf(arr[i]) : 1;
      if (!(w > 0)) w = 0;
      ws.push(w); sum += w;
    }
    if (sum <= 0) return pick(arr);
    let r = rnd() * sum;
    for (i = 0; i < arr.length; i++) { r -= ws[i]; if (r < 0) return arr[i]; }
    return arr[arr.length - 1];
  }
  return { seed, style, pick, pickWeighted };
}

module.exports = { create, size: TABLE, styles: STYLES };
