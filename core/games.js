/* 弈境 · 棋种总表
   顺序与文案照 App 版 GAMES；sides 从各引擎模块取，保证与对局页同一来源。 */

const GAMES = {
  gomoku: require('../engine/gomoku.js'),
  reversi: require('../engine/reversi.js'),
  go: require('../engine/go.js'),
  xiangqi: require('../engine/xiangqi.js'),
  chess: require('../engine/chess.js')
};

/* 卡片文案：与 App 版首页一致 */
const META = [
  { id: 'gomoku', name: '五子棋', en: 'GOMOKU', desc: '十五路纵横 · 五子连珠' },
  { id: 'reversi', name: '黑白棋', en: 'REVERSI', desc: '方寸翻覆 · 黑白易势' },
  { id: 'go', name: '围棋', en: 'GO', desc: '玄素方圆 · 千古无同局' },
  { id: 'xiangqi', name: '中国象棋', en: 'XIANGQI', desc: '楚河漢界 · 运筹帷幄' },
  { id: 'chess', name: '国际象棋', en: 'CHESS', desc: '六十四格 · 王的博弈' }
];

/* 执子牌类型：黑白棋/五子棋/围棋用黑白子，象棋用红帅黑将，国象用白王墨王 */
const BADGE = {
  gomoku: { black: 'b', white: 'w' },
  reversi: { black: 'b', white: 'w' },
  go: { black: 'b', white: 'w' },
  xiangqi: { red: 'xr', black: 'xb' },
  chess: { white: 'cw', black: 'cb' }
};

function meta(id) {
  for (let i = 0; i < META.length; i++) if (META[i].id === id) return META[i];
  return null;
}

function mod(id) { return GAMES[id] || null; }

function sides(id) {
  const m = GAMES[id];
  return (m && m.sides) || [];
}

function badgeOf(id, sideId) {
  const b = BADGE[id];
  return (b && b[sideId]) || 'b';
}

module.exports = {
  GAMES: GAMES,
  META: META,
  meta: meta,
  mod: mod,
  sides: sides,
  badgeOf: badgeOf
};
