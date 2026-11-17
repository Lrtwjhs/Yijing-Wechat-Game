/* 二次确认浮层（通用）
   对自 App 版 index.html 的 .ccard / .ct / .cs / .cbtns / .cbtn2：
   宽 min(86vw,332)、圆角 22、内边距 26/22/22，正文按字宽自动折行；
   取消在左、确认在右，默认「取消」实心竹青（防误触），primary 时反转。
   对局页的确认与用户页的改名/删除共用同一形制，避免系统弹窗与自绘混用。 */

const T = require('../theme.js');
const UI = require('./ui.js');

const NO_LINE_START = '，。、；：！？）」』】》〉…—·,.!?;:)]}';
function wrapLines(ctx, text, maxW) {
  const out = [];
  const src = String(text == null ? '' : text).split('\n');
  for (let n = 0; n < src.length; n++) {
    const chars = Array.from(src[n]);
    let line = '';
    for (let i = 0; i < chars.length; i++) {
      const t = line + chars[i];
      if (ctx.measureText(t).width > maxW && line) {
        /* 避头点：标点不另起一行，跟着上一行悬挂（同浏览器 CJK 折行） */
        if (NO_LINE_START.indexOf(chars[i]) >= 0) {
          out.push(t);
          line = '';
        } else {
          out.push(line);
          line = chars[i];
        }
      } else {
        line = t;
      }
    }
    out.push(line);
  }
  return out;
}

function Confirm() {
  this.box = null;      /* { title, msg, highlight, okText, cancelText, primary, danger, onOk, onCancel } */
  this.rOk = null;
  this.rNo = null;
}

/* opt：title / msg / okText / cancelText（传 null 为单键）/ primary / danger / onOk / onCancel */
Confirm.prototype.open = function (opt) {
  this.box = {
    title: opt.title || '请确认',
    msg: opt.msg || '',
    highlight: opt.highlight || '',   /* 正文中要单独上朱色的一段（删除时的账户名） */
    okText: opt.okText || '确定',
    cancelText: opt.cancelText === undefined ? '取消' : opt.cancelText,
    primary: !!opt.primary,
    danger: !!opt.danger,      /* 破坏性操作：主键改纸底朱字（删除账户） */
    onOk: opt.onOk,
    onCancel: opt.onCancel
  };
};

Confirm.prototype.close = function () {
  this.box = null;
  this.rOk = null;
  this.rNo = null;
};

Confirm.prototype.on = function () { return !!this.box; };

/* 正文单行：可选把某段（如「账户名」）单独上朱色，其余仍灰；
   逐段量宽后整行居中，字距与正文一致 */
function drawMsgLine(ctx, text, hl, cx, y) {
  if (!hl || text.indexOf(hl) < 0) {
    UI.drawSpacedText(ctx, text, cx, y, 0.5, 'center');
    return;
  }
  const parts = text.split(hl);
  const segs = [];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i]) segs.push({ t: parts[i], accent: false });
    if (i < parts.length - 1) segs.push({ t: hl, accent: true });
  }
  let total = 0;
  for (let i = 0; i < segs.length; i++) total += UI.measureSpaced(ctx, segs[i].t, 0.5);
  let x = cx - total * 0.5;
  for (let i = 0; i < segs.length; i++) {
    ctx.fillStyle = segs[i].accent ? T.accent : T.ink2;
    UI.drawSpacedText(ctx, segs[i].t, x, y, 0.5, 'left');
    x += UI.measureSpaced(ctx, segs[i].t, 0.5);
  }
}

Confirm.prototype.draw = function (ctx, W, H) {
  const b = this.box;
  if (!b) return;

  ctx.fillStyle = T.overlay;
  ctx.fillRect(0, 0, W, H);

  const cw = Math.min(W * 0.86, 332);
  const padX = 22, padTop = 26, padBottom = 22;
  const innerW = cw - padX * 2;

  ctx.font = T.serif(12.5, 400);
  const msgLines = wrapLines(ctx, b.msg || '', innerW);
  const msgH = msgLines.length * 12.5 * 1.95;
  const titleH = 19 * 1.4;
  const btnH = 44;

  const ch = padTop + titleH + 10 + msgH + 22 + btnH + padBottom;

  const cx = (W - cw) * 0.5;
  const cy = (H - ch) * 0.5;

  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.22)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();

  ctx.textAlign = 'center';

  /* 标题 */
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  let y = cy + padTop + titleH * 0.5 + 6;
  UI.drawSpacedText(ctx, b.title || '请确认', W * 0.5, y, 1.5, 'center');

  /* 正文 */
  y = cy + padTop + titleH + 10;
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  for (let i = 0; i < msgLines.length; i++) {
    y += 12.5 * 1.95 * 0.72;
    drawMsgLine(ctx, msgLines[i], b.highlight, W * 0.5, y);
    y += 12.5 * 1.95 * 0.28;
  }

  const btnY = cy + ch - padBottom - btnH;
  const bw = (innerW - 10) * 0.5;
  const lx = cx + padX;
  const rx = cx + padX + bw + 10;

  const single = (b.cancelText === null);
  const okPrimary = b.primary || single;
  this.rNo = { x: lx, y: btnY, w: bw, h: btnH };
  this.rOk = { x: rx, y: btnY, w: bw, h: btnH };

  if (!single) {
    if (okPrimary) {
      UI.strokeRoundRect(ctx, lx, btnY, bw, btnH, 13, T.line, 1);
      ctx.fillStyle = T.ink2;
    } else {
      UI.fillRoundRect(ctx, lx, btnY, bw, btnH, 13, T.jade);
      ctx.fillStyle = T.jadeInk;
    }
    ctx.font = T.sans(14, 400);
    UI.drawSpacedText(ctx, b.cancelText || '取消', lx + bw * 0.5, btnY + 28, 2, 'center');
  }

  if (okPrimary || single) {
    const ox = single ? lx : rx;
    const ow = single ? innerW : bw;
    this.rOk = { x: ox, y: btnY, w: ow, h: btnH };
    ctx.font = T.sans(14, 400);
    if (b.danger) {
      /* 删除这类破坏性主键：纸底 + 朱色描边与朱字，不抢眼但明确 */
      UI.fillRoundRect(ctx, ox, btnY, ow, btnH, 13, T.paper);
      UI.strokeRoundRect(ctx, ox, btnY, ow, btnH, 13, T.accentLine, 1);
      ctx.fillStyle = T.accent;
    } else {
      UI.fillRoundRect(ctx, ox, btnY, ow, btnH, 13, T.jade);
      ctx.fillStyle = T.jadeInk;
    }
    UI.drawSpacedText(ctx, b.okText || '确定', ox + ow * 0.5, btnY + 28, 2, 'center');
  } else {
    /* 非主键位也可能是破坏性操作（删除）：描边与字都转朱色 */
    UI.strokeRoundRect(ctx, rx, btnY, bw, btnH, 13, b.danger ? T.accentLine : T.line, 1);
    ctx.font = T.sans(14, 400);
    ctx.fillStyle = b.danger ? T.accent : T.ink2;
    UI.drawSpacedText(ctx, b.okText || '确定', rx + bw * 0.5, btnY + 28, 2, 'center');
  }
  ctx.textAlign = 'left';
};

/* 命中：点按钮外的空白不关窗（与 App 版 modal 同口径）。返回 true 表示已消费 */
Confirm.prototype.tap = function (x, y) {
  const b = this.box;
  if (!b) return false;
  const inRect = function (r) {
    return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  };
  if (inRect(this.rOk)) {
    const fn = b.onOk;
    this.close();
    if (fn) { try { fn(); } catch (e) {} }
    return true;
  }
  if (b.cancelText !== null && inRect(this.rNo)) {
    const fn = b.onCancel;
    this.close();
    if (fn) { try { fn(); } catch (e) {} }
    return true;
  }
  return true;
};

module.exports = Confirm;
