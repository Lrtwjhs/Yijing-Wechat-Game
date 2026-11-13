/* 弈境 · 素白色板与小游戏排版基准
   小游戏没有 WXSS，原 app.wxss / pages 的配色与字号在这里统一承载。
   设计基准：屏宽 = 750rpx，即 1rpx = 屏宽 / 750。 */

const paper = '#FCFCFC';
const card = '#FFFFFF';
const ink = '#1A1A1A';
const ink2 = '#6E6E6E';
const line = '#E8E8E5';
const accent = '#C4551C';
const board = '#FCF8F0';
const boardLine = 'rgba(217,106,43,.62)';
const boardLineStrong = 'rgba(217,106,43,.78)';
const jade = '#4F6B5E';
const chev = '#B5AFA3';

/* iOS 有宋体，Android 无 Songti，回落到系统 serif（Noto Serif） */
const serifFamily = '"Songti SC", "SimSun", "Noto Serif CJK SC", serif';
const sansFamily = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';

function serif(size, weight) {
  return (weight || 400) + ' ' + size + 'px ' + serifFamily;
}

function sans(size, weight) {
  return (weight || 400) + ' ' + size + 'px ' + sansFamily;
}

module.exports = {
  paper: paper,
  card: card,
  ink: ink,
  ink2: ink2,
  line: line,
  accent: accent,
  board: board,
  boardLine: boardLine,
  boardLineStrong: boardLineStrong,
  jade: jade,
  chev: chev,
  serif: serif,
  sans: sans
};
