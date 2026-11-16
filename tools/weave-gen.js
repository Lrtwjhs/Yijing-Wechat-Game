/* 从 App 版 index.html 的 <svg class="weave ww-*"> 提取五套纹样，生成 core/weave-data.js。
   手抄 5 套、一百多个坐标容易错一位就歪，故用脚本机械搬。
   用法：node tools/weave-gen.js   （App 改了纹样就重跑一遍） */
const fs = require('fs');
const path = require('path');

const SRC = 'D:/Trae Work/yijing-apk/src/assets/www/index.html';
const OUT = path.join(__dirname, '..', 'core', 'weave-data.js');

const html = fs.readFileSync(SRC, 'utf8');

function attrs(s) {
  const o = {};
  const re = /([\w-]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(s))) o[m[1]] = m[2];
  return o;
}

/* transform="translate(20 120) rotate(-45) scale(-1 1)" —— 只这三种 */
function parseTf(str) {
  const t = { tx: 0, ty: 0, rot: 0, flip: false };
  if (!str) return t;
  let m = str.match(/translate\(\s*([-\d.]+)[ ,]+([-\d.]+)/);
  if (m) { t.tx = parseFloat(m[1]); t.ty = parseFloat(m[2]); }
  m = str.match(/rotate\(\s*([-\d.]+)/);
  if (m) t.rot = parseFloat(m[1]);
  m = str.match(/scale\(\s*(-?[\d.]+)[ ,]*(-?[\d.]+)?/);
  if (m && parseFloat(m[1]) < 0) t.flip = true;
  return t;
}

function pick(s) { return s === undefined ? null : s; }

const themes = [];

const svgRe = /<svg class="weave ww-([a-z]+)"[\s\S]*?<\/svg>/g;
let sm;
while ((sm = svgRe.exec(html))) {
  const id = sm[1];
  const svg = sm[0];
  const patM = svg.match(/<pattern id="wp-[a-z]+" width="([\d.]+)" height="([\d.]+)"[^>]*>([\s\S]*?)<\/pattern>/);
  if (!patM) throw new Error('没找到 pattern：' + id);
  const w = parseFloat(patM[1]);
  const h = parseFloat(patM[2]);
  const body = patM[3];

  const items = [];
  const stack = [];
  const tokRe = /<(\/?)(g|path|circle|line)\b([^>]*?)(\/?)>/g;
  let tm;
  while ((tm = tokRe.exec(body))) {
    const closing = tm[1] === '/';
    const tag = tm[2];
    const a = attrs(tm[3]);

    if (tag === 'g') {
      if (closing) stack.pop();
      else stack.push(parseTf(a.transform));
      continue;
    }
    if (closing) continue;

    /* 叠起当前所有父 g 的变换：本数据里都是一层 g，仍按栈累加以免以后嵌套出错 */
    let tx = 0, ty = 0, rot = 0, flip = false;
    for (const s of stack) {
      tx += s.tx; ty += s.ty; rot += s.rot;
      flip = flip !== s.flip;
    }
    const base = { tx: tx, ty: ty, rot: rot, flip: flip };

    if (tag === 'path') {
      items.push(Object.assign({
        k: 'p', d: a.d,
        fill: pick(a.fill), stroke: pick(a.stroke),
        w: a['stroke-width'] ? parseFloat(a['stroke-width']) : 1,
        cap: a['stroke-linecap'] || 'butt'
      }, base));
    } else if (tag === 'circle') {
      items.push(Object.assign({
        k: 'c', cx: parseFloat(a.cx), cy: parseFloat(a.cy), r: parseFloat(a.r),
        fill: pick(a.fill), stroke: pick(a.stroke),
        w: a['stroke-width'] ? parseFloat(a['stroke-width']) : 1
      }, base));
    } else if (tag === 'line') {
      items.push(Object.assign({
        k: 'l',
        x1: parseFloat(a.x1), y1: parseFloat(a.y1),
        x2: parseFloat(a.x2), y2: parseFloat(a.y2),
        fill: null, stroke: pick(a.stroke),
        w: a['stroke-width'] ? parseFloat(a['stroke-width']) : 1,
        cap: a['stroke-linecap'] || 'butt'
      }, base));
    }
  }

  themes.push({ id: id, w: w, h: h, items: items });
}

if (themes.length !== 5) throw new Error('期望 5 套纹样，实际 ' + themes.length + ' 套');

const head = '/* 弈境 · 主题纹样数据（自动生成，勿手改）\n' +
  '   来源：App 版 index.html 的 <svg class="weave ww-*>，共 5 套，' + themes.length + ' 套全部提取。\n' +
  '   重新生成：node tools/weave-gen.js\n\n' +
  '   字段：w/h 为平铺单元尺寸；items 里 k=p 路径 / c 圆 / l 线，\n' +
  '   tx/ty/rot/flip 是原 SVG 的 translate/rotate(-45°)/scale(-1 1)，\n' +
  '   绘制顺序即 App 里的 DOM 顺序，不可重排（后画的压在先画的上面）。 */\n\n' +
  'const WEAVE = [\n';

const rows = themes.map(t => {
  const items = t.items.map(it => {
    const parts = [];
    for (const key of ['k', 'd', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'fill', 'stroke', 'w', 'cap', 'tx', 'ty', 'rot', 'flip']) {
      if (it[key] === undefined) continue;
      if (it[key] === null) continue;
      if (key === 'flip' && !it.flip) continue;
      if (key === 'rot' && !it.rot) continue;
      if (key === 'tx' && !it.tx) continue;
      if (key === 'ty' && !it.ty) continue;
      parts.push(key + ': ' + (typeof it[key] === 'string' ? JSON.stringify(it[key]) : it[key]));
    }
    return '      { ' + parts.join(', ') + ' }';
  }).join(',\n');
  return '  {\n    id: ' + JSON.stringify(t.id) + ', w: ' + t.w + ', h: ' + t.h + ',\n    items: [\n' + items + '\n    ]\n  }';
}).join(',\n');

const out = head + rows + '\n];\n\nmodule.exports = { WEAVE: WEAVE };\n';
fs.writeFileSync(OUT, out, 'utf8');

const bytes = fs.statSync(OUT).size;
console.log('已生成 ' + OUT);
console.log('  ' + themes.length + ' 套 / 共 ' + themes.reduce((n, t) => n + t.items.length, 0) + ' 个图元 / ' + (bytes / 1024).toFixed(1) + ' KB');
for (const t of themes) console.log('  ' + t.id.padEnd(9) + ' 单元 ' + (t.w + '×' + t.h).padEnd(9) + ' 图元 ' + t.items.length);
