/* 弈境 · 关于与版本沿革
   对自 App 版 #aboutOverlay 的 .acard：信息页与沿革页同卡切换，
   信息页自上而下为印章、题名、副题、细线、五行信息流、宽线、跋语、收起。
   数值取自 index.html 的 .aseal / .aname / .asub / .aflow / .aver / .ameta /
   .adate / .acname / .acopy / .amotto / .alog-t / .alogh / .anotes。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const P = require('../core/page.js');
const CHANGELOG = require('../core/changelog.js');

/* 关于页信息：体积是「本包」的体积，不是 App 的 APK 体积 —— 每次发版按
   `node tools/dev.js build` 报的数为准回填（它同时也报主包占比）。
   版权年份取当前年，跨年自动进位。 */
const APP_SIZE = '2.75 MB';
const COPY_YEAR = String(new Date().getFullYear());
const COPY_HANDLE = 'Lrtwjhs';

const CARD_W_MAX = 338;      /* width:min(84vw,338px) */
const CARD_H_RATIO = 0.8;    /* max-height:80vh */
const PAD_TOP = 26;
const PAD_X = 22;
const PAD_BOTTOM = 20;

/* 行盒（font-size × 1.4） */
const L_VER = 13.5 * 1.4;
const L_META = 11.5 * 1.4;
const L_NAME = 12.5 * 1.4;
const L_COPY = 11 * 1.4;
/* 题名字号即小印的等比基准：印宽 0.583×F、印高 0.917×F、印内字 0.333×F。
   19px 时印仅 11.5×17.5、字 6.8，整页看不可辨，故提到 26px 让印能读。 */
const NAME_SIZE = 26;
const L_TITLE = NAME_SIZE * 1.4;
/* 题名上下两道间隙随字号等比，19px 时为 13 / 9.5，避免字变大后反而贴紧 */
const NAME_GAP_TOP = 13 * (NAME_SIZE / 19);
const NAME_GAP_SUB = 9.5 * (NAME_SIZE / 19);
const L_SUB = 11.5 * 1.4;
const L_MOTTO = 12.5 * 1.4;

const FLOW_GAP = 9;          /* .aflow gap */
const BTN_H = 42;            /* .cbtn2 高度 */
const BTN_GAP = 18;          /* .acard .abtn margin-top */

/* 按可用宽度逐字断行：中文无空格，等宽推进即可 */
function wrap(ctx, text, maxW) {
  const out = [];
  let line = '';
  for (let i = 0; i < text.length; i++) {
    const next = line + text[i];
    if (line && ctx.measureText(next).width > maxW) {
      out.push(line);
      line = text[i];
    } else {
      line = next;
    }
  }
  if (line) out.push(line);
  return out.length ? out : [''];
}

function About() {
  this.view = 'info';        /* info | log */
  this.open = {};            /* 沿革条目展开表：版本号 → true */
  this.sc = 0;               /* 沿革列表滚动 */
  this.hits = [];
  this.listH = 0;
  this.listContentH = 0;
}

About.prototype.reset = function () {
  this.view = 'info';
  this.sc = 0;
  const cur = CHANGELOG.filter(function (e) { return e.v === P.APP_VER; })[0];
  this.open = {};
  if (cur) this.open[cur.v] = true;
};

About.prototype.isOpen = function () { return true; };

/* ---------- 高度 ---------- */
About.prototype.infoH = function () {
  return PAD_TOP + 46 + NAME_GAP_TOP + L_TITLE + NAME_GAP_SUB + L_SUB + 12 + 1 + 16 +
    (L_VER + FLOW_GAP + L_META + FLOW_GAP + L_META + FLOW_GAP + L_NAME + FLOW_GAP + L_COPY) +
    16 + 1 + 14 + L_MOTTO + BTN_GAP + BTN_H + PAD_BOTTOM;
};

/* 沿革条目高：头部 12 + 最大行 + 12，展开时加脚注 */
About.prototype.noteW = function (cw) { return cw - PAD_X * 2 - 22; };

About.prototype.entryH = function (ctx, e, cw) {
  let h = 12 + Math.max(14 * 1.4, 10.5 * 1.4) + 12;
  if (!this.open[e.v]) return h;
  ctx.font = T.serif(12.5, 400);
  let lines = 0;
  for (let i = 0; i < (e.notes || []).length; i++) {
    lines += wrap(ctx, e.notes[i], this.noteW(cw)).length;
  }
  return h + lines * 12.5 * 1.85 + 13;
};

About.prototype.logH = function (ctx, cw, H) {
  let h = PAD_TOP + L_TITLE + 6 + L_META + 14;
  for (let i = 0; i < CHANGELOG.length; i++) h += this.entryH(ctx, CHANGELOG[i], cw);
  h = h + BTN_GAP + BTN_H + PAD_BOTTOM;
  return Math.min(h, H * CARD_H_RATIO);
};

/* ---------- 绘制 ---------- */
About.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
  if (this.view !== 'log' && this.view !== 'info') this.reset();
  this.hits = [];

  ctx.fillStyle = T.overlay;
  ctx.fillRect(0, 0, W, H);

  const cw = Math.min(W * 0.84, CARD_W_MAX);
  const cx = (W - cw) * 0.5;

  if (this.view === 'log') this._drawLog(ctx, W, H, cw, cx);
  else this._drawInfo(ctx, W, H, cw, cx);
};

About.prototype._card = function (ctx, cx, cy, cw, ch) {
  ctx.save();
  ctx.shadowColor = 'rgba(30,26,21,.26)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();
};

About.prototype._drawInfo = function (ctx, W, H, cw, cx) {
  const ch = this.infoH();
  const cy = (H - ch) * 0.5;
  this._card(ctx, cx, cy, cw, ch);

  const midX = W * 0.5;
  let y = cy + PAD_TOP;

  /* 印章：46×46 圆角 9，逆时针 4°，内嵌 35×35 细白框与京華「弈」24px */
  ctx.save();
  ctx.translate(midX, y + 23);
  ctx.rotate(-4 * Math.PI / 180);
  UI.fillRoundRect(ctx, -23, -23, 46, 46, 9, T.seal);
  ctx.strokeStyle = 'rgba(251,247,239,.72)';
  ctx.lineWidth = 1.4;
  UI.roundRectPath(ctx, -17.5, -17.5, 35, 35, 4);
  ctx.stroke();
  ctx.fillStyle = T.sealInk;
  ctx.font = T.title(24, 400);
  ctx.textAlign = 'center';
  ctx.fillText('弈', 0, 8.6);
  ctx.restore();
  /* 朱印 → 题名的间距按字号等比：19px 时为 13，26px 得 17.8 */
  y += 46 + NAME_GAP_TOP;

  /* 题名「弈 境」：京華体，字距按字号等比，描边 0.6×(F/36) 与首页同浓度 */
  const F = NAME_SIZE;
  ctx.save();
  ctx.font = T.title(F, 400);
  ctx.fillStyle = T.ink;
  ctx.strokeStyle = T.ink;
  ctx.lineWidth = 0.6 * (F / 36);
  ctx.textAlign = 'left';
  const gapJ = Math.round(F * 0.31);
  const wY = ctx.measureText('弈').width;
  const totalW = wY + gapJ + ctx.measureText('境').width;
  const nx = midX - totalW * 0.5;
  const nameBase = P.baseline(y, F);
  /* 「境」重心偏沉，按 19px 时的 0.38 等比上移 */
  const liftJ = 0.38 * (F / 19);
  ctx.fillText('弈', nx, nameBase);
  ctx.strokeText('弈', nx, nameBase);
  ctx.fillText('境', nx + wY + gapJ, nameBase - liftJ);
  ctx.strokeText('境', nx + wY + gapJ, nameBase - liftJ);
  ctx.restore();

  /* 附名「棋游」：与首页同款小印，尺寸全按题名字号等比推导，不凭感觉给。
     基准取自首页（字号 36 → 印 21×33、字 12、字距 3.2、间距 10）：
       印宽 0.583F、印高 0.917F、印内字 0.333F、字距 0.089F、间距 0.278F
     关键是「印高 = 题名字面高」：首页印高 33 正等于 36px 的字面高 33，
     顶底同时齐平；若印大于字面，印顶就会长出题名，读作挂上去的标签。
     底缘按字面底：汉字实际底缘比基线低约 0.097em（36px 时是 3.5）。 */
  const sealW = F * 0.583, sealH = F * 0.917;
  UI.nameStamp(ctx, {
    x: midX + totalW * 0.5 + F * 0.278,
    y: nameBase + F * 0.097 - sealH,
    w: sealW, h: sealH,
    chars: '棋游', size: F * 0.333, gap: F * 0.089,
    font: T.title(6.8, 400), ink: T.ink
  });
  y += L_TITLE;

  /* 副题：题名 → 副题的间隙同样等比（19px 时 9.5） */
  const subGap = NAME_GAP_SUB;
  ctx.font = T.serif(11.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '纵横捭阖 · 一境遨游', midX, P.baseline(y + subGap, 11.5), 2, 'center');
  y += subGap + L_SUB;

  /* 细线 34 */
  y += 12;
  ctx.fillStyle = T.line;
  ctx.fillRect(midX - 17, y, 34, 1);
  y += 1 + 16;

  /* 信息流：版本 / 体积 / 日期 / 署名 / 版权，行距 9 */
  const cur = CHANGELOG.filter(function (e) { return e.v === P.APP_VER; })[0];
  ctx.textAlign = 'center';
  ctx.font = T.serif(13.5, 400);
  ctx.fillStyle = T.accent;
  const verTxt = 'v' + P.APP_VER;
  /* App 版 `.aver:active{opacity:.62}`：按下压到六成二，恢复即弹回 */
  const verA = UI.press.amt('aver');
  ctx.save();
  if (verA > 0) ctx.globalAlpha *= (1 - 0.38 * verA);
  UI.drawSpacedText(ctx, verTxt, midX, P.baseline(y, 13.5), 0.8, 'center');
  ctx.restore();
  const vw = UI.measureSpaced(ctx, verTxt, 0.8);
  this.hits.push({ type: 'ver', x: midX - vw * 0.5, y: y, w: vw, h: L_VER, pk: 'aver' });
  y += L_VER + FLOW_GAP;

  ctx.font = T.sans(11.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, APP_SIZE, midX, P.baseline(y, 11.5), 0.8, 'center');
  y += L_META + FLOW_GAP;

  UI.drawSpacedText(ctx, (cur && cur.d) || '—', midX, P.baseline(y, 11.5), 1.2, 'center');
  y += L_META + FLOW_GAP;

  ctx.font = T.kai(12.5, 400);   /* App 版 .acname 用 YJKai */
  UI.drawSpacedText(ctx, '一苇杭之', midX, P.baseline(y, 12.5), 3, 'center');
  y += L_NAME + FLOW_GAP;

  ctx.font = T.sans(11, 400);
  UI.drawSpacedText(ctx, 'Copyright ©' + COPY_YEAR + ' ' + COPY_HANDLE, midX, P.baseline(y, 11), 0.3, 'center');
  y += L_COPY;

  /* 宽线 86 */
  y += 16;
  ctx.fillStyle = T.line;
  ctx.fillRect(midX - 43, y, 86, 1);
  y += 1 + 14;

  /* 跋语 */
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '五棋亦弈 · 落子有声', midX, P.baseline(y, 12.5), 2, 'center');
  y += L_MOTTO + BTN_GAP;

  /* 收起 */
  const bw = cw - PAD_X * 2;
  const br = { x: cx + PAD_X, y: y, w: bw, h: BTN_H };
  UI.fillRoundRect(ctx, br.x, br.y, br.w, br.h, 13, T.paper);
  UI.strokeRoundRect(ctx, br.x, br.y, br.w, br.h, 13, T.line, 1);
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '收 起', midX, br.y + 27, 2, 'center');
  ctx.textAlign = 'left';
  this.hits.push({ type: 'close', x: br.x, y: br.y, w: br.w, h: br.h });
};

About.prototype._drawLog = function (ctx, W, H, cw, cx) {
  const ch = this.logH(ctx, cw, H);
  const cy = (H - ch) * 0.5;
  this._card(ctx, cx, cy, cw, ch);

  const midX = W * 0.5;
  let y = cy + PAD_TOP;

  /* 左上返回：32×32 圆角 10；App 版 `.aback:active{background:var(--paper)}` */
  const ab = { x: cx + 12, y: cy + 12, w: 32, h: 32 };
  const abA = UI.press.amt('aback');
  if (abA > 0) {
    ctx.save();
    ctx.globalAlpha *= abA;
    UI.fillRoundRect(ctx, ab.x, ab.y, ab.w, ab.h, 10, T.paper);
    ctx.restore();
  }
  ctx.save();
  ctx.strokeStyle = T.ink2;
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(ab.x + 19, ab.y + 11.5);
  ctx.lineTo(ab.x + 14.2, ab.y + 16.5);
  ctx.lineTo(ab.x + 19, ab.y + 21.5);
  ctx.stroke();
  ctx.restore();
  this.hits.push({ type: 'logback', x: ab.x, y: ab.y, w: ab.w, h: ab.h, pk: 'aback' });

  /* 标题 17/700 字距 5 */
  ctx.textAlign = 'center';
  ctx.font = T.serif(17, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '版 本 沿 革', midX, P.baseline(y, 17), 5, 'center');
  y += L_TITLE;

  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '版本如卷 · 随手可阅', midX, P.baseline(y + 6, 11), 1.5, 'center');
  y += 6 + L_META + 14;

  /* 列表区：裁切 + 滚动 */
  const listTop = y;
  const btnArea = BTN_GAP + BTN_H + PAD_BOTTOM;
  const listH = ch - (y - cy) - btnArea;
  this.listH = listH;

  let contentH = 0;
  const hs = [];
  for (let i = 0; i < CHANGELOG.length; i++) {
    const h = this.entryH(ctx, CHANGELOG[i], cw);
    hs.push(h);
    contentH += h;
  }
  this.listContentH = contentH;
  this.sc = Math.max(0, Math.min(this.sc, contentH - listH));

  ctx.save();
  ctx.beginPath();
  ctx.rect(cx + PAD_X, listTop, cw - PAD_X * 2, listH);
  ctx.clip();
  ctx.translate(0, -this.sc);

  let ey = listTop;
  for (let i = 0; i < CHANGELOG.length; i++) {
    const e = CHANGELOG[i];
    const open = !!this.open[e.v];
    const h = hs[i];
    const lx = cx + PAD_X;

    /* 头行：版本号（14/700 字距 1）+ 日期（10.5）+ 右端 +/− */
    ctx.textAlign = 'left';
    ctx.font = T.serif(14, 700);
    ctx.fillStyle = open ? T.accent : T.ink;
    const bTxt = 'v' + e.v;
    UI.drawSpacedText(ctx, bTxt, lx + 2, P.baseline(ey + 12, 14), 1, 'left');
    const bW = UI.measureSpaced(ctx, bTxt, 1);

    ctx.font = T.sans(10.5, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, e.d || '', lx + 2 + bW + 9, P.baseline(ey + 12, 10.5), 0.5, 'left');

    ctx.textAlign = 'right';
    ctx.font = T.serif(15, 400);
    ctx.fillStyle = open ? T.accent : T.ink2;
    ctx.fillText(open ? '−' : '+', cx + cw - PAD_X - 4, P.baseline(ey + 12, 15));
    ctx.textAlign = 'left';

    this.hits.push({ type: 'entry', v: e.v, x: lx, y: ey, w: cw - PAD_X * 2, h: h, scroll: true });

    /* 脚注：序号在左，1.85 行高 */
    if (open) {
      ctx.font = T.serif(12.5, 400);
      ctx.fillStyle = T.ink2;
      let ny = ey + 12 + Math.max(14 * 1.4, 10.5 * 1.4) + 12;
      const notes = e.notes || [];
      for (let n = 0; n < notes.length; n++) {
        const lines = wrap(ctx, notes[n], this.noteW(cw));
        for (let k = 0; k < lines.length; k++) {
          if (k === 0) {
            ctx.font = T.serif(12, 400);
            ctx.fillStyle = T.gold;
            ctx.fillText((n + 1) + '.', lx + 3, P.baseline(ny, 12.5));
            ctx.fillStyle = T.ink2;
          }
          ctx.font = T.serif(12.5, 400);
          ctx.fillText(lines[k], lx + 22, P.baseline(ny, 12.5));
          ny += 12.5 * 1.85;
        }
      }
    }

    /* 分隔线 */
    ctx.fillStyle = T.line;
    ctx.fillRect(lx, ey + h - 1, cw - PAD_X * 2, 1);

    ey += h;
  }
  ctx.restore();

  /* 返回键贴在卡片底部 */
  const bw = cw - PAD_X * 2;
  const br = { x: cx + PAD_X, y: cy + ch - PAD_BOTTOM - BTN_H, w: bw, h: BTN_H };
  UI.fillRoundRect(ctx, br.x, br.y, br.w, br.h, 13, T.paper);
  UI.strokeRoundRect(ctx, br.x, br.y, br.w, br.h, 13, T.line, 1);
  ctx.textAlign = 'center';
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '返 回', midX, br.y + 27, 2, 'center');
  ctx.textAlign = 'left';
  this.hits.push({ type: 'logback', x: br.x, y: br.y, w: br.w, h: br.h });
};

/* ---------- 交互 ---------- */
/* 按下命中：沿革页的列表会滚动，带 scroll 标记的项要补上 sc 位移 */
About.prototype.pressAt = function (x, y) {
  for (let i = 0; i < this.hits.length; i++) {
    const h = this.hits[i];
    if (!h.pk) continue;
    const py = h.scroll ? y + this.sc : y;
    if (x < h.x || x > h.x + h.w || py < h.y || py > h.y + h.h) continue;
    return { pk: h.pk };
  }
  return null;
};

/* 返回 'close' 表示关闭浮层；其余自行处理并返回 true */
About.prototype.onTap = function (x, y) {
  for (let i = 0; i < this.hits.length; i++) {
    const h = this.hits[i];
    const py = h.scroll ? y + this.sc : y;
    if (x < h.x || x > h.x + h.w || py < h.y || py > h.y + h.h) continue;

    if (h.type === 'close') return 'close';
    if (h.type === 'ver') { this.view = 'log'; this.sc = 0; return true; }
    if (h.type === 'logback') { this.view = 'info'; return true; }
    if (h.type === 'entry') {
      this.open[h.v] = !this.open[h.v];
      return true;
    }
  }
  return true;   /* 卡外点击也吞掉，不穿透到首页 */
};

About.prototype.onDrag = function (dy) {
  if (this.view !== 'log') return false;
  const max = Math.max(0, this.listContentH - this.listH);
  if (max <= 0) return false;
  this.sc = UI.clamp(this.sc - dy, 0, max);
  return true;
};

module.exports = About;
