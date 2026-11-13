/* 弈境 · 首页（小游戏 Canvas 屏）
   由原 pages/home/*（WXML + WXSS）改写：没有 DOM，布局与样式全部用 Canvas 画。
   尺寸基准沿用 rpx：u = 屏宽 / 750，原 76rpx 即 76 * u 像素。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');

const GAMES = [
  { id: 'gomoku', name: '五子棋', en: 'GOMOKU', desc: '十五路 · 先连五者胜', glyph: '五', ready: true },
  { id: 'go', name: '围棋', en: 'GO', desc: '十三路 · 中国规则数子', glyph: '围', ready: false },
  { id: 'xiangqi', name: '中国象棋', en: 'XIANGQI', desc: '楚河汉界 · 将帅对垒', glyph: '帥', ready: false },
  { id: 'chess', name: '国际象棋', en: 'CHESS', desc: '八八格 · 王车易位', glyph: '♞', ready: false },
  { id: 'reversi', name: '黑白棋', en: 'REVERSI', desc: '八八格 · 翻子定局', glyph: '◐', ready: false }
];

/* 触摸命中区，draw 时重建 */
let hits = [];

function draw(ctx, W, H) {
  const u = W / 750;
  hits = [];

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);

  /* ---------- 标题 ---------- */
  const padX = 36 * u;
  const titleSize = 76 * u;
  const titleBase = 44 * u + titleSize * 0.82;
  ctx.font = T.serif(titleSize, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '弈境', padX, titleBase, 16 * u, 'left');

  /* ---------- 副标题 ---------- */
  const subSize = 24 * u;
  const subBase = titleBase + 14 * u + subSize * 0.82;
  ctx.font = T.serif(subSize, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '方寸之间 · 自有天地', padX, subBase, 6 * u, 'left');

  /* ---------- 分组标题 ---------- */
  const secSize = 22 * u;
  const secBase = subBase + 56 * u + secSize * 0.82;
  ctx.font = T.sans(secSize, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '选择棋局', padX + 4 * u, secBase, 8 * u, 'left');

  /* ---------- 棋种卡片 ---------- */
  const listTop = secBase + 24 * u;
  const cardX = padX;
  const cardW = W - padX * 2;
  const cardH = 156 * u;
  const gap = 18 * u;

  /* 屏太矮时压缩卡片与间距，保证五张卡不压到落款 */
  const footerH = 92 * u;
  const needH = cardH * GAMES.length + gap * (GAMES.length - 1);
  const avail = H - listTop - footerH;
  const k = needH > avail ? Math.max(0.78, avail / needH) : 1;
  const cH = cardH * k;
  const cGap = gap * k;
  const iconS = 108 * u * k;

  for (let i = 0; i < GAMES.length; i++) {
    const g = GAMES[i];
    const cy = listTop + i * (cH + cGap);

    ctx.globalAlpha = g.ready ? 1 : 0.45;

    UI.withShadow(ctx, 'rgba(0,0,0,.07)', 18 * u, 6 * u, function () {
      UI.fillRoundRect(ctx, cardX, cy, cardW, cH, 36 * u, T.card);
    });

    /* 字形图标底 */
    const iconX = cardX + 26 * u;
    const iconY = cy + (cH - iconS) * 0.5;
    UI.fillRoundRect(ctx, iconX, iconY, iconS, iconS, 30 * u * k, T.paper);
    ctx.font = T.serif(52 * u * k, 400);
    ctx.fillStyle = T.ink;
    ctx.textAlign = 'center';
    ctx.fillText(g.glyph, iconX + iconS * 0.5, iconY + iconS * 0.5 + 52 * u * k * 0.36);
    ctx.textAlign = 'left';

    /* 名称 / 英名 / 说明 */
    const mx = iconX + iconS + 26 * u;
    const nameBase = cy + cH * 0.5 - 6 * u;
    ctx.font = T.serif(32 * u, 700);
    ctx.fillStyle = T.ink;
    ctx.fillText(g.name, mx, nameBase);
    const nameW = ctx.measureText(g.name).width;

    ctx.font = T.serif(18 * u, 400);
    ctx.fillStyle = T.ink2;
    ctx.fillText(g.en, mx + nameW + 10 * u, nameBase - 2 * u);

    ctx.font = T.sans(22 * u, 400);
    ctx.fillStyle = T.ink2;
    ctx.fillText(g.desc, mx, nameBase + 30 * u);

    /* 右侧指示 */
    ctx.font = g.ready ? T.sans(30 * u, 400) : T.sans(22 * u, 400);
    ctx.fillStyle = T.chev;
    ctx.textAlign = 'right';
    ctx.fillText(g.ready ? '›' : '待迁移', cardX + cardW - 26 * u, cy + cH * 0.5 + 9 * u);
    ctx.textAlign = 'left';

    ctx.globalAlpha = 1;
    hits.push({ x: cardX, y: cy, w: cardW, h: cH, id: g.id, ready: g.ready });
  }

  /* ---------- 落款 ---------- */
  const footBase = H - 46 * u;
  ctx.globalAlpha = 0.75;
  ctx.font = T.serif(24 * u, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '闲敲棋子落灯花', W * 0.5, footBase, 8 * u, 'center');

  ctx.globalAlpha = 0.5;
  ctx.font = T.sans(18 * u, 400);
  ctx.fillStyle = T.ink2;
  ctx.textAlign = 'center';
  ctx.fillText('Version 0.2.0 小游戏版', W * 0.5, footBase + 26 * u);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
}

function onTap(x, y, app) {
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
      if (!h.ready) {
        app.toast('该棋种迁移中');
        return true;
      }
      app.openGame(h.id);
      return true;
    }
  }
  return false;
}

module.exports = {
  draw: draw,
  onTap: onTap
};
