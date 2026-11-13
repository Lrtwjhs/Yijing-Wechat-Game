/* 弈境 · Canvas 绘制工具
   小游戏没有 WXSS，圆角、字距、阴影这些样式能力只能自己画。 */

/* 圆角矩形路径（arcTo 版，半径自动收敛到半宽半高） */
function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, w, h, r, color) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function strokeRoundRect(ctx, x, y, w, h, r, color, width) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = color;
  ctx.lineWidth = width || 1;
  ctx.stroke();
}

/* 字距文本：Canvas 的 letterSpacing 在部分基础库缺失，逐字排版更稳。
   调用前 ctx.font 必须已设好，measureText 才准。 */
function measureSpaced(ctx, text, gap) {
  const chars = Array.from(String(text));
  let w = 0;
  for (let i = 0; i < chars.length; i++) w += ctx.measureText(chars[i]).width;
  return w + gap * Math.max(0, chars.length - 1);
}

/* align: 'left' | 'center' | 'right'，x 为对齐基准点，y 为基线 */
function drawSpacedText(ctx, text, x, y, gap, align) {
  const chars = Array.from(String(text));
  const total = measureSpaced(ctx, text, gap);
  let cx = x;
  if (align === 'center') cx = x - total * 0.5;
  else if (align === 'right') cx = x - total;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, y);
    cx += ctx.measureText(chars[i]).width + gap;
  }
  ctx.textAlign = prevAlign;
  return total;
}

/* 阴影包裹：小游戏的 shadowBlur 是真实模糊，卡片投影靠它 */
function withShadow(ctx, color, blur, offsetY, fn) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = offsetY || 0;
  fn();
  ctx.restore();
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/* 缓出，屏幕切换动画用 */
function easeOut(t) {
  return 1 - Math.pow(1 - t, 3);
}

module.exports = {
  roundRectPath: roundRectPath,
  fillRoundRect: fillRoundRect,
  strokeRoundRect: strokeRoundRect,
  measureSpaced: measureSpaced,
  drawSpacedText: drawSpacedText,
  withShadow: withShadow,
  clamp: clamp,
  lerp: lerp,
  easeOut: easeOut
};
