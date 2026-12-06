/* 弈境 · 执子页（小游戏 Canvas 屏）
   对自 App 版 shell.js renderSortition + .side-hero / .srow / .smeta / .side-foot。
   功能等同「抽签定先后手」：点一方即以该执子开局，先后手由各棋规则决定。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const P = require('../core/page.js');
const Store = require('../core/store.js');
const Games = require('../core/games.js');
const Sound = require('../core/sound.js');
const Persona = require('../engine/persona.js');
const Confirm = require('../core/confirm.js');
const Weave = require('../core/weave.js');

const PADX = 18;
const ROW_H = 92;
const ROW_GAP = 12;

const LEVEL_NAMES = ['入微', '求索', '登临', '观游', '大乘'];

function Sortition(app, gameId, levelN) {
  this.app = app;
  this.gameId = gameId;
  this.levelN = levelN | 0 || 3;
  this.scroll = 0;
  this.hits = [];
  this.confirm = new Confirm();
  this.born = Date.now();      /* 入场动效起点：两方行逐个错峰浮起 */
}

/* 入场未结束时保持逐帧重绘 */
Sortition.prototype.animating = function () {
  return UI.rising(this.born, 3);
};

Sortition.prototype.layout = function (W, H, safeTop, safeBottom) {
  const headBottom = P.headBottom(W, safeTop || 0);
  /* 大标题 24 顶距 + 33 行高，副题再 12 起、17.5 行高 */
  const subBottom = headBottom + 24 + 33 + 12 + 17.5;
  const whoY = subBottom + 26;                 /* 与难度页同一尺：上 16、行高 20 */
  const listTop = subBottom + (Store.active() ? 54 : 30);
  const sides = Games.sides(this.gameId);
  const rows = sides.map(function (s, i) {
    return { s: s, y: listTop + i * (ROW_H + ROW_GAP), h: ROW_H };
  });
  /* 页脚整块（归返钮 + 诗句 + 印 + 版本行）按 .side-foot 的 margin-top:auto 贴底 */
  const listEnd = listTop + sides.length * (ROW_H + ROW_GAP);
  const foot = P.sidePin(listEnd, H, safeBottom, {});
  return {
    W: W, H: H, headBottom: headBottom, whoY: whoY, listTop: listTop,
    rows: rows, foot: foot, footTop: foot.btnTop,
    contentH: foot.bottom, maxScroll: Math.max(0, foot.bottom + (safeBottom || 0) - H)
  };
};

Sortition.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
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
    title: meta.name,
    pill: LEVEL_NAMES[this.levelN - 1] + '境',
    btns: [{ type: 'persona', on: Persona.isOn() }, { type: 'snd', off: Sound.isMuted() }]
  });
  this.hits.push({ type: 'back', fixed: true, x: hd.backRect.x, y: hd.backRect.y, w: hd.backRect.w, h: hd.backRect.h, pk: 'back' });
  for (let i = 0; i < hd.btns.length; i++) {
    const b2 = hd.btns[i];
    this.hits.push({ type: b2.type, fixed: true, x: b2.x, y: b2.y, w: b2.w, h: b2.h, pk: b2.pk });
  }

  /* 矮屏内容超一屏：整块随滚动上移，裁剪到页头以下，免得压到固定页头 */
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, L.headBottom, W, H - L.headBottom);
  ctx.clip();
  ctx.translate(0, -this.scroll);

  /* ---- hero ---- */
  const qy = L.headBottom + 24;
  ctx.font = T.title(23, 400);
  ctx.fillStyle = T.ink;
  ctx.strokeStyle = T.ink;
  ctx.lineWidth = T.STAKE * 0.6;
  UI.drawSpacedText(ctx, '人 生 如 棋', W * 0.5, P.baseline(qy, 23), 7, 'center');

  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '棋 局 如 世 局 · 落 子 即 抉 择', W * 0.5, P.baseline(qy + 33 + 12, 12.5), 2.5, 'center');

  const uid = Store.active();
  const u = uid ? Store.find(uid) : null;
  if (u) P.who(ctx, W * 0.5, L.whoY, Store.short(u.name));

  /* ---- 两方或多方：逐个错峰浮起（App 版 srow 的 delay 为 i*60） ---- */
  for (let i = 0; i < L.rows.length; i++) {
    const rise = UI.rise(this.born, i);
    /* 透明也照画：命中区先登记好，动效期间点下去也有反应 */
    ctx.save();
    ctx.globalAlpha *= rise.a;
    ctx.translate(0, rise.dy);
    this._row(ctx, W, L.rows[i]);
    ctx.restore();
  }

  /* ---- 页脚：归返大厅 + 诗句 + 作者印 + 版本行 ---- */
  const BX = W * 0.5;
  P.homeBtn(ctx, BX, L.footTop + 23);
  this.hits.push({ type: 'home', x: BX - 23, y: L.footTop, w: 46, h: 46, pk: 'homebtn' });

  /* 圆钮下 18px 起诗句，再往下由公共页脚接作者印与版本 */
  P.foot(ctx, W, L.foot.lineTop, {
    poem: '棋 分 二 色 · 各 据 一 方',
    sealTop: L.foot.sealTop, verY: L.foot.verTop
  });

  ctx.restore();

  this.confirm.draw(ctx, W, H);
};

Sortition.prototype._row = function (ctx, W, r) {
  const x = PADX, w = W - PADX * 2, y = r.y, h = r.h;
  const key = 'side:' + r.s.id;
  const gameId = this.gameId, levelN = this.levelN;   /* 闭包内 this 会丢 */

  /* App 版 `.srow:active{transform:scale(.978)}` */
  UI.press.around(ctx, key, x + w * 0.5, y + h * 0.5, 0.978, function () {
  P.cardRow(ctx, x, y, w, h, {});

  /* 棋子牌 42 */
  const bx = x + 20 + 21;
  P.badge(ctx, bx, y + h * 0.5, 42, Games.badgeOf(gameId, r.s.id));

  /* 名字 + 说明 */
  const tx = x + 20 + 42 + 16;
  ctx.font = T.serif(20, 700);
  ctx.fillStyle = T.ink;
  const nw = UI.drawSpacedText(ctx, r.s.name, tx, P.baseline(y + 20, 20), 2.5, 'left');

  ctx.font = T.sans(12.5, 400);
  ctx.fillStyle = T.ink2;
  const sy = P.baseline(y + 20 + 28 + 5, 12.5);
  const dw = UI.drawSpacedText(ctx, r.s.desc, tx, sy, 0.6, 'left');

  /* 战绩：金色，前置细分隔线 */
  const rec = Store.label(gameId, r.s.id, levelN);
  if (rec) {
    ctx.font = T.sans(11.5, 400);
    const rw = UI.measureSpaced(ctx, rec, 0.3);
    const rx = tx + dw + 9;
    ctx.fillStyle = T.line;
    ctx.fillRect(rx, sy - 11, 1, 14);
    ctx.fillStyle = T.gold;
    UI.drawSpacedText(ctx, rec, rx + 9, sy, 0.3, 'left');
  }

  P.chevron(ctx, x + w - 20 - 16, y + h * 0.5 - 8, T.ink2);
  });

  this.hits.push({ type: 'side', x: x, y: y, w: w, h: h, side: r.s.id, pk: key });
};

Sortition.prototype.pressAt = function (x, y) {
  if (this.confirm.on()) return null;      /* 浮层压着时不让底层块起反应 */
  return UI.press.pick(this.hits, x, y, this.scroll || 0);
};

Sortition.prototype.onTap = function (x, y) {
  /* 确认浮层压在最上层，先吃这一层 */
  if (this.confirm.on()) { this.confirm.tap(x, y); this.app.invalidate(); return; }
  const sy = y + this.scroll;
  for (let i = 0; i < this.hits.length; i++) {
    const h = this.hits[i];
    const py = h.fixed ? y : sy;      /* 页头不随列表滚动 */
    if (x < h.x || x > h.x + h.w || py < h.y || py > h.y + h.h) continue;
    if (h.type === 'back') { this.app.back(); return; }
    if (h.type === 'snd') { Sound.toggleWith(this.app); this.app.invalidate(); return; }
    if (h.type === 'persona') { P.togglePersona(this.app); return; }
    if (h.type === 'home') {
      /* 同 App 版：归返大厅先问一句，免得误触丢掉选好的档位与执子 */
      const self = this;
      this.confirm.open({
        title: '离开执子',
        msg: '正在选择执子，确认要归返大厅？',
        okText: '确认',
        cancelText: '取消',
        onOk: function () { self.app.home(); }
      });
      this.app.invalidate();
      return;
    }
    if (h.type === 'side') { this.app.openPlay(this.gameId, this.levelN, h.side); return; }
  }
};

Sortition.prototype.onDrag = function (dy) {
  this.scroll = UI.clamp(this.scroll - dy, 0, this.L ? this.L.maxScroll : 0);
  this.app.invalidate();
};

module.exports = Sortition;
