/* 「放弃存储」按钮配色再选：淡玉实底 / 暖灰实底 / 玉青描边 / 墨线描边 */
const path = require('path');
const fs = require('fs');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');
const T = require(path.join(ROOT, 'theme.js'));
const UI = require(path.join(ROOT, 'core/ui.js'));

const W = 375, H = 392, DPR = 2;
const cv = createCanvas(W * DPR, H * DPR);
const ctx = cv.getContext('2d');
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

ctx.fillStyle = T.paper;
ctx.fillRect(0, 0, W, H);
UI.fillRoundRect(ctx, 16, 14, W - 32, H - 28, 20, T.card);

function btn(y, kind) {
  const x = 32, w = W - 44, h = 38;
  if (kind === 'jadeFill') {
    UI.fillRoundRect(ctx, x, y, w, h, 11, T.jadeSoft);
    ctx.fillStyle = T.jade;
  } else if (kind === 'warmFill') {
    UI.fillRoundRect(ctx, x, y, w, h, 11, T.card2);
    ctx.fillStyle = T.ink;
  } else if (kind === 'jadeLine') {
    UI.strokeRoundRect(ctx, x, y, w, h, 11, T.jadeLine, 1);
    ctx.fillStyle = T.jade;
  } else {
    UI.strokeRoundRect(ctx, x, y, w, h, 11, T.inkLine, 1);
    ctx.fillStyle = T.ink;
  }
  ctx.font = T.serif(12.5, 400);
  ctx.textAlign = 'center';
  UI.drawSpacedText(ctx, '放 弃 存 储', x + w * 0.5, y + 24, 3, 'center');
}

function cap(y, text) {
  ctx.font = T.sans(9, 400);
  ctx.fillStyle = T.ink2;
  ctx.textAlign = 'left';
  ctx.fillText(text, 32, y);
}

ctx.textAlign = 'center';
ctx.font = T.serif(15, 700);
ctx.fillStyle = T.ink;
UI.drawSpacedText(ctx, '放 弃 存 储 · 再选', W * 0.5, 44, 2, 'center');

cap(76, 'A 淡玉实底：玉青淡底 + 玉字，温和，但略像次要确认');
btn(84, 'jadeFill');
cap(146, 'B 暖灰实底：纸灰底 + 墨字，最安静，像个「退一步」的钮');
btn(154, 'warmFill');
cap(216, 'C 玉青描边：玉色细边 + 玉字，有颜色，比描金清透');
btn(224, 'jadeLine');
cap(286, 'D 墨线描边：墨色细边 + 墨字，无彩色，层级清楚');
btn(294, 'line');

fs.writeFileSync(path.join(__dirname, '放弃存储-配色对比.png'), cv.toBuffer('image/png'));
console.log('放弃存储-配色对比.png');
