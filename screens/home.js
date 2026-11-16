/* 弈境 · 首页（小游戏 Canvas 屏）
   逐条对自 App 版 index.html 的 .home-head / .seal / .theme-dots / .section-label /
   .gcard / .gicon / .gmeta / .home-foot 样式值，单位直接用 CSS px（不再乘 u）。

   App 版首页是滚动页，五张卡在小屏上放不下，这里同样做成可拖动滚动。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const Icons = require('../core/icons.js');
const S = require('../core/svgpath.js');
const About = require('../core/about.js');
const P = require('../core/page.js');
const Weave = require('../core/weave.js');

/* 顺序与文案照 App 版 GAMES：五子 → 黑白 → 围棋 → 象棋 → 国象 */
const GAMES = [
  { id: 'gomoku', name: '五子棋', en: 'GOMOKU', desc: '十五路纵横 · 五子连珠', ready: true },
  { id: 'reversi', name: '黑白棋', en: 'REVERSI', desc: '方寸翻覆 · 黑白易势', ready: true },
  { id: 'go', name: '围棋', en: 'GO', desc: '玄素方圆 · 千古无同局', ready: true },
  { id: 'xiangqi', name: '中国象棋', en: 'XIANGQI', desc: '楚河漢界 · 运筹帷幄', ready: true },
  { id: 'chess', name: '国际象棋', en: 'CHESS', desc: '六十四格 · 王的博弈', ready: true }
];

/* 作者印（一苇杭之）：App 版 .author-seal 内的 48 坐标系线稿，只有描边 */
const SEAL_PATHS = [
  { d: 'M24 3v42M3 24h42', w: 1.2, a: 0.5 },
  { d: 'M26.2 12.9c4-.8 12.6-.8 16.6 0', w: 1.2, a: 1 },
  { d: 'M27.6 29.6h14.4M31 27v5M38.6 27v5M28.4 33.8h12.2M31.2 35.8h6.6v3.7h-6.6zM28.8 41.6h11.4M34.6 33.4v9.2c0 1.1 2.2 1.3 2.5-.1', w: 1.2, a: 1 },
  { d: 'M9.2 4.6v15.2M9.2 9.2C7.9 7.2 6.4 5.9 4.7 5.3M9.2 9.2c1.3-2 2.8-3.3 4.5-3.9M9.2 15.2c-1.4 2.3-3.1 4.1-5 5.2M9.2 15.2c1.4 2.3 3.1 4.1 5 5.2M18.4 4.6v1.9M14.6 7.4h6.6M16.6 8.4c-.8 3.6-2.2 7-4 10M20.2 8.4v6.8c0 1.8 1 2.7 2.6 2.5', w: 1.2, a: 1 },
  { d: 'M4.6 42.2c3.6-.7 11-.7 14.6 0M11.9 42v-7.4M11.9 34.6c-1.2-2-2.9-3.5-4.7-4.2M11.9 34.6c1.2-2 2.9-3.5 4.7-4.2', w: 1.2, a: 1 }
];

/* 版本与署名：统一取 core/page.js 的单一定义，避免两处各写一份导致页脚与关于页对不上 */
const VER_LINE = P.VER_LINE;

/* 行盒基线：top 为行盒顶，size 为字号，lh 为行高倍数（默认 1.4） */
function baseline(top, size, lh) {
  const box = size * (lh || 1.4);
  return top + (box - size) * 0.5 + size * 0.86;
}

let hits = [];

function Home() {
  this.scroll = 0;
  this.born = Date.now();      /* 入场动效起点：卡片逐个错峰浮起（同 App 版 rise + delay） */
  /* 关于与版本沿革浮层：点朱印打开，压在最上层 */
  this.about = new About();
  this.aboutOn = false;
}

/* 入场未结束时保持逐帧重绘 */
Home.prototype.animating = function () {
  return UI.rising(this.born, GAMES.length);
};

/* ---------- 布局：一次算清，draw 与 onTap 共用 ---------- */
Home.prototype.layout = function (W, H, safeTop, safeBottom) {
  const PADX = 26;
  const TITLE = 36, SUB = 13.5, LABEL = 11.5;
  const CARD_H = 88, CARD_GAP = 12, CARD_MX = 18;
  const POEM = 12.5, VER = 9;

  const headTop = safeTop + 30;
  const subTop = headTop + TITLE * 1.1 + 10;
  const headBottom = subTop + SUB * 1.5 + 6;

  const sealSize = 52;
  const sealX = W - PADX - sealSize;
  const sealY = headBottom - 6 - sealSize;

  const dotSize = 14, dotGap = 12;
  const dotsW = dotSize * 5 + dotGap * 4;
  const dotsX = W - PADX - dotsW;
  const dotsY = sealY + sealSize + 6 + 14;

  const labelTop = headBottom;
  const labelBase = baseline(labelTop + 26, LABEL);
  const cardsTop = labelTop + 26 + LABEL * 1.4 + 12;

  const cardsBottom = cardsTop + GAMES.length * CARD_H + (GAMES.length - 1) * CARD_GAP + CARD_GAP;

  /* 落款：诗句 → 作者印(11+28) → 版本行(9+行高) → 底留白 30 + 安全区 */
  const poemTop = cardsBottom + 34;
  const sealBoxTop = poemTop + POEM * 1.4 + 11;
  const verTop = sealBoxTop + 28 + 9;
  const contentH = verTop + VER * 1.4 + 30 + safeBottom;

  /* 内容不足一屏时，落款照 CSS 的 margin-top:auto 贴到底部 */
  const spare = H - contentH;
  const footShift = spare > 0 ? spare : 0;

  return {
    W: W, H: H,
    headTop: headTop,
    titleBase: baseline(headTop + 1.8, TITLE, 1.1),
    subBase: baseline(subTop, SUB),
    sealX: sealX, sealY: sealY, sealSize: sealSize,
    dotsX: dotsX, dotsY: dotsY, dotSize: dotSize, dotGap: dotGap,
    labelBase: labelBase,
    cardsTop: cardsTop, cardH: CARD_H, cardGap: CARD_GAP, cardMX: CARD_MX,
    cardsW: W - CARD_MX * 2,
    poemBase: baseline(poemTop + footShift, POEM),
    sealBoxY: sealBoxTop + footShift,
    verBase: baseline(verTop + footShift, VER),
    contentH: contentH,
    maxScroll: spare < 0 ? -spare : 0
  };
};

/* ---------- 绘制 ---------- */
Home.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
  const L = this.layout(W, H, safeTop || 0, safeBottom || 0);
  this.L = L;
  const padX = 26;
  hits = [];

  /* 滚动位置收敛（换屏或改窗口尺寸后可能越界） */
  if (this.scroll > L.maxScroll) this.scroll = L.maxScroll;
  if (this.scroll < 0) this.scroll = 0;

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);
  Weave.draw(ctx, W, H, T.id);

  ctx.save();
  ctx.translate(0, -this.scroll);

  /* ---- 标题「弈境」+ 附名「棋游」：App 用京華老宋体 + 0.6px 描边补墨量 ----
     后台正式名是「弈境棋游」，「弈境」只是简称；此处主标题写简称、附名补「棋游」，
     两行合读即为全称，仍需备案表与关于页同时填「弈境棋游」。 */
  ctx.font = T.title(36, 400);
  ctx.fillStyle = T.ink;
  ctx.strokeStyle = T.ink;
  ctx.lineWidth = T.STAKE;
  this._title(ctx, padX, L.titleBase);
  /* 「境」重心偏沉，App 版上移 0.02em ≈ 0.72px；字宽按实测推进，不写死 36 */
  const yAdv = ctx.measureText('弈').width;
  this._titleChar(ctx, '境', padX + yAdv + 8, L.titleBase - 0.72);

  /* 附名「棋游」：盖在主标题右下角的一枚竖排小印，与「弈境」同行合读为全称。
     不用朱红，避免与右上角「弈」朱印抢。
     边栏按手钤来做，不用几何矩形：① 四角半径各不相同（3.4/2.7/3.6/2.9），
     统一圆角会读成 UI 控件；② 四条边中点一凸一凹，边线有呼吸；③ 整枚斜 1.2°，
     手钤不可能端正；④ 墨色分两层错开 0.3px 叠出浓淡。 */
  const wYi = ctx.measureText('弈').width;
  const wJing = ctx.measureText('境').width;
  const boxW = 21, boxH = 33;
  const boxX = padX + wYi + 8 + wJing + 10;
  const boxY = L.titleBase + 3.5 - boxH;
  ctx.save();
  const bcx = boxX + boxW * 0.5, bcy = boxY + boxH * 0.5;
  ctx.translate(bcx, bcy);
  ctx.rotate(-1.2 * Math.PI / 180);
  ctx.translate(-bcx, -bcy);
  ctx.strokeStyle = T.ink;
  const sealPath = (dx) => {
    const x = boxX + dx, y = boxY + dx * 0.7;
    const w = boxW, h = boxH;
    const rTL = 3.2, rTR = 2.5, rBR = 3.5, rBL = 2.7;
    ctx.beginPath();
    ctx.moveTo(x + rTL, y);
    /* 四边偏移都在 0.5 以内：要的是「线不齐」，不是「框鼓起来」，
       曲线中点实际只走控制点的一半，0.4 的偏移落到纸上约 0.2px，放大才看得见 */
    ctx.quadraticCurveTo(x + w * 0.5, y - 0.28, x + w - rTR, y);
    ctx.quadraticCurveTo(x + w + 0.08, y - 0.06, x + w, y + rTR);
    ctx.quadraticCurveTo(x + w - 0.44, y + h * 0.5, x + w, y + h - rBR);
    ctx.quadraticCurveTo(x + w + 0.06, y + h + 0.06, x + w - rBR, y + h);
    ctx.quadraticCurveTo(x + w * 0.5, y + h + 0.5, x + rBL, y + h);
    ctx.quadraticCurveTo(x - 0.06, y + h - 0.06, x, y + h - rBL);
    ctx.quadraticCurveTo(x - 0.4, y + h * 0.5, x, y + rTL);
    ctx.quadraticCurveTo(x - 0.08, y + 0.06, x + rTL, y);
    ctx.closePath();
  };
  /* 细线落墨 + 极淡外晕：两遍等粗只会更黑更硬，唯有一细一散才像印泥吃进纸里 */
  ctx.globalAlpha = 0.08;
  ctx.lineWidth = 2.4;
  sealPath(0);
  ctx.stroke();
  ctx.globalAlpha = 0.94;
  ctx.lineWidth = 0.95;
  sealPath(0);
  ctx.stroke();
  ctx.globalAlpha = 1;

  /* 竖排逐字：字号 12 才看得出京華的横细竖粗，与标题同一字体同一浓度。
     描边按标题 0.6/36px 等比折算（0.6 × 12/36 = 0.2），细字才不显灰。 */
  ctx.fillStyle = T.ink;
  ctx.strokeStyle = T.ink;
  ctx.lineWidth = T.STAKE * (12 / 36);
  ctx.font = T.title(12, 400);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx2 = boxX + boxW * 0.5;
  /* 上下留白按几何均分，不写死：字 12、字距 3.2 时上下各 3.4，写死会偏下 */
  const gapY = 3.2;
  const padY = (boxH - (12 * 2 + gapY)) * 0.5;
  let cy2 = boxY + padY + 12 * 0.5;
  for (const ch of ['棋', '游']) {
    /* 京華的汉字字形在字身框内偏下（顶留 1.07、底留 0.47），故要上提 0.5 才视觉居中 */
    ctx.fillText(ch, cx2, cy2 - 0.3);
    ctx.strokeText(ch, cx2, cy2 - 0.3);
    cy2 += 12 + gapY;
  }
  ctx.restore();

  /* ---- 副标题 ---- */
  ctx.font = T.serif(13.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '方寸之间 · 自有天地', padX, L.subBase, 3, 'left');

  /* ---- 朱印（关于弈境） ---- */
  this._seal(ctx, L);
  hits.push({ type: 'seal', x: L.sealX, y: L.sealY, w: L.sealSize, h: L.sealSize, pk: 'seal' });

  /* ---- 主题圆点 ---- */
  this._dots(ctx, L);

  /* ---- 分组标题：选 择 棋 局 ---- */
  ctx.font = T.sans(11.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '选择棋局', padX + 2, L.labelBase, 8, 'left');

  /* ---- 五棋卡片：逐个错峰 55ms 浮起 ---- */
  for (let i = 0; i < GAMES.length; i++) {
    const r = UI.rise(this.born, i);
    /* 透明也照画：命中区先登记好，动效期间点下去也有反应 */
    ctx.save();
    ctx.globalAlpha *= r.a;
    ctx.translate(0, r.dy);
    this._card(ctx, L, i, GAMES[i]);
    ctx.restore();
  }

  /* ---- 落款 ---- */
  ctx.globalAlpha = 0.75;
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '闲敲棋子落灯花', W * 0.5, L.poemBase, 8, 'center');
  ctx.globalAlpha = 1;

  this._authorSeal(ctx, L);

  ctx.globalAlpha = 0.5;
  ctx.font = T.sans(9, 600);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, VER_LINE, W * 0.5, L.verBase, 1.4, 'center');
  ctx.globalAlpha = 1;

  ctx.restore();

  /* 关于浮层压在最上层，与原版 #aboutOverlay 的 z-index 一致 */
  if (this.aboutOn) this.about.draw(ctx, W, H, safeTop || 0, safeBottom || 0);
};

Home.prototype._title = function (ctx, x, base) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.fillText('弈', x, base);
  ctx.strokeText('弈', x, base);
  ctx.restore();
};

Home.prototype._titleChar = function (ctx, ch, x, base) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.fillText(ch, x, base);
  ctx.strokeText(ch, x, base);
  ctx.restore();
};

Home.prototype._seal = function (ctx, L) {
  const size = L.sealSize;
  const cx = L.sealX + size * 0.5;
  const cy = L.sealY + size * 0.5;
  /* App 版 `.seal:active{transform:rotate(-4deg) scale(.94)}`：按下收到 .94，旋转角不变 */
  const ps = UI.press.scale('seal', 0.94);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-4 * Math.PI / 180);
  ctx.scale(ps, ps);
  ctx.translate(-cx, -cy);

  UI.withShadow(ctx, T.accentGlow, 12, 4, function () {
    UI.fillRoundRect(ctx, L.sealX, L.sealY, size, size, 10, T.seal);
  });

  /* 内框 40×40，描边 1.5 米白 */
  ctx.strokeStyle = 'rgba(251,247,239,.75)';
  ctx.lineWidth = 1.5;
  UI.roundRectPath(ctx, cx - 20, cy - 20, 40, 40, 5);
  ctx.stroke();

  ctx.font = T.title(27, 400);
  ctx.fillStyle = T.sealInk;
  ctx.strokeStyle = T.sealInk;
  ctx.lineWidth = T.SEAL_STAKE;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('弈', cx, cy + 1);
  ctx.strokeText('弈', cx, cy + 1);
  ctx.restore();
};

Home.prototype._dots = function (ctx, L) {
  const list = T.list();
  const r = L.dotSize * 0.5;

  for (let i = 0; i < list.length; i++) {
    const th = list[i];
    const x = L.dotsX + i * (L.dotSize + L.dotGap) + r;
    const y = L.dotsY + r;

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = th.bar;
    ctx.fill();
    ctx.strokeStyle = th.id === 'moyu' ? 'rgba(255,255,255,.32)' : 'rgba(0,0,0,.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    /* 选中只加朱红细环，不放大 */
    if (th.id === T.id) {
      ctx.beginPath();
      ctx.arc(x, y, r + 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#D6321F';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    hits.push({ type: 'theme', id: th.id, x: x - r - 8, y: y - r - 8, w: L.dotSize + 16, h: L.dotSize + 16 });
  }
};

Home.prototype._card = function (ctx, L, i, g) {
  const x = L.cardMX;
  const y = L.cardsTop + i * (L.cardH + L.cardGap);
  const w = L.cardsW;
  const h = L.cardH;
  const key = 'game:' + g.id;

  /* App 版 `.gcard:active{transform:scale(.978)}`，绕卡片中心缩 */
  UI.press.around(ctx, key, x + w * 0.5, y + h * 0.5, 0.978, function () {
  /* 卡片投影 0 3px 18px rgba(...,.07) */
  UI.withShadow(ctx, T.shadow, T.shadowBlur, T.shadowY, function () {
    UI.fillRoundRect(ctx, x, y, w, h, 18, T.card);
  });

  /* 图标底 54×54 */
  const tileS = 54;
  const tileX = x + 18;
  const tileY = y + (h - tileS) * 0.5;
  UI.fillRoundRect(ctx, tileX, tileY, tileS, tileS, 15, T.paper);
  Icons.draw(ctx, g.id, tileX + 10, tileY + 10, 34, T);

  const mx = tileX + tileS + 15;

  /* 名称：19px 宋体 700，字距 1 */
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  const nmBase = y + 40.1;
  const nmW = UI.drawSpacedText(ctx, g.name, mx, nmBase, 1, 'left');

  /* 英文：9.5px 600，字距 2.2，上抬 2px */
  ctx.font = T.sans(9.5, 600);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, g.en, mx + nmW + 9, nmBase - 2, 2.2, 'left');

  /* 说明：12.5px，字距 .5 */
  ctx.font = T.sans(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, g.desc, mx, y + 62.8, 0.5, 'left');

  /* 右箭头 16×16，透明度 .4 */
  ctx.save();
  ctx.globalAlpha *= 0.4;
  ctx.translate(x + w - 18 - 16, y + (h - 16) * 0.5);
  S.strokePath(ctx, 'M6 3l5 5-5 5', T.ink2, 1.8, 'round', 'round');
  ctx.restore();
  });

  /* 未迁移的棋种不加灰罩：App 版五棋同权，压暗会让整页看起来"坏了一半"。
     点进去才提示，视觉上保持原样。 */

  hits.push({ type: 'game', id: g.id, ready: g.ready, x: x, y: y, w: w, h: h, pk: key });
};

Home.prototype._authorSeal = function (ctx, L) {
  const bx = L.W * 0.5 - 14;
  const by = L.sealBoxY;

  ctx.save();
  ctx.fillStyle = T.sealPaper;
  ctx.fillRect(bx, by, 28, 28);
  ctx.strokeStyle = 'rgba(214,50,31,.78)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(bx, by, 28, 28);

  /* 内图 25.5×25.5，居中，48 坐标系 */
  const s = 25.5 / 48;
  ctx.translate(bx + (28 - 25.5) * 0.5, by + (28 - 25.5) * 0.5);
  ctx.scale(s, s);
  for (let i = 0; i < SEAL_PATHS.length; i++) {
    const p = SEAL_PATHS[i];
    ctx.globalAlpha = p.a;
    S.strokePath(ctx, p.d, '#D6321F', p.w, 'butt');
  }
  ctx.restore();
};

/* ---------- 交互 ---------- */
/* 按下命中：给 game.js 的 touchstart 用，只回报带 pk 的可点块 */
Home.prototype.pressAt = function (x, y) {
  if (this.aboutOn && this.about.pressAt) return this.about.pressAt(x, y);
  return UI.press.pick(hits, x, y, this.scroll);
};

Home.prototype.onTap = function (x, y, app) {
  if (this.aboutOn) {
    if (this.about.onTap(x, y) === 'close') this.aboutOn = false;
    app.invalidate();
    return true;
  }

  const cy = y + this.scroll;

  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (x < h.x || x > h.x + h.w || cy < h.y || cy > h.y + h.h) continue;

    if (h.type === 'theme') {
      if (T.set(h.id)) {
        app.toast(T.note, 1300);   /* App 版 applyTheme：note(th.note, 1300) */
        app.invalidate();
      }
      return true;
    }
    if (h.type === 'seal') {
      this.about.reset();
      this.aboutOn = true;
      app.invalidate();
      return true;
    }
    if (h.type === 'game') {
      if (!h.ready) {
        app.toast('该棋种迁移中');
        return true;
      }
      app.openGame(h.id);
      return true;
    }
  }
  return false;
};

/* 拖动滚动：dy 为手指相对上一次的位移 */
Home.prototype.onDrag = function (dy, app) {
  if (this.aboutOn) {
    if (this.about.onDrag(dy)) app.invalidate();
    return true;
  }
  const L = this.L;
  if (!L || L.maxScroll <= 0) return false;
  this.scroll = UI.clamp(this.scroll - dy, 0, L.maxScroll);
  app.invalidate();
  return true;
};

module.exports = new Home();
