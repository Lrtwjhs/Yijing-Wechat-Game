/* 弈境 · 复盘回放
   入口在「棋局」页（最近 / 手动）与终局结算卡，只回放指定的一局。
   屏上三块：信息带、棋面、倍速条 + 控制条。
   倍速八档（0.75×~8×），基准 700ms 一手，播放中改倍速会立刻按新节奏续播。

   回放不重演着法，而是直接把终局前逐手抓的引擎快照 restore 回棋盘 ——
   五种棋的着法编码各不相同，快照才是各引擎自己的口径。restore 时把
   turn 一律强制成「玩家回合」，免得国际象棋/中国象棋在 restore 里自动
   让 AI 走一手（loadState 里 `if (turn === AI_C) aiPlay()`）。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const P = require('../core/page.js');
const Replay = require('../core/replay.js');
const MOD = require('../core/games.js');
const Sound = require('../core/sound.js');
const Rank = require('../engine/rank.js');
const Weave = require('../core/weave.js');

const PADX = 16;
const VERDICT = { win: '胜', draw: '和', lose: '负' };

/* 播放倍速：基准 700ms 一手 */
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2, 4, 8];
const BASE_MS = 700;
const SPD_H = 24;
const SPD_GAP = 4;

function durText(sec) {
  const s = Math.max(0, sec | 0);
  const m = Math.floor(s / 60);
  return m > 0 ? (m + ' 分 ' + (s % 60) + ' 秒') : (s + ' 秒');
}

/* 一行内分段着色：先按各自字体量宽、整行居中，再逐段画。
   parts: { t: 文本, f: 字体, c: 颜色, g: 字距, sp: 段后额外留白 } */
function segsWidth(ctx, parts) {
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p.t) continue;
    ctx.font = p.f;
    total += UI.measureSpaced(ctx, p.t, p.g == null ? 1 : p.g) + (p.sp || 0);
  }
  return total;
}
function segs(ctx, parts, cx, y) {
  const total = segsWidth(ctx, parts);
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

function Review(app, uid, id) {
  this.app = app;
  this.uid = uid;
  this.rec = Replay.find(uid, id);
  this.step = 0;
  this.speed = 1;         /* SPEEDS 下标，默认 1× */
  this.playing = false;
  this.timer = null;
  this.engine = null;
  this.scroll = 0;
  this.hits = [];
  if (this.rec) this._build();
}

Review.prototype.animating = function () {
  return false;
};

/* 执子名：记录存的是 side id，按棋种取侧名；手动存档带 sideName 就直接用 */
Review.prototype._sideName = function () {
  const rec = this.rec;
  if (!rec) return '';
  if (rec.sideName) return rec.sideName;
  const mod = MOD.mod(rec.game);
  const sides = (mod && mod.sides) || [];
  for (let i = 0; i < sides.length; i++) {
    if (sides[i].id === rec.side) return sides[i].name;
  }
  return '';
};

Review.prototype.layout = function (W, H, safeTop, safeBottom) {
  return { W: W, H: H, head: { bottom: P.headBottom(W, safeTop || 0) } };
};

Review.prototype._build = function () {
  this._teardown();
  const rec = this.rec;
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
  const rec = this.rec;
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
  const rec = this.rec;
  if (!rec || this.step >= rec.steps.length - 1) return;
  this._start();
  this.app.invalidate();
};

Review.prototype._start = function () {
  const self = this;
  this._stop();
  this.playing = true;
  this.timer = setInterval(function () {
    if (self.step >= self.rec.steps.length - 1) { self._stop(); self.app.invalidate(); return; }
    self.step++;
    self._apply(self.step);
    Sound.play('place');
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
  const rec = this.rec;
  if (!rec) return;
  this._stop();
  const next = Math.max(0, Math.min(rec.steps.length - 1, this.step + d));
  if (next === this.step) {
    /* 到头再点：给一句信息条，别让按钮看着失灵 */
    this.app.toast(d < 0 ? '已 是 第 一 手' : '已 是 最 后 一 手', 1600);
    this.app.invalidate();
    return;
  }
  this.step = next;
  this._apply(this.step);
  /* 回放不经过引擎的 tap 回调，落子声要自己补；后退不响 */
  if (d > 0) Sound.play('place');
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

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);
  Weave.draw(ctx, W, H, T.id);

  if (!this.rec) this._drawMissing(ctx, W, H, safeTop || 0, safeBottom || 0);
  else this._drawOne(ctx, W, H, safeTop || 0, safeBottom || 0);

  const f = P.footPin(0, H, safeBottom || 0, {});
  P.foot(ctx, W, f.lineTop, {
    sealTop: f.sealTop, verY: f.verTop,
    /* 复盘页的落款句：覆局如镜，得失自见 */
    poem: '覆局观心 · 得失自明'
  });
};

Review.prototype._head = function (ctx, W, safeTop, title, en) {
  const hd = P.head(ctx, W, safeTop, { title: title, en: en === undefined ? 'REPLAY' : en });
  this.hits.push({ type: 'back', fixed: true, x: hd.backRect.x, y: hd.backRect.y, w: hd.backRect.w, h: hd.backRect.h, pk: 'back' });
};

Review.prototype._drawMissing = function (ctx, W, H, safeTop) {
  this._head(ctx, W, safeTop, '复 盘');
  ctx.font = T.serif(15, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '此局棋谱已不在', W * 0.5, this.L.head.bottom + 120, 4, 'center');
};

Review.prototype._drawOne = function (ctx, W, H, safeTop, safeBottom) {
  const rec = this.rec;
  if (!rec) { this._drawMissing(ctx, W, H, safeTop); return; }
  const meta = MOD.meta(rec.game) || { name: '对局' };
  /* 题名点明这是复盘，棋种跟在后面 */
  this._head(ctx, W, safeTop, '复 盘 · ' + meta.name);

  const padX = PADX;
  const headBottom = P.headBottom(W, safeTop);
  const infoH = 70;          /* 三行：主题圆点 / 执子·胜负·境界 / 手数·用时 */
  const infoGap = 10;        /* 信息带 → 棋面 */
  const spdGap = 12;         /* 棋面 → 倍速条 */
  const ctrlGap = 8;         /* 倍速条 → 控制条 */
  const ctrlH = 44;
  /* 底部通用落款（诗句 + 作者印 + 版本行）在这一屏也要有 */
  const foot = P.footPin(0, H, safeBottom || 0, {});
  const regionTop = headBottom + 2;
  const regionBottom = foot.lineTop - 16;
  const mod = MOD.mod(rec.game);
  const vb = mod && mod.vb;
  const k = vb ? vb.h / vb.w : ((mod && mod.rows) || 8) / ((mod && mod.cols) || 8);
  /* 棋面按宽度撑满，剩下的竖向余量让「信息行 + 棋面 + 倍速条 + 控制条」
     整块在页头与落款之间居中 */
  const roomH = Math.max(0, regionBottom - regionTop - infoH - infoGap - SPD_H - spdGap - ctrlGap - ctrlH);
  let bw = Math.min(W - padX * 2, roomH / k);
  bw = Math.max(140, bw);
  const bh = bw * k;
  const blockH = infoH + infoGap + bh + spdGap + SPD_H + ctrlGap + ctrlH;
  const top = regionTop + Math.max(0, (regionBottom - regionTop - blockH) * 0.5);
  const bx = (W - bw) * 0.5;
  const by = top + infoH + infoGap;
  /* 三行（主题圆点 / 执子·胜负·境界 / 手数·用时）在页头与棋面之间等距排开：
     四条空白一样宽，整组自然上下居中 */
  const ink1 = 16, ink2 = 13, ink3 = 12;
  const rowGap = Math.max(6, (by - headBottom - ink1 - ink2 - ink3) / 4);
  const dotsCY = headBottom + rowGap + ink1 * 0.5;
  const infoTop = headBottom + rowGap * 2 + ink1 + ink2 * 0.5 + 0.38 * 13;
  const infoBase2 = headBottom + rowGap * 3 + ink1 + ink2 + ink3 * 0.5 + 0.38 * 12;

  if (this.engine) this.engine.draw(ctx, { x: bx, y: by, w: bw, h: bh });

  /* 主题圆点：五枚 12px，gap 10，整行居中在胜负之上；点一下即换肤 */
  const themes = T.list();
  const dr = 6, dgap = 10;
  const dotsW = themes.length * dr * 2 + (themes.length - 1) * dgap;
  const dotsX = (W - dotsW) * 0.5;
  for (let i = 0; i < themes.length; i++) {
    const th = themes[i];
    const x = dotsX + i * (dr * 2 + dgap) + dr;
    ctx.beginPath();
    ctx.arc(x, dotsCY, dr, 0, Math.PI * 2);
    ctx.fillStyle = th.bar;
    ctx.fill();
    ctx.strokeStyle = th.id === 'moyu' ? 'rgba(255,255,255,.32)' : 'rgba(0,0,0,.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (th.id === T.id) {
      ctx.beginPath();
      ctx.arc(x, dotsCY, dr + 2, 0, Math.PI * 2);
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    this.hits.push({
      type: 'theme', id: th.id, fixed: true,
      x: x - 13, y: dotsCY - 13, w: 26, h: 26, pk: 'th' + i
    });
  }

  /* 信息区两行：
     上行——胜负（胜青 / 和赭 / 负朱，都取主题现成色）+ 境界（墨）；
     下行——第 N/M 手（灰）+ 整局用时（赭）。 */
  const total = rec.steps.length;
  /* 旧档（续弈前没有过程）只记到续点之后：手数把续点补回去，另标一句来源。
     口径与常局一致 —— 按「局面数」报，避免末手显示成 n+1 / n。 */
  const sb = rec.sbase | 0;
  const showTotal = total + (sb > 0 ? sb : 0);
  const showCur = this.step + 1 + (sb > 0 ? sb : 0);
  const vWord = VERDICT[rec.res] || '—';
  const vColor = rec.res === 'win' ? T.jade : (rec.res === 'draw' ? T.gold : T.accent);
  /* 执子 → 胜负 → 境界：同一字体、同一字号，只有胜负取色 */
  const infoParts = [];
  const sideTxt = this._sideName();
  if (sideTxt) {
    infoParts.push({ t: sideTxt, f: T.kai(14, 500), c: T.ink, g: 0.8, sp: 7 });
    infoParts.push({ t: '·', f: T.kai(12, 400), c: T.ink2, g: 0, sp: 7 });
  }
  /* 胜负两侧的间隔点要对称：左右各留 7，不能只留一侧；三段同字同号，只胜负着色 */
  infoParts.push({ t: vWord, f: T.kai(14, 500), c: vColor, g: 0.8, sp: 7 });
  infoParts.push({ t: '·', f: T.kai(12, 400), c: T.ink2, g: 0, sp: 7 });
  infoParts.push({ t: Rank.nameOf(rec.lv) + '境', f: T.kai(14, 500), c: T.ink, g: 0.8 });
  segs(ctx, infoParts, W * 0.5, infoTop);
  const row2 = [
    { t: '第 ' + showCur + ' / ' + showTotal + ' 手', f: T.serif(12, 400), c: T.ink2, g: 0.6, sp: 6 },
    { t: '·', f: T.serif(12, 400), c: T.ink2, g: 0, sp: 6 },
    { t: rec.dur ? ('共 ' + durText(rec.dur)) : '共 —', f: T.serif(12, 400), c: T.gold, g: 0.6 }
  ];
  if (sb > 0) {
    row2.push({ t: '·', f: T.serif(12, 400), c: T.ink2, g: 0, sp: 6 });
    row2.push({ t: '旧档无过程 · 自第 ' + sb + ' 手起', f: T.serif(12, 400), c: T.ink2, g: 0.4 });
    /* 窄屏放不下就先撤用时，保住这行标注；不另起一行，免得打乱三行基线 */
    if (segsWidth(ctx, row2) > W - padX * 2) row2.splice(2, 2);
  }
  segs(ctx, row2, W * 0.5, infoBase2);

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

  /* 控制条：上一手 / 播放暂停 / 下一手，图标与文字并排 */
  const cy = sy + SPD_H + ctrlGap;
  const bw2 = (W - padX * 2 - 20) / 3;
  const labels = ['上一手', this.playing ? '暂停' : '播放', '下一手'];
  for (let i = 0; i < 3; i++) {
    const x = padX + i * (bw2 + 10);
    const isMain = i === 1;
    /* 到头的一侧压淡，提示不能再走；仍可点，点了给信息条 */
    const edge = (i === 0 && this.step <= 0)
      || (i === 2 && this.step >= (this.rec.steps.length - 1));
    ctx.save();
    if (edge) ctx.globalAlpha *= 0.42;
    /* 两侧纸白钮：card 底 + 细线边 + 次级字色，和页面分得开又不显黑；
       只有到边界那一侧才整体压淡 */
    if (isMain) UI.fillRoundRect(ctx, x, cy, bw2, ctrlH, ctrlH * 0.5, T.jade);
    else UI.fillRoundRect(ctx, x, cy, bw2, ctrlH, ctrlH * 0.5, T.card);
    UI.strokeRoundRect(ctx, x, cy, bw2, ctrlH, ctrlH * 0.5, isMain ? T.jade : T.line, 1);

    const ink = isMain ? T.jadeInk : T.ink2;
    ctx.font = T.serif(isMain ? 13 : 12.5, 400);
    const tw = ctx.measureText(labels[i]).width;
    const iconW = isMain ? 10 : 6;
    const gap = isMain ? 7 : 6;
    const total = tw + iconW + gap;
    const sx = x + bw2 * 0.5 - total * 0.5;
    const my = cy + ctrlH * 0.5;
    /* 上一手的箭头在字左，下一手的箭头在字右 */
    const iconX = i === 2 ? sx + tw + gap : sx;
    const textX = i === 2 ? sx : sx + iconW + gap;

    ctx.save();
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isMain) {
      if (this.playing) {
        ctx.fillRect(iconX, my - 5.5, 3, 11);
        ctx.fillRect(iconX + 5.5, my - 5.5, 3, 11);
      } else {
        ctx.beginPath();
        ctx.moveTo(iconX, my - 6);
        ctx.lineTo(iconX + 9, my);
        ctx.lineTo(iconX, my + 6);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.beginPath();
      if (i === 0) {
        ctx.moveTo(iconX + 5, my - 4);
        ctx.lineTo(iconX, my);
        ctx.lineTo(iconX + 5, my + 4);
      } else {
        ctx.moveTo(iconX + 1, my - 4);
        ctx.lineTo(iconX + 6, my);
        ctx.lineTo(iconX + 1, my + 4);
      }
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[i], textX, my + 0.5);
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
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
    if (h.type === 'back') { this.app.back(); return; }
    if (h.type === 'theme') {
      if (T.set(h.id)) {
        this.app.toast(T.note, 1300);
        this.app.invalidate();
      }
      return;
    }
    if (h.type === 'spd') { this._setSpeed(h.i); return; }
    if (h.type === 'ctrl') {
      if (h.id === 0) this._step(-1);
      else if (h.id === 2) this._step(1);
      else this._play();
      return;
    }
  }
};

Review.prototype.onDrag = function () {};

Review.SPEEDS = SPEEDS;
Review.BASE_MS = BASE_MS;

module.exports = Review;
