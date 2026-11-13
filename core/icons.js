/* 弈境 · 首页五棋图标
   全部照 App 版 shell.js 的 GAMES[i].icon 转写，48×48 坐标系不变，
   只是把 SVG 元素换成 Canvas 绘制。颜色取当前主题（App 里由 CSS 覆盖 presentation attribute）。

   唯一不等价处：象棋图标的「帥」在 App 里是矢量 path（为了摆脱系统字体 ascent 影响），
   这里用衬线字渲染，34px 图标下与 path 观感一致；等象棋棋子迁移时再换矢量。 */

const S = require('./svgpath.js');

const VERMILION = '#B03A2E';   /* 帥 的朱红属棋子本体，五套主题均不跟主题变 */

function gomoku(ctx, T) {
  ctx.save();
  ctx.translate(24, 24);
  ctx.scale(1.11, 1.11);
  ctx.translate(-24, -24);
  S.strokePath(ctx, 'M10 18h28M10 28h28M10 38h28M18 10v28M28 10v28M38 10v28', T.ink, 1.58, 'round');
  S.circle(ctx, 18, 18, 5.6, T.card, T.ink, 1.42);
  S.circle(ctx, 28, 28, 5.6, T.ink, null, 0);
  ctx.restore();
}

function reversi(ctx, T) {
  S.circle(ctx, 24, 24, 15.5, T.ink, null, 0);
  S.fillPath(ctx, 'M24 8.5A15.5 15.5 0 0 1 24 39.5Z', T.card);
  S.circle(ctx, 24, 24, 15.5, null, T.ink, 1.6);
}

function go(ctx, T) {
  S.circle(ctx, 30.4, 30.4, 9.1, T.ink, null, 0);
  S.circle(ctx, 17.6, 17.6, 9.1, T.card, T.ink, 1.45);
}

function xiangqi(ctx, T) {
  S.circle(ctx, 24, 24, 15.5, T.card, T.ink, 1.7);
  ctx.save();
  ctx.globalAlpha *= 0.45;
  S.circle(ctx, 24, 24, 11.6, null, T.ink, 0.9);
  ctx.restore();
  ctx.save();
  ctx.font = T.title(17, 400);
  ctx.fillStyle = VERMILION;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('帥', 24, 25);
  ctx.restore();
}

function chess(ctx, T) {
  S.circle(ctx, 24, 24, 15.5, T.card, T.ink, 1.7);
  ctx.save();
  ctx.globalAlpha *= 0.45;
  S.circle(ctx, 24, 24, 11.6, null, T.ink, 0.9);
  ctx.restore();

  /* 王冠尖细、底座厚重，几何居中会让上方显空，App 版光学校正到 -12.21 */
  ctx.save();
  ctx.translate(24, 24);
  ctx.scale(0.98, 0.98);
  ctx.translate(-12, -12.21);
  S.fillStrokePath(ctx, 'M12 2v3.2', T.ink, T.ink, 1.05, 'round');
  S.fillStrokePath(ctx, 'M10.5 3.3h3', T.ink, T.ink, 1.05, 'round');
  S.fillStrokePath(ctx, 'M9.9 13.9 8.3 8.2l2.6 1.6L12 6.2l1.1 3.6 2.6-1.6-1.6 5.7z', T.ink, T.ink, 1.05, 'round');
  S.fillStrokePath(ctx, 'M8.4 18.7c0-2.1.6-3.5 1.5-4.8h4.2c.9 1.3 1.5 2.7 1.5 4.8z', T.ink, T.ink, 1.05, 'round');
  /* 底座：App 为 rect x6.1 y18.7 w11.8 h2.5 rx1.25，圆角抵半高，等同一个胶囊 */
  S.fillPath(ctx, 'M7.35 18.7H16.65A1.25 1.25 0 0 1 16.65 21.2H7.35A1.25 1.25 0 0 1 7.35 18.7Z', T.ink);
  ctx.restore();
}

const DRAW = {
  gomoku: gomoku,
  reversi: reversi,
  go: go,
  xiangqi: xiangqi,
  chess: chess
};

/* 在 (x, y) 处画 size×size 的图标，坐标系 48 */
function draw(ctx, id, x, y, size, T) {
  const fn = DRAW[id];
  if (!fn) return;
  const s = size / 48;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  fn(ctx, T);
  ctx.restore();
}

module.exports = { draw: draw };
