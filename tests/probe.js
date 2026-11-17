/* 排版探针：给 canvas 上下文打桩 fillText，把每一次文字绘制记成「字框」，
   供 check-layout 自动判定叠字、出界、撞胶囊。

   为什么不改业务代码：fillText 散在 6 个文件共 22 处，打桩一次全覆盖，
   以后新增文案也自动进观测网，不必记得去登记。

   宽度规则与 core/ui.js 的 charW 一致：全角字实测小于字号时一律按 1em 计。
   离屏环境里 serif 没有中文字形，measureText 只报到半个字号，正好复现安卓
   真机的回落情形——按测量值算字框会漏掉叠字，按 1em 算才看得见。 */

/* 与 core/ui.js 同规则，改那边要同步改这里 */
function fontPxOf(font) {
  const m = /([\d.]+)px/.exec(font || '');
  return m ? parseFloat(m[1]) : 0;
}

const FULL = /[\u2E80-\u9FFF\u3000-\u303F\uFF00-\uFFEF]/;

function textWidth(g, text, size) {
  let w = 0;
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const m = g.measureText(chars[i]).width;
    w += (size > 0 && m < size && FULL.test(chars[i])) ? size : m;
  }
  return w;
}

/* 字面竖直范围。alphabetic 基线取汉字常用的上 0.88 / 下 0.12 字身；
   只用于判断「两个框是否明显压到一起」，不追求与字形完全吻合。 */
function vertRange(baseline, y, size) {
  if (baseline === 'middle') return [y - size * 0.5, y + size * 0.5];
  if (baseline === 'top' || baseline === 'hanging') return [y, y + size];
  if (baseline === 'bottom' || baseline === 'ideographic') return [y - size, y];
  return [y - size * 0.88, y + size * 0.12];
}

function attach(g, opts) {
  opts = opts || {};
  const tag = opts.tag || '';
  /* 画布按 DPR 放大，getTransform 里含这一层；除回去才是逻辑坐标 */
  const dpr = opts.dpr || 1;
  const list = [];
  const seen = Object.create(null);
  const origFill = g.fillText.bind(g);
  const origStroke = g.strokeText ? g.strokeText.bind(g) : null;

  function record(text, x, y) {
    text = String(text);
    if (!text.replace(/\s/g, '')) return;
    const size = fontPxOf(g.font);
    if (!size) return;
    const font = g.font;
    /* 同一处 fill + stroke 会画两遍，按 (文, 位, 字体) 去重只留一条 */
    const key = text + '\u0001' + x.toFixed(2) + ',' + y.toFixed(2) + '\u0001' + font + '\u0001' + g.textAlign + g.textBaseline;
    if (seen[key]) return;
    seen[key] = 1;

    /* 绘制时可能处在 translate / scale 过的局部坐标系里（图标最明显），
       记录值必须先过当前变换矩阵才是屏幕坐标，否则会把正常元素误判出界。 */
    const t = g.getTransform ? g.getTransform() : null;
    const sx = (t ? Math.hypot(t.a, t.b) || 1 : 1) / dpr;
    const sy = (t ? Math.hypot(t.c, t.d) || 1 : 1) / dpr;
    const px = t ? (t.a * x + t.c * y + t.e) / dpr : x;
    const py = t ? (t.b * x + t.d * y + t.f) / dpr : y;

    const w = textWidth(g, text, size) * sx;
    const vs = size * sy;
    const align = g.textAlign;
    let x0 = px;
    if (align === 'center') x0 = px - w * 0.5;
    else if (align === 'right' || align === 'end') x0 = px - w;
    const vr = vertRange(g.textBaseline, py, vs);
    list.push({ text: text, x0: x0, x1: x0 + w, y0: vr[0], y1: vr[1], size: vs, tag: tag });
  }

  g.fillText = function (text, x, y, maxW) {
    record(text, x, y);
    return origFill(text, x, y, maxW);
  };
  if (origStroke) {
    g.strokeText = function (text, x, y, maxW) {
      record(text, x, y);
      return origStroke(text, x, y, maxW);
    };
  }

  return {
    list: list,
    detach: function () {
      g.fillText = origFill;
      if (origStroke) g.strokeText = origStroke;
    }
  };
}

/* 两框明显重叠：横竖方向都要超过 tol 才算，贴边不算 */
function overlap(a, b, tol) {
  const wx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const wy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return (wx > tol && wy > tol) ? { wx: wx, wy: wy } : null;
}

/* 全量两两比较。框数一般几十到两百，O(n²) 也就万级，够快。 */
function overlaps(list, tol) {
  tol = tol === undefined ? 0.5 : tol;
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const r = overlap(list[i], list[j], tol);
      if (r) out.push({ a: list[i], b: list[j], wx: r.wx, wy: r.wy });
    }
  }
  return out;
}

/* 出界：返回越界的字框，边距 slack 内算正常 */
function outside(list, W, H, safeTop, safeBottom, slack) {
  slack = slack === undefined ? 0.5 : slack;
  const st = safeTop || 0;
  const sb = (safeBottom === undefined || safeBottom === null) ? H : safeBottom;
  return list.filter(function (b) {
    return b.x0 < -slack || b.x1 > W + slack || b.y0 < st - slack || b.y1 > sb + slack;
  });
}

/* 与矩形相交（胶囊）：字框只要压进矩形就报 */
function hitRect(list, r) {
  if (!r) return [];
  return list.filter(function (b) {
    return !(b.x1 <= r.left || b.x0 >= r.right || b.y1 <= r.top || b.y0 >= r.bottom);
  });
}

module.exports = { attach: attach, overlaps: overlaps, outside: outside, hitRect: hitRect, textWidth: textWidth };
