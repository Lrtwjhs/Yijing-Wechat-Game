/* 主题纹样层校验：数据来自 App 的 SVG，这里验「搬得全不全」和「画得对不对」 */
const H = require('./harness.js');
const path = require('path');
const { W, H: SH } = H;

const { wx } = H.makeWx();
global.wx = wx;

const T = require(path.join(H.ROOT, 'theme.js'));
const Weave = require(path.join(H.ROOT, 'core', 'weave.js'));
const { WEAVE } = require(path.join(H.ROOT, 'core', 'weave-data.js'));

function rgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/* 数一块区域里与纸色不同的像素 */
function diffCount(g, x0, y0, w, h, paper) {
  const d = g.getImageData(x0 * 2, y0 * 2, Math.max(1, Math.round(w * 2)), Math.max(1, Math.round(h * 2))).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (Math.abs(d[i] - paper[0]) > 4 || Math.abs(d[i + 1] - paper[1]) > 4 || Math.abs(d[i + 2] - paper[2]) > 4) n++;
  }
  return n;
}

H.title('一、数据完整性');
const ids = WEAVE.map(t => t.id);
H.eq(WEAVE.length, 5, '五套纹样齐全');
H.ok(ids.join(',') === 'xuanzhi,subai,tianqing,zhuqing,moyu', '顺序与 App 的 SVG 一致', ids.join(','));
const kindCount = {};
for (const t of WEAVE) kindCount[t.id] = t.items.length;
H.eq(kindCount.xuanzhi, 12, '暖米 12 笔（6 弧线 + 4 短波）');
H.eq(kindCount.subai, 16, '素白 16 笔（8 组松枝）');
H.eq(kindCount.tianqing, 18, '天青 18 个（10 波线 + 8 同心圆）');
H.eq(kindCount.zhuqing, 14, '竹绿 14 个（2 竹节 + 12 叶）');
H.eq(kindCount.moyu, 21, '玄墨 21 个（10 金线 + 11 结点）');

const tiles = {};
for (const t of WEAVE) tiles[t.id] = t.w + 'x' + t.h;
H.eq(tiles.xuanzhi, '320x380', '暖米单元 320×380');
H.eq(tiles.subai, '300x300', '素白单元 300×300');
H.eq(tiles.tianqing, '300x360', '天青单元 300×360');
H.eq(tiles.zhuqing, '300x360', '竹绿单元 300×360');
H.eq(tiles.moyu, '300x340', '玄墨单元 300×340');

let bad = 0;
for (const t of WEAVE) {
  for (const it of t.items) {
    for (const k of ['tx', 'ty', 'rot', 'w', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2']) {
      if (it[k] !== undefined && !isFinite(it[k])) bad++;
    }
    if (!it.stroke && !it.fill) bad++;              /* 既无描边也无填充＝不会出图 */
    if (it.k === 'p' && !it.d) bad++;
  }
}
H.eq(bad, 0, '没有 NaN、没有空图元');

const themeIds = T.list().map(t => t.id).sort().join(',');
H.eq(themeIds, ids.slice().sort().join(','), '五套纹样与五套主题一一对应');

H.title('二、画出来确实有花纹');
let minDiff = Infinity;
for (const t of WEAVE) {
  T.set(t.id);
  const s = H.screen();
  s.g.fillStyle = T.paper;
  s.g.fillRect(0, 0, W, SH);
  const paper = rgb(T.paper);
  const flat = diffCount(s.g, 0, 0, W, SH, paper);
  H.eq(flat, 0, t.id + '：没画纹样时整屏就是纯纸色');

  Weave.paint(s.g, W, SH, t.id);
  const n = diffCount(s.g, 0, 0, W, SH, paper);
  if (n < minDiff) minDiff = n;
  H.ok(n > 2000, t.id + '：整屏出现纹样', n + ' px');
}
H.ok(minDiff > 2000, '五套都够密（最少一套也有 ' + minDiff + ' px）');

H.title('三、对角遮罩方向（左上实、右下透）');
/* 单看「有花纹的像素数」会混进图元本来就稀疏的干扰，故拿同一套纹样
   画两遍（一版不盖遮罩）作分母，只看遮罩挡掉了多少 */
/* 用「与纸色的平均差值」而不是「不同像素的个数」：计数在阈值附近是阶跃的，
   遮罩减到只剩两成也可能仍然过阈值，量不出比例；平均差值随不透明度线性变化 */
function coverage(id, masked, x0, y0, w, h) {
  T.set(id);
  const s = H.screen();
  s.g.fillStyle = T.paper;
  s.g.fillRect(0, 0, W, SH);
  Weave.paint(s.g, W, SH, id, { mask: masked });
  const p = rgb(T.paper);
  const d = s.g.getImageData(x0 * 2, y0 * 2, Math.round(w * 2), Math.round(h * 2)).data;
  let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    sum += Math.abs(d[i] - p[0]) + Math.abs(d[i + 1] - p[1]) + Math.abs(d[i + 2] - p[2]);
    n++;
  }
  return n ? sum / n : 0;
}
for (const t of WEAVE) {
  const tlU = coverage(t.id, false, 0, 0, 130, 150);
  const brU = coverage(t.id, false, W - 130, SH - 160, 130, 150);
  const tlM = coverage(t.id, true, 0, 0, 130, 150);
  const brM = coverage(t.id, true, W - 130, SH - 160, 130, 150);
  const rTl = tlU ? tlM / tlU : 1;
  const rBr = brU ? brM / brU : 1;
  H.ok(tlU > 0.3 && brU > 0.3, t.id + '：两处取样点纹样本身都够密',
    tlU.toFixed(1) + ' / ' + brU.toFixed(1));
  H.ok(rTl < 0.62, t.id + '：左上被遮罩压到三成上下', rTl.toFixed(2));
  H.ok(rBr > 0.80, t.id + '：右下几乎不被遮', rBr.toFixed(2));
  H.ok(rTl < rBr - 0.20, t.id + '：左实右透，方向没反',
    rTl.toFixed(2) + ' < ' + rBr.toFixed(2));
}

H.title('四、平铺覆盖整屏（不只画一块）');
for (const t of WEAVE) {
  T.set(t.id);
  const s = H.screen();
  s.g.fillStyle = T.paper;
  s.g.fillRect(0, 0, W, SH);
  Weave.paint(s.g, W, SH, t.id);
  const paper = rgb(T.paper);
  const tileW = t.w * W / Weave.VIEW_W;
  const right = diffCount(s.g, tileW + 2, 0, W - tileW - 2, SH, paper);
  const bottom = diffCount(s.g, 0, t.h * SH / Weave.VIEW_H + 2, W, SH - t.h * SH / Weave.VIEW_H - 2, paper);
  H.ok(right > 300, t.id + '：一个单元右侧还有纹样（横向平铺）', right + ' px');
  H.ok(bottom > 300, t.id + '：一个单元下方还有纹样（纵向平铺）', bottom + ' px');
}

H.title('五、天青釉光');
{
  T.set('tianqing');
  const s = H.screen();
  s.g.fillStyle = T.paper;
  s.g.fillRect(0, 0, W, SH);
  const before = s.g.getImageData(W, 10, 1, 1).data;
  Weave.sheen(s.g, W, SH, 'tianqing');
  const after = s.g.getImageData(W, 10, 1, 1).data;
  H.ok(after[0] > before[0] + 8, '天青顶部被提亮', before[0] + ' → ' + after[0]);
  H.ok(after[0] - before[0] > 0, '釉光是加白，不是压暗');

  const s2 = H.screen();
  s2.g.fillStyle = T.paper;
  s2.g.fillRect(0, 0, W, SH);
  Weave.sheen(s2.g, W, SH, 'xuanzhi');
  const other = s2.g.getImageData(W, 10, 1, 1).data;
  H.eq(other[0], before[0], '只有天青有釉光，暖米不动');
}

H.title('六、离屏缓存');
{
  const m = H.makeWx();
  global.wx = m.wx;
  Weave.reset();
  const s = H.screen();
  Weave.draw(s.g, W, SH, 'xuanzhi', 2);
  H.eq(m.offscreenCalls(), 1, '第一次绘制建一张离屏');
  Weave.draw(s.g, W, SH, 'xuanzhi', 2);
  Weave.draw(s.g, W, SH, 'xuanzhi', 2);
  H.eq(m.offscreenCalls(), 1, '同主题同尺寸连续绘制复用缓存');
  Weave.draw(s.g, W, SH, 'moyu', 2);
  H.eq(m.offscreenCalls(), 2, '换主题重建一张');
  Weave.reset();
  Weave.draw(s.g, W, SH, 'moyu', 2);
  H.eq(m.offscreenCalls(), 3, 'reset 后重建');

  /* 没有离屏能力的环境：直画，不抛异常，画面照样有纹样 */
  const m2 = H.makeWx();
  delete m2.wx.createOffscreenCanvas;
  global.wx = m2.wx;
  Weave.reset();
  const s2 = H.screen();
  let threw = false;
  try { Weave.draw(s2.g, W, SH, 'xuanzhi', 2); } catch (e) { threw = true; }
  H.ok(!threw, '宿主不支持离屏画布时退回直画，不抛异常');
  const paper = rgb(T.paper);
  H.ok(diffCount(s2.g, 0, 0, W, SH, paper) > 2000, '退回直画时纹样照样在');
}

H.title('七、整屏入口（首页真的调了它）');
{
  const m = H.makeWx();
  global.wx = m.wx;
  const Store = require(path.join(H.ROOT, 'core', 'store.js'));
  const Home = require(path.join(H.ROOT, 'screens', 'home.js'));
  Store.add('一苇杭之');
  T.set('xuanzhi');
  Weave.reset();
  const app = { invalidate() {}, toast() {}, back() {}, openUsers() {}, openGame() {}, home() {} };
  const s = H.screen();
  Home.draw(s.g, W, SH, 44, 34);
  const paper = rgb(T.paper);
  const top = diffCount(s.g, 0, 0, W, 90, paper);
  H.ok(top > 20, '首页顶部空白处能看到纹样（不是纯纸）', top + ' px');
  H.ok(m.offscreenCalls() >= 1, '首页走的是离屏缓存那条路');
}

H.title('八、坐标对得上 App 的 SVG（几何抽查）');
/* 取每套第一个带 translate 的图元：它在 viewBox 里的落点应当是
   (tx, ty) 换算到屏幕后的位置，附近必须有笔画。手抄错一个数字这里就会空。 */
for (const t of WEAVE) {
  /* 玄墨的线是绝对坐标（x1/y1 直接给），其余四套走 translate */
  const it = t.items.filter(x => x.tx || x.ty)[0] || t.items[0];
  H.ok(!!it, t.id + '：有可定位的图元');
  if (!it) continue;
  T.set(t.id);
  const s = H.screen();
  s.g.fillStyle = T.paper;
  s.g.fillRect(0, 0, W, SH);
  /* 只画这一个图元，避开遮罩与其它笔画 */
  Weave.paint(s.g, W, SH, t.id, { mask: false });
  const ax = it.tx !== undefined ? it.tx : (it.k === 'l' ? it.x1 : it.cx || 0);
  const ay = it.ty !== undefined ? it.ty : (it.k === 'l' ? it.y1 : it.cy || 0);
  const ex = ax * W / Weave.VIEW_W;
  const ey = ay * SH / Weave.VIEW_H;
  const p = rgb(T.paper);
  /* 24px 见方找笔画：路径起点就在锚点上，旋转只改变延伸方向 */
  const n = diffCount(s.g, Math.max(0, ex - 12), Math.max(0, ey - 12), 24, 24, p);
  H.ok(n > 3, t.id + '：第一个图元确实落在它声明的坐标上',
    '锚点 ' + ex.toFixed(1) + ',' + ey.toFixed(1) + ' 附近 ' + n + ' px');
}

/* 镜像图元（素白里正反交替的松枝）：锚点两侧都要有笔画，否则 scale(-1 1) 丢了 */
{
  const t = WEAVE.filter(x => x.id === 'subai')[0];
  const flips = t.items.filter(x => x.flip);
  H.ok(flips.length === 8, '素白 4 组镜像 × 2 笔 = 8 个图元带 flip', flips.length + ' 个');
  const it = flips[0];
  const ex = it.tx * W / Weave.VIEW_W, ey = it.ty * SH / Weave.VIEW_H;
  T.set('subai');
  const s = H.screen();
  s.g.fillStyle = T.paper;
  s.g.fillRect(0, 0, W, SH);
  Weave.paint(s.g, W, SH, 'subai', { mask: false });
  const p = rgb(T.paper);
  const left = diffCount(s.g, Math.max(0, ex - 40), Math.max(0, ey - 30), 34, 60, p);
  H.ok(left > 3, '镜像后笔画翻到了另一侧', left + ' px');
}

H.done();
