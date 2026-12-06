/* 弈境 · 难度页（小游戏 Canvas 屏）
   对自 App 版 shell.js renderLevels + .level-hero / .lrow / .lval / .dots。
   五档名称与说明逐字照抄，档位汉印走 core/page.js 的 LEVEL_SEAL。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const P = require('../core/page.js');
const Store = require('../core/store.js');
const Sound = require('../core/sound.js');
const Persona = require('../engine/persona.js');
const Games = require('../core/games.js');
const Weave = require('../core/weave.js');

const PADX = 18;
const ROW_H = 89;
const ROW_GAP = 12;

const LEVELS = [
  { n: 1, name: '入微', desc: '初窥门径 · 随意落子' },
  { n: 2, name: '求索', desc: '路漫漫兮 · 上下求索' },
  { n: 3, name: '登临', desc: '登堂入室 · 渐窥堂奥' },
  { n: 4, name: '观游', desc: '胸有丘壑 · 游刃有余' },
  { n: 5, name: '大乘', desc: '天人入化 · 落子无痕' }
];

function Levels(app, gameId) {
  this.app = app;
  this.gameId = gameId;
  this.scroll = 0;
  this.hits = [];
  this.born = Date.now();      /* 入场动效起点：五档逐个错峰浮起 */
}

/* 入场未结束时保持逐帧重绘 */
Levels.prototype.animating = function () {
  return UI.rising(this.born, LEVELS.length);
};

Levels.prototype.layout = function (W, H, safeTop, safeBottom) {
  const headBottom = P.headBottom(W, safeTop || 0);
  /* 副题块（14 顶距 + 18.2 行高），其下再排用户落款与五档 */
  const subBottom = headBottom + 14 + 18.2;
  const whoY = subBottom + 26;                 /* 落款基线：距副题底 16 起，行高 20 */
  /* 落款之上 16、之下 22，与执子页同尺 */
  const listTop = subBottom + (Store.active() ? 54 : 30);
  const rows = LEVELS.map(function (lv, i) {
    return { lv: lv, y: listTop + i * (ROW_H + ROW_GAP), h: ROW_H };
  });
  const listEnd = listTop + LEVELS.length * (ROW_H + ROW_GAP);
  /* 落款贴底，同 .home-foot 的 margin-top:auto */
  const foot = P.footPin(listEnd, H, safeBottom, {});
  const contentH = foot.bottom;
  return {
    W: W, H: H, headBottom: headBottom, heroTop: headBottom,
    whoY: whoY, listTop: listTop, rows: rows, contentH: contentH, foot: foot,
    maxScroll: Math.max(0, contentH + (safeBottom || 0) - H)
  };
};

Levels.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
  const L = this.layout(W, H, safeTop || 0, safeBottom || 0);
  this.L = L;
  this.hits = [];

  if (this.scroll > L.maxScroll) this.scroll = L.maxScroll;
  if (this.scroll < 0) this.scroll = 0;

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);
  Weave.draw(ctx, W, H, T.id);

  const meta = Games.meta(this.gameId) || { name: '对局', en: '' };
  const hd = P.head(ctx, W, safeTop || 0, {
    title: meta.name, en: meta.en,
    btns: [{ type: 'persona', on: Persona.isOn() }, { type: 'snd', off: Sound.isMuted() }]
  });
  this.hits.push({ type: 'back', fixed: true, x: hd.backRect.x, y: hd.backRect.y, w: hd.backRect.w, h: hd.backRect.h, pk: 'back' });
  for (let i = 0; i < hd.btns.length; i++) {
    const b2 = hd.btns[i];
    this.hits.push({ type: b2.type, fixed: true, x: b2.x, y: b2.y, w: b2.w, h: b2.h, pk: b2.pk });
  }

  /* ---- hero：选 择 对 手 的 境 界（固定，不随列表滚动） ---- */
  const hy = L.heroTop + 14;
  ctx.font = T.serif(13, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '选 择 对 手 的 境 界', W * 0.5, P.baseline(hy, 13), 3, 'center');

  /* ---- 用户落款 ---- */
  const uid = Store.active();
  const u = uid ? Store.find(uid) : null;
  if (u) P.who(ctx, W * 0.5, L.whoY, Store.short(u.name));

  ctx.save();
  /* 只滚列表：hero 固定，滚到底也不会钻到页头字上 */
  ctx.beginPath();
  ctx.rect(0, L.listTop - 12, W, H - L.listTop + 12);
  ctx.clip();
  ctx.translate(0, -this.scroll);

  /* ---- 五档：逐个错峰 55ms 浮起 ---- */
  for (let i = 0; i < L.rows.length; i++) {
    const r = UI.rise(this.born, i);
    /* 透明也照画：命中区先登记好，动效期间点下去也有反应 */
    ctx.save();
    ctx.globalAlpha *= r.a;
    ctx.translate(0, r.dy);
    this._row(ctx, W, L.rows[i]);
    ctx.restore();
  }

  /* ---- 页脚：正常屏钉在屏底，不随列表滚；矮屏会压住档位时改为随列表滚 ---- */
  ctx.restore();

  ctx.save();
  /* 落款：装得下就钉在屏底；若钉住会压到最后几档（矮屏），则随列表一起滚动 */
  const pinShift = Math.min(0, H - L.contentH) - 3;
  const lastRow = L.rows.length ? L.rows[L.rows.length - 1] : null;
  const lastBottom = lastRow ? lastRow.y + lastRow.h : 0;
  const cover = L.foot.lineTop + pinShift < lastBottom + 8;
  ctx.translate(0, cover ? -this.scroll : pinShift);
  P.foot(ctx, W, L.foot.lineTop, {
    poem: '棋 境 无 涯 · 拾 级 而 上',
    sealTop: L.foot.sealTop, verY: L.foot.verTop
  });
  ctx.restore();
};

Levels.prototype._row = function (ctx, W, r) {
  const x = PADX, w = W - PADX * 2, y = r.y, h = r.h;
  const lv = r.lv;
  const key = 'level:' + lv.n;
  const gameId = this.gameId;      /* 闭包内 this 会丢，先取出来 */

  /* App 版 `.lrow:active{transform:scale(.978)}` */
  UI.press.around(ctx, key, x + w * 0.5, y + h * 0.5, 0.978, function () {
  P.cardRow(ctx, x, y, w, h, {});

  /* 名称 21/700 字距 2.5 */
  ctx.font = T.serif(21, 700);
  ctx.fillStyle = T.ink;
  const nw = UI.drawSpacedText(ctx, lv.name, x + 20, P.baseline(y + 19, 21), 2.5, 'left');

  /* 战绩金标：gold-tint 底 + gold 字，padding 1 8，radius 8 */
  const rec = Store.levelLabel(gameId, lv.n);
  if (rec) {
    ctx.font = T.sans(11.5, 600);
    const rw = UI.measureSpaced(ctx, rec, 0.4);
    const bx = x + 20 + nw + 10;
    UI.fillRoundRect(ctx, bx, y + 19 + 5, rw + 16, 18, 8, T.goldTint);
    ctx.fillStyle = T.gold;
    UI.drawSpacedText(ctx, rec, bx + 8, y + 19 + 18, 0.4, 'left');
  }

  /* 说明 12 ink2 字距 .8 */
  ctx.font = T.sans(12, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, lv.desc, x + 20, P.baseline(y + 19 + 29.4 + 5, 12), 0.8, 'left');

  /* 右侧：汉印 36 + 圆点 5 颗 */
  const sealX = x + w - 20 - 36 - 13 - (5 * 6 + 4 * 5);
  P.levelSeal(ctx, sealX + 18, y + h * 0.5, lv.n, 36);
  P.levelDots(ctx, sealX + 36 + 13, y + h * 0.5, lv.n);
  });

  this.hits.push({ type: 'level', x: x, y: y, w: w, h: h, n: lv.n, pk: key });
};

Levels.prototype.pressAt = function (x, y) {
  return UI.press.pick(this.hits, x, y, this.scroll);
};

Levels.prototype.onTap = function (x, y) {
  const sy = y + this.scroll;
  for (let i = 0; i < this.hits.length; i++) {
    const h = this.hits[i];
    const py = h.fixed ? y : sy;      /* 页头不随列表滚动 */
    if (x < h.x || x > h.x + h.w || py < h.y || py > h.y + h.h) continue;
    if (h.type === 'back') { this.app.back(); return; }
    if (h.type === 'snd') { Sound.toggleWith(this.app); this.app.invalidate(); return; }
    if (h.type === 'persona') { P.togglePersona(this.app); return; }
    if (h.type === 'level') { this.app.openSortition(this.gameId, h.n); return; }
  }
};

Levels.prototype.onDrag = function (dy) {
  this.scroll = UI.clamp(this.scroll - dy, 0, this.L ? this.L.maxScroll : 0);
  this.app.invalidate();
};

module.exports = Levels;
