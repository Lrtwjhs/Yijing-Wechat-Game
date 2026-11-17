/* 逐字排版校验：真机 serif 回落后 measureText 只报到 0.78 个字号，
   而 fillText 实际画满 1 个字号 —— 旧实现按测量值前进，字就叠在一起。
   这里把 measureText 打桩成偏小值，验证「全角字前进量不低于字号」。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');
const UI = require(path.join(ROOT, 'core/ui.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const cv = createCanvas(750, 1624);
const ctx = cv.getContext('2d');
ctx.setTransform(2, 0, 0, 2, 0, 0);

/* 记录 fillText 的落点，用于判断相邻字是否重叠 */
let marks = [];
const origFill = ctx.fillText.bind(ctx);
let wrapped = false;
function record() {
  marks = [];
  if (wrapped) return;
  wrapped = true;
  ctx.fillText = function (t, x, y) { marks.push({ t: t, x: x }); return origFill(t, x, y); };
}

/* 打桩：测量值乘 k，模拟真机偏小（真机截图反算约 0.5） */
function patch(k) {
  const orig = ctx.measureText.bind(ctx);
  ctx.measureText = function (t) {
    const m = orig(t);
    return { width: m.width * k, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 };
  };
  return function restore() { ctx.measureText = orig; };
}

const TITLE = '新 增 账 号';

/* 1. 正常环境：全角字前进量 ≈ 字号，total 与逐字测量基本一致 */
ctx.font = '700 20px "SimSun", serif';
record();
const tNormal = UI.drawSpacedText(ctx, TITLE, 187, 100, 5, 'center');
const rawTotal = (function () {
  const chars = Array.from(TITLE);
  let w = 0;
  for (let i = 0; i < chars.length; i++) w += ctx.measureText(chars[i]).width;
  return w + 5 * (chars.length - 1);
})();
ok(Math.abs(tNormal - rawTotal) < 0.5, '正常环境不改既有字距', tNormal.toFixed(1) + ' vs ' + rawTotal.toFixed(1));
ok(marks.length === 7, '七个字符各画一次', String(marks.length));

/* 2. 模拟真机 0.78：全角字前进量仍不低于字号，绝不叠字 */
const restore = patch(0.5);
record();
UI.drawSpacedText(ctx, TITLE, 187, 100, 5, 'center');
/* 只比较相邻的全角字（标题里夹着空格，字与字之间还隔着一个空格） */
const cjkMarks = marks.filter(function (m) { return /[\u2E80-\u9FFF]/.test(m.t); });
let minStep = Infinity, worst = '';
for (let i = 0; i < cjkMarks.length - 1; i++) {
  const step = cjkMarks[i + 1].x - cjkMarks[i].x;
  if (step < minStep) { minStep = step; worst = cjkMarks[i].t + '→' + cjkMarks[i + 1].t; }
}
ok(cjkMarks.length === 4, '四个汉字各画一次', String(cjkMarks.length));
ok(minStep >= 20, '全角字前进量不低于字号（不叠字）', '最小 ' + minStep.toFixed(1) + 'px @ ' + worst);

/* 3b. 无空格的紧凑标题最容易叠字，单独锁一条 */
record();
UI.drawSpacedText(ctx, '新增账号', 187, 100, 5, 'center');
const tight = marks.filter(function (m) { return /[\u2E80-\u9FFF]/.test(m.t); });
let tightMin = Infinity;
for (let i = 0; i < tight.length - 1; i++) tightMin = Math.min(tightMin, tight[i + 1].x - tight[i].x);
ok(tightMin >= 20, '无空格标题也不叠字', '最小 ' + tightMin.toFixed(1) + 'px');

/* 3. 每个字都落在画布内且顺序单调 */
let monotonic = true;
for (let i = 0; i < marks.length - 1; i++) if (marks[i + 1].x < marks[i].x) monotonic = false;
ok(monotonic, '字符落点严格递增');

/* 4. 整行宽度落在画布内（居中不溢出） */
const left = marks[0].x;
const right = marks[marks.length - 1].x + 20;
ok(left > 0 && right < 375, '整行不溢出画布', left.toFixed(1) + '~' + right.toFixed(1));
restore();

/* 5. 12px 小字同样不叠（副标题那种长句） */
const restore2 = patch(0.5);
ctx.font = '400 12px sans-serif';
record();
UI.drawSpacedText(ctx, '本机数据储存 · 名字最长 7 字', 187, 130, 1, 'center');
const cjkSteps = [];
const smallCjk = marks.filter(function (m) { return /[\u2E80-\u9FFF]/.test(m.t); });
for (let i = 0; i < smallCjk.length - 1; i++) cjkSteps.push(smallCjk[i + 1].x - smallCjk[i].x);
const minSmall = Math.min.apply(null, cjkSteps);
ok(minSmall >= 12, '小字（12px）全角字前进量不低于字号', '最小 ' + minSmall.toFixed(1) + 'px');
restore2();

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
if (fail) process.exitCode = 1;
process.exit(fail ? 1 : 0);
