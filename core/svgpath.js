/* 弈境 · SVG path 解析与绘制
   原因：App 版首页五棋图标、象棋棋子、印章全是 SVG path。小游戏没有 SVG，
   只能把 path 的 d 串在 Canvas 上重放。这里实现 M/L/H/V/C/Q/A/Z 七种指令，
   够覆盖弈境现有的全部 path（无 S/T 弧线简写）。

   坐标系：调用方先 translate/scale 到目标位置，本模块按原始坐标系落笔。 */

function tokenize(d) {
  const out = [];
  const re = /([MmLlHhVvCcQqAaZz])|([-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?)/g;
  let m;
  while ((m = re.exec(d)) !== null) {
    if (m[1]) out.push(m[1]);
    else out.push(parseFloat(m[2]));
  }
  return out;
}

/* 端点式椭圆弧 → 中心式（W3C SVG 实现附录 F.6），再交给 ctx.ellipse */
function arcSegment(ctx, x1, y1, rx, ry, rotDeg, largeArc, sweep, x2, y2) {
  if (rx === 0 || ry === 0) { ctx.lineTo(x2, y2); return; }
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = rotDeg * Math.PI / 180;
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);

  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosP * dx2 + sinP * dy2;
  const y1p = -sinP * dx2 + cosP * dy2;

  let rx2 = rx * rx;
  let ry2 = ry * ry;
  const lam = (x1p * x1p) / rx2 + (y1p * y1p) / ry2;
  if (lam > 1) {
    const s = Math.sqrt(lam);
    rx *= s; ry *= s;
    rx2 = rx * rx; ry2 = ry * ry;
  }

  const den = rx2 * y1p * y1p + ry2 * x1p * x1p;
  let coef = Math.sqrt(Math.max(0, (rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p) / den));
  if (largeArc === sweep) coef = -coef;

  const cxp = coef * (rx * y1p) / ry;
  const cyp = coef * -(ry * x1p) / rx;
  const cx = cosP * cxp - sinP * cyp + (x1 + x2) / 2;
  const cy = sinP * cxp + cosP * cyp + (y1 + y2) / 2;

  function angle(ux, uy, vx, vy) {
    const dot = ux * vx + uy * vy;
    const len = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
    let a = Math.acos(Math.max(-1, Math.min(1, dot / (len || 1))));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  }

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;

  const t1 = angle(1, 0, ux, uy);
  let dt = angle(ux, uy, vx, vy);
  if (!sweep && dt > 0) dt -= Math.PI * 2;
  if (sweep && dt < 0) dt += Math.PI * 2;

  ctx.ellipse(cx, cy, rx, ry, phi, t1, t1 + dt, dt < 0);
}

/* 把 d 串走成当前路径（不 fill/stroke，由调用方决定） */
function tracePath(ctx, d) {
  const t = tokenize(d);
  let i = 0;
  let cmd = '';
  let cx = 0, cy = 0, sx = 0, sy = 0;

  ctx.beginPath();

  while (i < t.length) {
    if (typeof t[i] === 'string') { cmd = t[i]; i++; }
    if (!cmd) break;

    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();

    if (C === 'M') {
      let x = t[i++], y = t[i++];
      if (rel) { x += cx; y += cy; }
      ctx.moveTo(x, y);
      cx = x; cy = y; sx = x; sy = y;
      cmd = rel ? 'l' : 'L';           /* M 后续的点按直线处理 */
    } else if (C === 'L') {
      let x = t[i++], y = t[i++];
      if (rel) { x += cx; y += cy; }
      ctx.lineTo(x, y);
      cx = x; cy = y;
    } else if (C === 'H') {
      let x = t[i++];
      if (rel) x += cx;
      ctx.lineTo(x, cy);
      cx = x;
    } else if (C === 'V') {
      let y = t[i++];
      if (rel) y += cy;
      ctx.lineTo(cx, y);
      cy = y;
    } else if (C === 'C') {
      let x1 = t[i++], y1 = t[i++], x2 = t[i++], y2 = t[i++], x = t[i++], y = t[i++];
      if (rel) { x1 += cx; y1 += cy; x2 += cx; y2 += cy; x += cx; y += cy; }
      ctx.bezierCurveTo(x1, y1, x2, y2, x, y);
      cx = x; cy = y;
    } else if (C === 'Q') {
      let x1 = t[i++], y1 = t[i++], x = t[i++], y = t[i++];
      if (rel) { x1 += cx; y1 += cy; x += cx; y += cy; }
      ctx.quadraticCurveTo(x1, y1, x, y);
      cx = x; cy = y;
    } else if (C === 'A') {
      const rx = t[i++], ry = t[i++], rot = t[i++];
      const laf = t[i++], swf = t[i++];
      let x = t[i++], y = t[i++];
      if (rel) { x += cx; y += cy; }
      arcSegment(ctx, cx, cy, rx, ry, rot, laf, swf, x, y);
      cx = x; cy = y;
    } else if (C === 'Z') {
      ctx.closePath();
      cx = sx; cy = sy;
    } else {
      i++;                              /* 未知指令跳过，避免死循环 */
    }
  }
}

/* ---------- 便捷绘制（颜色为当前主题值，直接传色值） ---------- */

function fillPath(ctx, d, fill) {
  tracePath(ctx, d);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokePath(ctx, d, stroke, width, cap, join) {
  tracePath(ctx, d);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width || 1;
  ctx.lineCap = cap || 'butt';
  ctx.lineJoin = join || 'miter';
  ctx.stroke();
}

function fillStrokePath(ctx, d, fill, stroke, width, join) {
  tracePath(ctx, d);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width || 1;
    ctx.lineJoin = join || 'miter';
    ctx.stroke();
  }
}

function circle(ctx, cx, cy, r, fill, stroke, width) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width || 1;
    ctx.stroke();
  }
}

module.exports = {
  tracePath: tracePath,
  fillPath: fillPath,
  strokePath: strokePath,
  fillStrokePath: fillStrokePath,
  circle: circle
};
