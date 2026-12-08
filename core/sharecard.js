/* 弈境 · 分享卡（5:4）
   微信的分享图默认取当前画面再裁 5:4，裁哪儿由微信决定；这里改成自己出一张
   正好 5:4 的卡，交给 onShareAppMessage 的 imageUrl，裁切从此可控。

   时序上的硬约束：分享回调必须同步返回 { title, imageUrl }，而 toTempFilePath
   是异步的。故图不能等分享时才画，改为「进对局 / 终局 / 回首页」预先出图并缓存，
   分享时直接取缓存路径。出图失败（宿主不支持离屏画布）就退回原来的「不给图」，
   行为与改动前一致。

   卡的构成：左侧 300×300 棋面（engine.draw 直接画进卡里），右侧竖排
   「弈境」+ 一枚「棋游」小印 + 竖排棋种名，棋面下方一行小字（境界 · 手数 / 胜负）。
   非对局场景（首页）没有棋面，出居中品牌卡。 */

const T = require('../theme.js');
const UI = require('./ui.js');

const W = 500;          /* 逻辑尺寸：500×400 正好 5:4 */
const H = 400;
const SCALE = 2;        /* 出图 1000×800，微信按 5:4 直接收，不再裁 */

let cv = null;          /* 离屏画布，只建一次 */
let src = '';           /* 已出好的临时文件路径；空串表示还没有可用的图 */
let seq = 0;            /* 出图序号：只让最后一次落盘，旧图不覆盖新图 */

function usable(c, w, h) {
  if (!c || typeof c.getContext !== 'function' || typeof c.toTempFilePath !== 'function') return false;
  try { c.width = w; c.height = h; } catch (e) {}
  return c.width === w && c.height === h;
}

/* 优先 createOffscreenCanvas；不支持或导出不了图，再试 createCanvas（小游戏里
   第二次调用才是离屏画布）。都不行就返回 null，调用方静默跳过。 */
function pickCanvas() {
  if (cv) return cv;
  if (typeof wx === 'undefined' || !wx) return null;
  const w = W * SCALE, h = H * SCALE;
  let c = null;
  if (typeof wx.createOffscreenCanvas === 'function') {
    try { c = wx.createOffscreenCanvas({ type: '2d', width: w, height: h }); } catch (e) { c = null; }
    if (!usable(c, w, h)) c = null;
  }
  if (!c && typeof wx.createCanvas === 'function') {
    /* 测试里的假 wx 会返回上屏画布，它没有 toTempFilePath —— usable 会挡掉，
       所以这条兜底不会在离屏校验里把主画面画花 */
    let cand = null;
    try { cand = wx.createCanvas(); } catch (e) { cand = null; }
    if (usable(cand, w, h)) c = cand;
  }
  if (!c) return null;
  cv = c;
  return cv;
}

function vText(g, text, cx, base, size, step) {
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const chars = Array.from(String(text));
  for (let i = 0; i < chars.length; i++) {
    g.fillText(chars[i], cx, base + i * step);
  }
}

/* 竖排「弈境」：与首页同口径，按标题字加 0.6/36 描边补墨量 */
function vTitle(g, cx, base, size) {
  g.font = T.title(size, 400);
  g.fillStyle = T.ink;
  g.strokeStyle = T.ink;
  g.lineWidth = T.STAKE * (size / 36);
  const chars = ['弈', '境'];
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  for (let i = 0; i < chars.length; i++) {
    const y = base + i * (size + 4);
    g.fillText(chars[i], cx, y);
    g.strokeText(chars[i], cx, y);
  }
  return base + (size + 4) * chars.length;
}

function stamp(g, cx, top) {
  UI.nameStamp(g, {
    x: cx - 11, y: top, w: 22, h: 34,
    chars: '棋游', size: 12, gap: 3.2,
    font: T.title(12, 400), ink: T.ink
  });
}

/* 朱印「弈」：与首页右上角同一形制（圆角朱底 + 米白内框 + 京華白字），
   按 size/52 等比缩放，略去首页的按压缩放 */
function redSeal(g, cx, top, size) {
  const k = size / 52;
  const x = cx - size * 0.5;
  const cy = top + size * 0.5;
  g.save();
  g.translate(cx, cy);
  g.rotate(-4 * Math.PI / 180);
  g.translate(-cx, -cy);

  UI.withShadow(g, T.accentGlow, 12 * k, 4 * k, function () {
    UI.fillRoundRect(g, x, top, size, size, 10 * k, T.seal);
  });

  g.strokeStyle = 'rgba(251,247,239,.75)';
  g.lineWidth = 1.5 * k;
  UI.roundRectPath(g, cx - 20 * k, cy - 20 * k, 40 * k, 40 * k, 5 * k);
  g.stroke();

  g.font = T.title(27 * k, 400);
  g.fillStyle = T.sealInk;
  g.strokeStyle = T.sealInk;
  g.lineWidth = T.SEAL_STAKE * k;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('弈', cx, cy + 1 * k);
  g.strokeText('弈', cx, cy + 1 * k);
  g.restore();
}

function frame(g) {
  g.strokeStyle = T.goldLine;
  g.lineWidth = 1;
  g.strokeRect(10.5, 10.5, W - 21, H - 21);
}

function paintGame(g, o) {
  const S = 300;
  o.engine.draw(g, { x: 26, y: 50, w: S, h: S });

  g.font = T.sans(12, 400);
  g.fillStyle = T.ink2;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  UI.drawSpacedText(g, o.line || '', 26, 374, 1, 'left');

  /* 右列居中于「棋面右缘(326) ↔ 内框右缘(490)」之间，不是整张卡的中线 */
  const cx = 404;
  const after = vTitle(g, cx, 72, 42);
  stamp(g, cx, after + 6);
  g.font = T.kai(14, 400);
  g.fillStyle = T.ink;
  vText(g, o.game || '', cx, after + 78, 14, 21);
}

function paintBrand(g) {
  const size = 54;
  g.font = T.title(size, 400);
  g.fillStyle = T.ink;
  g.strokeStyle = T.ink;
  g.lineWidth = T.STAKE * (size / 36);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const total = UI.measureSpaced(g, '弈境', 8);
  const x = (W - total - 34) * 0.5;
  /* 竖向节奏按 8dp 网格分层：标题→诗句 48，诗句→副题 16、副题→印 16。
     标题自成一组，诗句与副题、朱印收成落款；有主有次，又不像原来空 63 那样断成两截 */
  const base = 152;
  g.fillText('弈', x, base);
  g.strokeText('弈', x, base);
  const wYi = g.measureText('弈').width;
  g.fillText('境', x + wYi + 8, base - 1.1);
  g.strokeText('境', x + wYi + 8, base - 1.1);
  stamp(g, x + total + 24, base + 3.5 - 40);

  g.font = T.serif(15, 400);
  g.fillStyle = T.ink2;
  UI.drawSpacedText(g, '闲敲棋子落灯花', W * 0.5, 221, 10, 'center');
  g.font = T.sans(10.5, 400);
  UI.drawSpacedText(g, '方寸之间 · 自有天地', W * 0.5, 250, 3, 'center');

  /* 朱印「弈」：落在副题之下收住整组字，像书画落款，不插进标题与诗句之间 */
  redSeal(g, W * 0.5, 268, 26);
}

function paint(g, o) {
  /* 每次重画都重设变换：设过 width/height 的画布矩阵会被清回单位阵 */
  g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  g.globalAlpha = 1;
  g.fillStyle = T.paper;
  g.fillRect(0, 0, W, H);
  frame(g);
  if (o.engine) paintGame(g, o);
  else paintBrand(g);
}

/* 出图。o = { engine?, game?, line? }；engine 为空即品牌卡。
   失败/宿主不支持时不改 src（沿用上一张），首次失败就是没有 imageUrl。 */
function make(o) {
  const c = pickCanvas();
  if (!c) return false;
  let g = null;
  try { g = c.getContext('2d'); } catch (e) { g = null; }
  if (!g) return false;
  try { paint(g, o || {}); } catch (e) { return false; }

  const my = ++seq;
  try {
    c.toTempFilePath({
      x: 0, y: 0, width: W * SCALE, height: H * SCALE,
      destWidth: W * SCALE, destHeight: H * SCALE,
      fileType: 'jpg', quality: 0.92,
      success: function (res) {
        if (my !== seq) return;              /* 期间又画了更新的一张，这张作废 */
        src = (res && res.tempFilePath) || '';
      },
      fail: function () {}
    });
  } catch (e) {
    return false;
  }
  return true;
}

function path() { return src; }

/* 只给测试用：忘掉缓存，回到「还没有图」 */
function clear() { src = ''; seq++; }

module.exports = {
  W: W, H: H, SCALE: SCALE,
  make: make,
  path: path,
  clear: clear
};
