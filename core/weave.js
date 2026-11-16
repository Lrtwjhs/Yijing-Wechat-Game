/* 弈境 · 主题纹样层（照 App 版 <svg class="weave"> 逐字移植）
   App 是在 body 之上铺一层 position:fixed 的 SVG：五套纹样各按自己的单元平铺，
   再盖一层纸色的对角渐变（左上实、右下透），天青另有一层顶部釉光。
   Canvas 没有 pattern 填充器可用（createPattern 需要一张位图），这里按原坐标
   把图元画一遍：单元平铺到 402×874 的视框里，再整幅等比铺到屏上。

   性能：整屏约 70~100 笔极细线，每帧重画在低端机上会掉帧，
   故首次用到某主题时绘进离屏画布缓存，之后只 blit 一次。
   环境没有 wx.createOffscreenCanvas 时退回逐帧直画（仍正确，只是慢些）。 */

const { WEAVE } = require('./weave-data.js');
const S = require('./svgpath.js');
const T = require('../theme.js');

/* App 版每张 weave 的 viewBox，五套一致；preserveAspectRatio="none"，
   即横竖各自拉伸铺满，故这里也用非等比缩放 */
const VIEW_W = 402;
const VIEW_H = 874;

const MASK = [0, 0.80, 0.5, 0.50, 0.85, 0.18, 1, 0];   /* 对角遮罩：偏移/不透明度 */

let cached = { key: '', cv: null };
let offscreenBroken = false;

function hexA(hex, a) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

function themeOf(id) {
  for (let i = 0; i < WEAVE.length; i++) if (WEAVE[i].id === id) return WEAVE[i];
  return WEAVE[0];
}

/* 单个平铺单元：图元按原 DOM 顺序画，后画的压在上面 */
function tile(ctx, t, ox, oy) {
  const items = t.items;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    ctx.save();
    if (it.tx || it.ty) ctx.translate(ox + (it.tx || 0), oy + (it.ty || 0));
    else ctx.translate(ox, oy);
    if (it.rot) ctx.rotate(it.rot * Math.PI / 180);
    if (it.flip) ctx.scale(-1, 1);

    if (it.k === 'p') {
      const fill = it.fill && it.fill !== 'none' ? it.fill : null;
      if (fill) S.fillPath(ctx, it.d, fill);
      if (it.stroke) S.strokePath(ctx, it.d, it.stroke, it.w, it.cap || 'butt', 'round');
    } else if (it.k === 'c') {
      const fill = it.fill && it.fill !== 'none' ? it.fill : null;
      S.circle(ctx, it.cx, it.cy, it.r, fill, it.stroke || null, it.w || 1);
    } else if (it.k === 'l') {
      if (it.stroke) {
        ctx.beginPath();
        ctx.moveTo(it.x1, it.y1);
        ctx.lineTo(it.x2, it.y2);
        ctx.strokeStyle = it.stroke;
        ctx.lineWidth = it.w || 1;
        ctx.lineCap = it.cap || 'butt';
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/* 把整套纹样画在 (0,0)-(W,H) 的当前上下文里。
   opt.mask === false 时不盖对角遮罩 —— 校验里要靠它把「纹样本身」和「遮罩」分开量。 */
function paint(ctx, W, H, id, opt) {
  const t = themeOf(id);
  ctx.save();
  ctx.scale(W / VIEW_W, H / VIEW_H);

  const nx = Math.ceil(VIEW_W / t.w) + 1;
  const ny = Math.ceil(VIEW_H / t.h) + 1;
  for (let gy = 0; gy < ny; gy++) {
    for (let gx = 0; gx < nx; gx++) tile(ctx, t, gx * t.w, gy * t.h);
  }

  if (opt && opt.mask === false) { ctx.restore(); return; }

  /* 对角遮罩：纸色由左上 .80 渐隐到右下 0，让纹样从右下角透出来 */
  const g = ctx.createLinearGradient(0, 0, VIEW_W, VIEW_H);
  for (let i = 0; i < MASK.length; i += 2) g.addColorStop(MASK[i], hexA(T.paper, MASK[i + 1]));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.restore();
}

/* 天青专属：釉光。App 是 body::before 的一层径向高光，中心在屏顶上方 14%，
   横向半径 140%、纵向 62%，到 72% 处收干净 */
function sheen(ctx, W, H, id) {
  if (id !== 'tianqing') return;
  const rx = W * 1.4;
  const ry = H * 0.62;
  ctx.save();
  ctx.translate(W * 0.5, -H * 0.14);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, 'rgba(255,255,255,.5)');
  g.addColorStop(0.72, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  /* 缩放后纵向半径变成 rx，故按 rx 画方框再靠裁剪收边 */
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

function build(W, H, id, dpr) {
  if (offscreenBroken) return null;
  if (typeof wx === 'undefined' || typeof wx.createOffscreenCanvas !== 'function') return null;
  let cv;
  try {
    cv = wx.createOffscreenCanvas({ type: '2d', width: Math.round(W * dpr), height: Math.round(H * dpr) });
  } catch (e) {
    offscreenBroken = true;
    return null;
  }
  if (!cv) return null;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.scale(dpr, dpr);
  paint(g, W, H, id);
  return cv;
}

/* 屏内调用：铺完纸色后立刻调它，纹样在内容之下 */
function draw(ctx, W, H, id, dpr) {
  const key = id + '|' + W + '|' + H + '|' + (dpr || 2);
  if (cached.key !== key) {
    cached.cv = build(W, H, id, dpr || 2);
    cached.key = key;
  }
  if (cached.cv) ctx.drawImage(cached.cv, 0, 0, W, H);
  else paint(ctx, W, H, id);
  sheen(ctx, W, H, id);
}

/* 换主题时清缓存：新旧两套纹样不能混着用 */
function reset() {
  cached.key = '';
  cached.cv = null;
}

module.exports = { draw: draw, paint: paint, sheen: sheen, reset: reset, VIEW_W: VIEW_W, VIEW_H: VIEW_H };
