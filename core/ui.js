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

/* 从 ctx.font 串里取字号 */
function fontPx(ctx) {
  const m = /([\d.]+)px/.exec(ctx.font || '');
  return m ? parseFloat(m[1]) : 0;
}

/* 单字前进量。中文全角字在排版上就是 1em 见方，前进量按字号算最稳。
   安卓真机（Mi 10 / 微信 8.0.80）实测：serif 串回落后 measureText 只报到
   0.8 个字号，而 fillText 实际画满 1 个字号，逐字排版于是叠字（「新增账号」
   浮层已复现）。故全角字一律不低于字号；西文仍按测量值。 */
function charW(ctx, ch, size) {
  const w = ctx.measureText(ch).width;
  if (size > 0 && w < size && /[\u2E80-\u9FFF\u3000-\u303F\uFF00-\uFFEF]/.test(ch)) {
    return size;
  }
  return w;
}

/* 字距文本：Canvas 的 letterSpacing 在部分基础库缺失，逐字排版更稳。
   调用前 ctx.font 必须已设好，measureText 才准。 */
function measureSpaced(ctx, text, gap) {
  const chars = Array.from(String(text));
  const size = fontPx(ctx);
  let w = 0;
  for (let i = 0; i < chars.length; i++) w += charW(ctx, chars[i], size);
  return w + gap * Math.max(0, chars.length - 1);
}

/* align: 'left' | 'center' | 'right'，x 为对齐基准点，y 为基线 */
function drawSpacedText(ctx, text, x, y, gap, align) {
  const chars = Array.from(String(text));
  const size = fontPx(ctx);
  const total = measureSpaced(ctx, text, gap);
  /* 无字距时整串一次画：保留数字的字偶间距与整串栅格，逐字画会让「2026-11-18」这类
     数字串出现忽宽忽窄的错觉。含冒号时按冒号切段：字体里冒号右边界过窄，后一位数字
     会贴上来（时间「23:00」看着像重叠），每段整体绘制、段间补 0.8px */
  if (!gap) {
    const s = String(text);
    const prevA = ctx.textAlign;
    if (s.indexOf(':') < 0 && s.indexOf('-') < 0) {
      ctx.textAlign = align === 'center' ? 'center' : (align === 'right' ? 'right' : 'left');
      ctx.fillText(s, x, y);
      ctx.textAlign = prevA;
      return total;
    }
    /* 小字号下 ASCII 标点的左右边距近乎为零，夹在两位数字之间会贴上去。
       冒号与连字符各自占一格，左宽右窄地给光：拉丁字体的标点天然靠左，
       两侧等距反而看着右空。数字仍按整串画，保留字偶距 */
    const TOK = {
      ':': { l: 0.9, r: 0.3, cell: 0.34 },
      '-': { l: 0.3, r: 0.3, cell: 0 }
    };
    const items = [];
    let run = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (TOK[ch]) {
        if (run) { items.push({ t: 'run', s: run }); run = ''; }
        items.push({ t: 'sep', s: ch });
      } else run += ch;
    }
    if (run) items.push({ t: 'run', s: run });

    const advOf = function (it) {
      if (it.t === 'run') return ctx.measureText(it.s).width;
      const k = TOK[it.s];
      const gw = ctx.measureText(it.s).width;
      return Math.max(gw, size * k.cell) + k.l + k.r;
    };
    let w = 0;
    for (let i = 0; i < items.length; i++) w += advOf(items[i]);
    let cx = x;
    if (align === 'center') cx = x - w * 0.5;
    else if (align === 'right') cx = x - w;
    ctx.textAlign = 'left';
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.t === 'run') {
        ctx.fillText(it.s, cx, y);
        cx += ctx.measureText(it.s).width;
      } else {
        const k = TOK[it.s];
        const gw = ctx.measureText(it.s).width;
        const cell = Math.max(gw, size * k.cell);
        ctx.fillText(it.s, cx + k.l + (cell - gw) * 0.5, y);
        cx += cell + k.l + k.r;
      }
    }
    ctx.textAlign = prevA;
    return w;
  }
  let cx = x;
  if (align === 'center') cx = x - total * 0.5;
  else if (align === 'right') cx = x - total;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, y);
    cx += charW(ctx, chars[i], size) + gap;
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

/* 物理像素对齐：棋盘缩放到屏宽后坐标常带小数，1px 线落在半像素上会被
   抗锯齿摊成两条淡边，看起来发虚。线宽取整到物理像素，坐标吸到线心：
   奇数宽对齐到 x.5，偶数宽对齐到整数，边缘才落在像素边界上。
   棋盘绘制都是等比缩放，x/y 分别取当前变换的 a/d 当设备比例；平移量 e/f
   必须一起算——棋盘常 translate 到带小数的位置，只吸局部坐标仍会落半像素。 */
function crisp(ctx, lw) {
  const m = (ctx.getTransform && ctx.getTransform()) || null;
  const sx = m && Math.abs(m.a) > 0 ? Math.abs(m.a) : 1;
  const sy = m && Math.abs(m.d) > 0 ? Math.abs(m.d) : 1;
  const tx = (m && m.e) || 0;
  const ty = (m && m.f) || 0;
  const pw = Math.max(1, Math.round((+lw || 1) * sx));
  const off = (pw % 2) ? 0.5 : 0;
  return {
    lw: pw / sx,
    x: function (v) { return (Math.round(v * sx + tx) + off - tx) / sx; },
    y: function (v) { return (Math.round(v * sy + ty) + off - ty) / sy; }
  };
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

/* ---------- 入场动效 ----------
   对自 App 版 CSS `animation: rise .42s ease both` + 行内 `animation-delay: i*55ms`：
   行自下方 10px 浮起并淡入。返回 { a: 透明度, dy: 下移量, done: 是否已结束 }，
   调用方按 a/dy 自行 save/translate/restore。CSS 的 `ease` 约为
   cubic-bezier(.25,.1,.25,1)，这里用同形三次曲线近似。 */
const RISE_MS = 420;
const RISE_DELAY = 55;
const RISE_DY = 10;

function easeStd(t) {
  /* 三次贝塞尔的纵坐标近似：起步略缓、中段快、末段收 */
  const u = 1 - t;
  return 1 - (u * u * u * 0.62 + u * u * 0.3 + u * 0.08);
}

function rise(born, i) {
  const t = (Date.now() - (born || 0) - (i || 0) * RISE_DELAY) / RISE_MS;
  if (t <= 0) return { a: 0, dy: RISE_DY, done: false };
  if (t >= 1) return { a: 1, dy: 0, done: true };
  const e = easeStd(t);
  return { a: e, dy: (1 - e) * RISE_DY, done: false };
}

/* 入场是否还在进行：屏内的 animating() 用它决定要不要继续逐帧重绘 */
function rising(born, n) {
  return Date.now() - (born || 0) < RISE_MS + (n || 0) * RISE_DELAY + 16;
}

/* ---------- 按压缩放 ----------
   对自 App 版 CSS 的两条口径：
     `.gcard:active{transform:scale(.978)}` + `transition:transform .13s ease`
   即按下 130ms 收到最小、抬手 130ms 弹回，不是瞬间跳变。小游戏没有 CSS，
   只能自己算强度 p(0..1)，绘制时围绕块心套 1-(1-min)*p。

   用法：
     绘制可点块 → pressAround(ctx, 'game:gomoku', cx, cy, 0.978, function () { ... });
     触摸侧   → 触摸开始 pickPress(hits, x, y, scroll) 得 { pk }，press.begin(pk)；
                抬手 / 取消 / 转为拖动时 press.end()。
   主循环每帧调一次 press.tick()，并据 press.busy() 决定是否继续重绘。 */
const PRESS_MS = 130;
let pressKey = null;      /* 当前按住的那块 */
let pressLast = null;     /* 最近涉及的键：抬手后靠它把剩余强度淡回去 */
let pressP = 0;           /* 按压强度 0..1 */
let pressAt = 0;

function pressBegin(key) {
  /* 换了一块按下时把强度归零：否则新块会以旧块残留的强度起手，看着像"一按就到位"。
     旧块此刻已不再匹配（pressLast 换成新键），归零不会让它闪一下。 */
  if (key && key !== (pressKey || pressLast)) pressP = 0;
  if (key) { pressKey = key; pressLast = key; }
  pressAt = Date.now();
}

function pressEnd() {
  pressKey = null;
  pressAt = Date.now();
}

function pressTick() {
  const now = Date.now();
  const dt = Math.min(200, Math.max(0, now - pressAt));
  pressAt = now;
  const target = pressKey ? 1 : 0;
  const step = dt / PRESS_MS;
  if (pressP < target) pressP = Math.min(target, pressP + step);
  else if (pressP > target) pressP = Math.max(target, pressP - step);
  if (pressP === 0 && !pressKey) pressLast = null;
}

function pressAmt(key) {
  return (key && key === (pressKey || pressLast)) ? pressP : 0;
}

function pressBusy() {
  return pressP > 0 || !!pressKey;
}

/* 换屏时清零：否则刚点过的键名（back / homebtn 等）会在新屏上闪一下按下态 */
function pressReset() {
  pressKey = null;
  pressLast = null;
  pressP = 0;
}

/* 当前缩放比：不在按压的块恒为 1，不额外 save/restore */
function pressScale(key, min) {
  const a = pressAmt(key);
  return a ? 1 - (1 - (min || 0.978)) * a : 1;
}

/* 围绕 (cx,cy) 缩放后执行绘制；未按压时直通，不产生额外开销 */
function pressAround(ctx, key, cx, cy, min, fn) {
  const s = pressScale(key, min);
  if (s === 1) { fn(); return; }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
  fn();
  ctx.restore();
}

/* 命中查询：hits 里带 pk 的项才参与按压（页头钮、控条、行、结算键各有其键）。
   fixed 为页头这类不随滚动移动的项，scroll 为当前滚动位移。 */
function pickPress(hits, x, y, scroll) {
  if (!hits || !hits.length) return null;
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (!h.pk) continue;
    const py = h.fixed ? y : y + (scroll || 0);
    if (x < h.x || x > h.x + h.w || py < h.y || py > h.y + h.h) continue;
    return h;
  }
  return null;
}

/* 附名小印：手钤边栏 + 竖排两字，首页与关于页共用，尺寸按 w/21 等比缩放。
   边栏不用几何矩形，四个细节缺一个就露"UI 感"：
   ① 四角半径各异（基准 3.2/2.5/3.5/2.7），统一圆角会读成控件；
   ② 四边中段偏移收在 0.5 内，只要「线不齐」，不要「框鼓成枕头」；
   ③ 0.95 细线 + 极淡外晕，两遍等粗只会更黑更硬；
   ④ 整枚斜 1.2°，手钤不可能端正。
   字用调用方给的 font（京華老宋），描边按标题 0.6/36px 等比折算。 */
function nameStamp(ctx, o) {
  const w = o.w, h = o.h;
  const k = w / 21;
  const chars = o.chars || '棋游';
  const size = o.size;
  const gap = o.gap == null ? 3.2 : o.gap;
  ctx.save();
  const bcx = o.x + w * 0.5, bcy = o.y + h * 0.5;
  ctx.translate(bcx, bcy);
  ctx.rotate(-1.2 * Math.PI / 180);
  ctx.translate(-bcx, -bcy);
  ctx.strokeStyle = o.ink;
  const path = function () {
    const x = o.x, y = o.y;
    const rTL = 3.2 * k, rTR = 2.5 * k, rBR = 3.5 * k, rBL = 2.7 * k;
    ctx.beginPath();
    ctx.moveTo(x + rTL, y);
    ctx.quadraticCurveTo(x + w * 0.5, y - 0.28 * k, x + w - rTR, y);
    ctx.quadraticCurveTo(x + w + 0.08 * k, y - 0.06 * k, x + w, y + rTR);
    ctx.quadraticCurveTo(x + w - 0.44 * k, y + h * 0.5, x + w, y + h - rBR);
    ctx.quadraticCurveTo(x + w + 0.06 * k, y + h + 0.06 * k, x + w - rBR, y + h);
    ctx.quadraticCurveTo(x + w * 0.5, y + h + 0.5 * k, x + rBL, y + h);
    ctx.quadraticCurveTo(x - 0.06 * k, y + h - 0.06 * k, x, y + h - rBL);
    ctx.quadraticCurveTo(x - 0.4 * k, y + h * 0.5, x, y + rTL);
    ctx.quadraticCurveTo(x - 0.08 * k, y + 0.06 * k, x + rTL, y);
    ctx.closePath();
  };
  ctx.globalAlpha = 0.08;
  ctx.lineWidth = 2.4 * k;
  path();
  ctx.stroke();
  ctx.globalAlpha = 0.94;
  ctx.lineWidth = 0.95 * k;
  path();
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = o.ink;
  ctx.strokeStyle = o.ink;
  ctx.lineWidth = 0.6 * (size / 36);
  ctx.font = o.font;
  ctx.textAlign = 'center';
  /* 不用 'middle'：它按字体的 ascent/descent 定位，而汉字墨迹并不在字身框
     正中，京華老宋尤其明显。也不能按字号等比推一个固定 em 比例——实测 12px
     与 8.66px 两枚印的偏心方向相反（一个偏上、一个偏下），说明底缘偏移里
     含有一个近似恒定的像素量（像素对齐所致），比例式在小字号会失准。
     故用 12px 与 8.66px 两处"上下留白相等"反推的线性式：中心距基线 0.66F-3.42。 */
  ctx.textBaseline = 'alphabetic';
  const totalH = size * chars.length + gap * (chars.length - 1);
  const padY = (h - totalH) * 0.5;
  const mx = o.x + w * 0.5;
  const rise = 0.66 * size - 3.42;
  let by = o.y + padY + size * 0.5 + rise;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], mx, by);
    ctx.strokeText(chars[i], mx, by);
    by += size + gap;
  }
  ctx.restore();
}

module.exports = {
  nameStamp: nameStamp,
  roundRectPath: roundRectPath,
  fillRoundRect: fillRoundRect,
  strokeRoundRect: strokeRoundRect,
  measureSpaced: measureSpaced,
  drawSpacedText: drawSpacedText,
  withShadow: withShadow,
  crisp: crisp,
  clamp: clamp,
  lerp: lerp,
  easeOut: easeOut,
  rise: rise,
  rising: rising,
  press: {
    begin: pressBegin,
    end: pressEnd,
    tick: pressTick,
    amt: pressAmt,
    busy: pressBusy,
    reset: pressReset,
    scale: pressScale,
    around: pressAround,
    pick: pickPress
  }
};
