/* 弈境 · 档位与节奏（原 App 版 shell.js 的 YJ_RANK / YJ_TEMPO，原样移植）
   两件事：
   1) 界面上的难度刻度（0~10）换成 1~5 的档位序号，只做取值换算，不定义棋力；
   2) 按档位给出 AI 落子的最小思考时长，只做下限，不拖慢本就慢的高档。 */

const NAMES = ['入微', '求索', '登临', '观游', '大乘'];

/* 档级序号：<=4 → 1，<=6 → 2，<=7.75 → 3，<=9.25 → 4，其余 → 5 */
function rankOf(d) {
  d = +d || 0;
  if (d <= 4) return 1;
  if (d <= 6) return 2;
  if (d <= 7.75) return 3;
  if (d <= 9.25) return 4;
  return 5;
}

/* AI 落子节奏：0.50 / 0.43 / 0.36 / 0.29 / 0.22 秒，带 ±15% 抖动。
   抖动是为了避免每手同一拍子像机器；TABLE 为 0 时立即落子（自动化测试用）。 */
const TABLE = { 1: 500, 2: 430, 3: 360, 4: 290, 5: 220 };

function tempo(levelN) {
  let base = TABLE[levelN];
  if (base == null) base = TABLE[3];
  if (!base) return 0;
  return Math.round(base * (0.85 + Math.random() * 0.3));
}

module.exports = {
  NAMES: NAMES,
  rankOf: rankOf,
  tempo: tempo,
  TEMPO: TABLE,
  nameOf: function (n) { return NAMES[(n | 0) ? (n | 0) - 1 : 2] || '登临'; }
};
