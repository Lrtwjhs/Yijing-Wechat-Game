/* 弈境 · 复盘
   入口在用户页的账号行（「复盘」小钮），只列该账号自己的对局。
   两种形态同屏切换：
     · 列表：最近百局，新在前，一行一局；
     · 细看：棋面 + 第 N/M 手 + 倍速条 + 上一手 / 播放 / 下一手。
   倍速八档（0.75×~8×），基准 700ms 一手，播放中改倍速会立刻按新节奏续播。

   回放不重演着法，而是直接把终局前逐手抓的引擎快照 restore 回棋盘 ——
   五种棋的着法编码各不相同，快照才是各引擎自己的口径。restore 时把
   turn 一律强制成「玩家回合」，免得国际象棋/中国象棋在 restore 里自动
   让 AI 走一手（loadState 里 `if (turn === AI_C) aiPlay()`）。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const P = require('../core/page.js');
const Store = require('../core/store.js');
const Replay = require('../core/replay.js');
const MOD = require('../core/games.js');
const Rank = require('../engine/rank.js');
const Weave = require('../core/weave.js');

const PADX = 18;
const ROW_H = 74;
const ROW_GAP = 10;
const VERDICT = { win: '胜', draw: '和', lose: '负' };

/* 播放倍速：基准 700ms 一手 */
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2, 4, 8];
const BASE_MS = 700;
const SPD_H = 24;
const SPD_GAP = 4;

function pad2(n) { return n < 10 ? '0' + n : String(n); }

function stamp(ts) {
  const d = new Date(ts || 0);
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function durText(sec) {
  const s = Math.max(0, sec | 0);
  const m = Math.floor(s / 60);
  return m > 0 ? (m + ' 分 ' + (s % 60) + ' 秒') : (s + ' 秒');
}

/* 一行内分段着色：先按各自字体量宽、整行居中，再逐段画。
   parts: { t: 文本, f: 字体, c: 颜色, g: 字距, sp: 段后额外留白 } */
function segs(ctx, parts, cx, y) {
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p.t) continue;
    ctx.font = p.f;
    total += UI.measureSpaced(ctx, p.t, p.g == null ? 1 : p.g) + (p.sp || 0);
  }
  let x = cx - total * 0.5;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p.t) continue;
    ctx.font = p.f;
    ctx.fillStyle = p.c;
    x += UI.drawSpacedText(ctx, p.t, x, y, p.g == null ? 1 : p.g, 'left') + (p.sp || 0);
  }
}

/* 引擎只需要这些：思考/音效/存档等一律空操作，回放不产生副作用 */
function silentCtx(sideId) {
  return {
    level: 5, levelN: 5, side: sideId, sideName: '',
    mood: { m: 0, s: null, still: 0, play: 2 },
    thinking: function () {},
    status: function () {},
    tap: function () {},
    save: function () {},
    note: function () {},
    vibrate: function () {},
    newGame: function () {},
    confirm: function () {},
    gameOver: function () {},
    lockOffer: function () {},
    lockLeave: function () {}
  };
}

function Review(app, uid) {
  this.app = app;
  this.uid = uid;
  this.rows = Replay.list(uid);
  this.idx = -1;          /* -1 = 列表态；>=0 = 细看态，指向 this.rows */
  this.step = 0;
  this.speed = 1;         /* SPEEDS 下标，默认 1× */
  this.playing = false;
  this.timer = null;
  this.engine = null;
  this.scroll = 0;
  this.born = Date.now();
  this.hits = [];
}

Review.prototype.animating = function () {
  return this.idx < 0 && UI.rising(this.born, this.rows.length + 1);
};

Review.prototype.layout = function (W, H, safeTop, safeBottom) {
  const head = { bottom: P.headBottom(W, safeTop || 0) };
  const rows = [];
  let cy = head.bottom + 14;
  for (let i = 0; i < this.rows.length; i++) {
    rows.push({ y: cy, h: ROW_H });
    cy += ROW_H + ROW_GAP;
  }
  const foot = P.footPin(cy, H, safeBottom, {});
  const maxScroll = Math.max(0, foot.bottom + (safeBottom || 0) - H);
  return { W: W, H: H, head: head, rows: rows, foot: foot, maxScroll: maxScroll };
};

Review.prototype._open = function (i) {
  this.idx = i;
  this.step = 0;
  this.playing = false;
  this._build();
  this.app.invalidate();
};

Review.prototype._build = function () {
  this._teardown();
  const rec = this.rows[this.idx];
  if (!rec) return;
  const mod = MOD.mod(rec.game);
  if (!mod) return;
  const sides = mod.sides || [];
  try {
    this.engine = mod.create({
      ctx: silentCtx(sides[0] ? sides[0].id : 'black'),
      invalidate: function () {}
    });
  } catch (e) {
    this.engine = null;
    return;
  }
  this._apply(0);
};

Review.prototype._apply = function (k) {
  const rec = this.rows[this.idx];
  if (!rec || !this.engine) return;
  const st = Replay.unpack(rec.steps[k] || rec.steps[0] || {});
  /* 强制玩家回合：国际象棋 / 中国象棋的 loadState 会在 AI 回合自动走一手 */
  if (typeof st.turn === 'number') st.turn = 1;
  try { this.engine.restore(st); } catch (e) {}
};

Review.prototype._teardown = function () {
  this._stop();
  if (this.engine && this.engine.destroy) {
    try { this.engine.destroy(); } catch (e) {}
  }
  this.engine = null;
};

Review.prototype._stop = function () {
  this.playing = false;
  if (this.timer) { clearInterval(this.timer); this.timer = null; }
};

/* 一手间隔：倍速只改节奏，不改总步数 */
Review.prototype._every = function () {
  return Math.round(BASE_MS / SPEEDS[this.speed]);
};

Review.prototype._play = function () {
  if (this.playing) { this._stop(); this.app.invalidate(); return; }
  const rec = this.rows[this.idx];
  if (!rec || this.step >= rec.steps.length - 1) return;
  this._start();
  this.app.invalidate();
};

Review.prototype._start = function () {
  const self = this;
  this._stop();
  this.playing = true;
  this.timer = setInterval(function () {
    if (self.step >= self.rows[self.idx].steps.length - 1) { self._stop(); self.app.invalidate(); return; }
    self.step++;
    self._apply(self.step);
    self.app.invalidate();
  }, this._every());
};

/* 换倍速：播放中就按新节奏重起计时，不中断播放状态 */
Review.prototype._setSpeed = function (i) {
  const n = Math.max(0, Math.min(SPEEDS.length - 1, i | 0));
  if (n === this.speed) return;
  this.speed = n;
  if (this.playing) this._start();
  this.app.invalidate();
};

Review.prototype._step = function (d) {
  const rec = this.rows[this.idx];
  if (!rec) return;
  this._stop();
  this.step = Math.max(0, Math.min(rec.steps.length - 1, this.step + d));
  this._apply(this.step);
  this.app.invalidate();
};

Review.prototype._back = function () {
  this._teardown();
  this.idx = -1;
  this.app.invalidate();
};

Review.prototype.destroy = function () {
  this._teardown();
};

/* ---------- 绘制 ---------- */
Review.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
  const L = this.layout(W, H, safeTop || 0, safeBottom || 0);
  this.L = L;
  this.hits = [];

  if (this.scroll > L.maxScroll) this.scroll = L.maxScroll;
  if (this.scroll < 0) this.scroll = 0;

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);
  Weave.draw(ctx, W, H, T.id);

  if (this.idx >= 0) this._drawOne(ctx, W, H, safeTop || 0, safeBottom || 0);
  else this._drawList(ctx, W, H, safeTop || 0, safeBottom || 0);

  /* 通用落款两态都有；细看态用钉底的坐标，与 _drawOne 的让位算法同一口径 */
  const f = this.idx >= 0 ? P.footPin(0, H, safeBottom || 0, {}) : L.foot;
  P.foot(ctx, W, f.lineTop, { sealTop: f.sealTop, verY: f.verTop });
};

Review.prototype._head = function (ctx, W, safeTop, title) {
  const hd = P.head(ctx, W, safeTop, { title: title, en: 'REVIEW' });
  this.hits.push({ type: 'back', fixed: true, x: hd.backRect.x, y: hd.backRect.y, w: hd.backRect.w, h: hd.backRect.h, pk: 'back' });
};

Review.prototype._drawList = function (ctx, W, H, safeTop) {
  this._head(ctx, W, safeTop, '复 盘');

  ctx.save();
  ctx.translate(0, -this.scroll);

  if (!this.rows.length) {
    ctx.font = T.serif(15, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, '尚无对局记录', W * 0.5, this.L.head.bottom + 120, 4, 'center');
    ctx.font = T.sans(11, 400);
    ctx.globalAlpha = 0.7;
    UI.drawSpacedText(ctx, '终局之后 · 每一手都可回看', W * 0.5, this.L.head.bottom + 148, 2, 'center');
    ctx.globalAlpha = 1;
    ctx.restore();
    return;
  }

  for (let i = 0; i < this.rows.length; i++) {
    const r = this.L.rows[i];
    const rec = this.rows[i];
    const rise = UI.rise(this.born, i);
    ctx.save();
    ctx.globalAlpha *= rise.a;
    ctx.translate(0, rise.dy);

    const x = PADX, w = W - PADX * 2;
    P.cardRow(ctx, x, r.y, w, r.h, { leftBar: T.accent });

    const meta = MOD.meta(rec.game) || { name: '对局' };
    ctx.font = T.kai(20, 400);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, meta.name, x + 22, P.baseline(r.y + 16, 20), 2, 'left');

    ctx.font = T.sans(11, 400);
    ctx.fillStyle = T.ink2;
    const line = (VERDICT[rec.res] || '—') + ' · ' + (rec.n | 0) + ' 手 · ' + durText(rec.dur);
    UI.drawSpacedText(ctx, line, x + 22, P.baseline(r.y + 16 + 27 + 4, 11), 0.8, 'left');

    ctx.textAlign = 'right';
    ctx.font = T.sans(10, 400);
    ctx.fillStyle = T.ink2;
    ctx.fillText(stamp(rec.ts), x + w - 20, P.baseline(r.y + 16, 10));
    ctx.font = T.serif(13, 400);
    ctx.fillStyle = T.accent;
    ctx.fillText(Rank.nameOf(rec.lv) + '境', x + w - 20, P.baseline(r.y + 18 + 22, 13));
    ctx.textAlign = 'left';

    this.hits.push({ type: 'row', i: i, x: x, y: r.y, w: w, h: r.h });
    ctx.restore();
  }
  ctx.restore();
};

Review.prototype._drawOne = function (ctx, W, H, safeTop, safeBottom) {
  const rec = this.rows[this.idx];
  if (!rec) { this._back(); return; }
  const meta = MOD.meta(rec.game) || { name: '对局' };
  /* 题名点明这是回放，棋种跟在后面；与列表的「复 盘」同一个页头口径 */
  this._head(ctx, W, safeTop, '回 放 · ' + meta.name);

  const padX = 16;
  const headBottom = P.headBottom(W, safeTop);
  const infoH = 56;          /* 信息带：两行字上下各留 9.4，光学居中 */
  const infoGap = 10;        /* 信息带 → 棋面 */
  const spdGap = 12;         /* 棋面 → 倍速条 */
  const ctrlGap = 8;         /* 倍速条 → 控制条 */
  const ctrlH = 44;
  /* 底部通用落款（诗句 + 作者印 + 版本行）在细看页也要有 */
  const foot = P.footPin(0, H, safeBottom || 0, {});
  const regionTop = headBottom + 2;
  const regionBottom = foot.lineTop - 16;
  const mod = MOD.mod(rec.game);
  const vb = mod && mod.vb;
  const k = vb ? vb.h / vb.w : ((mod && mod.rows) || 8) / ((mod && mod.cols) || 8);
  /* 棋面按宽度撑满，剩下的竖向余量让「信息行 + 棋面 + 倍速条 + 控制条」
     整块在页头与落款之间居中；先前信息行贴页头、控制条贴落款，两头留白
     一大一小，看着就散 */
  const roomH = Math.max(0, regionBottom - regionTop - infoH - infoGap - SPD_H - spdGap - ctrlGap - ctrlH);
  let bw = Math.min(W - padX * 2, roomH / k);
  bw = Math.max(140, bw);
  const bh = bw * k;
  const blockH = infoH + infoGap + bh + spdGap + SPD_H + ctrlGap + ctrlH;
  const top = regionTop + Math.max(0, (regionBottom - regionTop - blockH) * 0.5);
  /* 两条基线的落点：上行 18px（墨高约 15.8）、下行 12px（墨高约 13.4），
     整组墨高 37.2；带高 56，余量 18.8 均分 → 上边 9.4、下边 9.4 */
  const infoTop = top + 25;
  const infoBase2 = top + 45;
  const bx = (W - bw) * 0.5;
  const by = top + infoH + infoGap;

  if (this.engine) this.engine.draw(ctx, { x: bx, y: by, w: bw, h: bh });

  /* 信息区两行：
     上行——胜负（胜青 / 和赭 / 负朱，都取主题现成色）+ 境界（墨）；
     下行——第 N/M 手（灰）+ 用时（赭）。 */
  const total = rec.steps.length;
  const vWord = VERDICT[rec.res] || '—';
  const vColor = rec.res === 'win' ? T.jade : (rec.res === 'draw' ? T.gold : T.accent);
  /* 字号按 Material 的三级层次取：主信息 18（Title）、次信息 13（Subtitle）、
     辅助信息 12（Label）；行距 20、字距 0.5/1.5，整组左右居中 */
  segs(ctx, [
    { t: vWord, f: T.serif(18, 600), c: vColor, g: 0.5 },
    { t: '·', f: T.serif(12, 400), c: T.ink2, g: 0, sp: 8 },
    { t: Rank.nameOf(rec.lv) + '境', f: T.serif(13, 500), c: T.ink, g: 1.5 }
  ], W * 0.5, infoTop);
  segs(ctx, [
    { t: '第 ' + (this.step + 1) + ' / ' + total + ' 手', f: T.sans(12, 500), c: T.ink2, g: 0.4, sp: 6 },
    { t: '·', f: T.sans(12, 400), c: T.ink2, g: 0, sp: 6 },
    { t: rec.dur ? durText(rec.dur) : '', f: T.sans(12, 500), c: T.gold, g: 0.4 }
  ], W * 0.5, infoBase2);

  /* 倍速条：八档一行，选中档实心朱边、其余描边 */
  const sy = by + bh + spdGap;
  const totalW = W - padX * 2;
  const cwS = (totalW - SPD_GAP * (SPEEDS.length - 1)) / SPEEDS.length;
  for (let i = 0; i < SPEEDS.length; i++) {
    const x = padX + i * (cwS + SPD_GAP);
    const on = i === this.speed;
    UI.fillRoundRect(ctx, x, sy, cwS, SPD_H, SPD_H * 0.5, on ? T.accentSoft : T.paper);
    UI.strokeRoundRect(ctx, x, sy, cwS, SPD_H, SPD_H * 0.5, on ? T.accentLine : T.line, 1);
    ctx.font = T.sans(10, on ? 600 : 400);
    ctx.fillStyle = on ? T.accent : T.ink2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(SPEEDS[i] + '×', x + cwS * 0.5, sy + SPD_H * 0.5 + 0.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    this.hits.push({ type: 'spd', i: i, x: x, y: sy, w: cwS, h: SPD_H, pk: 'sp' + i });
  }

  /* 控制条：上一手 / 播放 / 下一手 */
  const cy = sy + SPD_H + ctrlGap;
  const bw2 = (W - padX * 2 - 20) / 3;
  const labels = ['上一手', this.playing ? '暂停' : '播放', '下一手'];
  for (let i = 0; i < 3; i++) {
    const x = padX + i * (bw2 + 10);
    UI.fillRoundRect(ctx, x, cy, bw2, ctrlH, ctrlH * 0.5, T.card);
    UI.strokeRoundRect(ctx, x, cy, bw2, ctrlH, ctrlH * 0.5, T.line, 1);
    ctx.font = T.serif(13, 400);
    ctx.fillStyle = i === 1 ? T.accent : T.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[i], x + bw2 * 0.5, cy + ctrlH * 0.5 + 0.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    this.hits.push({ type: 'ctrl', id: i, x: x, y: cy, w: bw2, h: ctrlH, pk: 'r' + i });
  }

};

/* ---------- 交互 ---------- */
Review.prototype.pressAt = function (x, y) {
  return UI.press.pick(this.hits, x, y, this.scroll || 0);
};

Review.prototype.onTap = function (x, y) {
  const sy = y + this.scroll;
  for (let i = 0; i < this.hits.length; i++) {
    const h = this.hits[i];
    const py = h.fixed ? y : sy;
    if (x < h.x || x > h.x + h.w || py < h.y || py > h.y + h.h) continue;
    if (h.type === 'back') {
      if (this.idx >= 0) this._back();
      else this.app.back();
      return;
    }
    if (h.type === 'row') { this._open(h.i); return; }
    if (h.type === 'spd') { this._setSpeed(h.i); return; }
    if (h.type === 'ctrl') {
      if (h.id === 0) this._step(-1);
      else if (h.id === 2) this._step(1);
      else this._play();
      return;
    }
  }
};

Review.prototype.onDrag = function (dy) {
  if (this.idx >= 0) return;
  this.scroll = Math.max(0, Math.min(this.L.maxScroll, this.scroll - dy));
  this.app.invalidate();
};

Review.SPEEDS = SPEEDS;
Review.BASE_MS = BASE_MS;

module.exports = Review;
