/* 像素基线：字框断言看不出「整体挪了 1px」「颜色差一档」「圆角变了」这类事，
   那就把每张图切成网格算哈希，与基线逐格比对，任何一格变动都指出来。

   与 check-layout 分工：
     check-layout —— 语义（有没有叠字 / 出界 / 撞胶囊），改版式后仍该过
     snap         —— 像素（这一格到底变没变），只在「本不该动」时才有意义
   所以 snap 不进 npm test：正常改界面它就该红，红了先看差异、确认是有意改的，
   再 npm run snap:base 收下新基线。

   用法：
     npm run snap          与基线比对，变化格逐条列出并出差异图
     npm run snap:base     用当前渲染结果重写基线（确认改动无误后再做）
   产物：tests/baseline/snap.json、tests/out/snap-diff.png（仅在有差异时）
   耗时：45 屏渲染 + 哈希，约 3 秒。 */
const path = require('path');
const fs = require('fs');
const { createCanvas } = require('@napi-rs/canvas');

const STORE = {};
global.wx = {
  getStorageSync: k => (STORE[k] === undefined ? '' : STORE[k]),
  setStorageSync: (k, v) => { STORE[k] = v; },
  removeStorageSync: k => { delete STORE[k]; },
  vibrateShort() {}, loadFont() { return ''; },
  showModal() {}, showKeyboard() {}, hideKeyboard() {},
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 })
};

const Scenes = require('./scenes.js');
const W = Scenes.W, H = Scenes.H, DPR = Scenes.S;
const PW = W * DPR, PH = H * DPR;

/* 6×14 恰好整除 750×1624，每格 125×116 物理像素 ≈ 62×58 逻辑像素。
   网格尺寸必须整除：否则格坐标带小数，Uint8 数组的下标也跟着变小数，
   一次哈希能从毫秒级退化到十几秒（踩过）。 */
const COLS = 6, ROWS = 14;
const CW = Math.floor(PW / COLS), CH = Math.floor(PH / ROWS);
const STRIDE = 2;                        /* 每 2 像素采一点 */

const BASE = path.join(__dirname, 'baseline', 'snap.json');
const DIFF = path.join(__dirname, 'out', 'snap-diff.png');
const REBASE = process.argv.indexOf('--base') > 0;

/* FNV-1a 32 位，够快也够敏感：一个像素变一档就会换值 */
function hashCell(data, x0, y0) {
  let h = 0x811c9dc5;
  for (let y = y0; y < y0 + CH; y += STRIDE) {
    let i = (y * PW + x0) * 4;
    for (let x = x0; x < x0 + CW; x += STRIDE) {
      h ^= data[i];      h = Math.imul(h, 16777619);
      h ^= data[i + 1];  h = Math.imul(h, 16777619);
      h ^= data[i + 2];  h = Math.imul(h, 16777619);
      i += 4 * STRIDE;
    }
  }
  return h >>> 0;
}

function render(sc) {
  const cv = createCanvas(PW, PH);
  const g = cv.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  sc.draw(g);
  return cv;
}

function grid(cv) {
  const data = cv.getContext('2d').getImageData(0, 0, PW, PH).data;
  const out = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) out.push(hashCell(data, c * CW, r * CH));
  }
  return out;
}

const scenes = Scenes.build().concat(function () {
  /* 胶囊那批也进基线：避让几何最容易被无意碰坏 */
  Scenes.P.setMenu(Scenes.MENU);
  const list = Scenes.buildMenu();
  Scenes.P.setMenu(null);
  return list;
}());

const now = {};
const t0 = Date.now();
let tRender = 0, tPix = 0;
scenes.forEach(function (sc) {
  const a = Date.now();
  const cv = render(sc);
  const b = Date.now();
  now[sc.name] = grid(cv);
  const c = Date.now();
  tRender += b - a;
  tPix += c - b;
  if (!REBASE) return;
  /* 重写基线时顺手留一张全览，日后翻旧账用 */
  const dir = path.join(__dirname, 'out', 'snap');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, sc.name.replace(/[\\/:*?"<>|]/g, '_') + '.png'), cv.toBuffer('image/png'));
});

if (REBASE) {
  fs.mkdirSync(path.dirname(BASE), { recursive: true });
  fs.writeFileSync(BASE, JSON.stringify({ w: PW, h: PH, cols: COLS, rows: ROWS, stride: STRIDE, cells: now }, null, 0));
  console.log('基线已重写：' + BASE);
  console.log('场景 ' + scenes.length + ' 个，每屏 ' + (COLS * ROWS) + ' 格');
  console.log('全览图：' + path.join(__dirname, 'out', 'snap'));
  process.exit(0);
}

if (!fs.existsSync(BASE)) {
  console.log('还没有基线：先跑 npm run snap:base 收一次');
  process.exit(1);
}

console.log('渲染 ' + tRender + 'ms，取像素并哈希 ' + tPix + 'ms，合计 ' + (Date.now() - t0) + 'ms');
const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
const meta = { w: PW, h: PH, cols: COLS, rows: ROWS, stride: STRIDE };
const metaBad = Object.keys(meta).filter(k => base[k] !== meta[k]);
if (metaBad.length) {
  console.log('基线几何与当前不一致（' + metaBad.join(', ') + '），需重收基线');
  process.exit(1);
}

let scenesChanged = 0, cellsChanged = 0;
const detail = [];

scenes.forEach(function (sc) {
  const a = base.cells[sc.name];
  if (!a) { detail.push({ name: sc.name, note: '基线里没有这一屏（新增场景）', cells: [] }); scenesChanged++; return; }
  const b = now[sc.name];
  const bad = [];
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) bad.push(i);
  if (bad.length) {
    scenesChanged++;
    cellsChanged += bad.length;
    detail.push({ name: sc.name, note: '', cells: bad });
  }
});

const total = scenes.length * COLS * ROWS;
if (!scenesChanged) {
  console.log('与基线一致：' + scenes.length + ' 屏 / ' + total + ' 格全部未变');
  process.exit(0);
}

console.log('有差异：' + scenesChanged + ' / ' + scenes.length + ' 屏，' + cellsChanged + ' / ' + total + ' 格变化\n');
detail.forEach(function (d) {
  if (d.note) { console.log('  ' + d.name + '  —— ' + d.note); return; }
  const pos = d.cells.slice(0, 12).map(function (i) {
    const r = Math.floor(i / COLS), c = i % COLS;
    return '(' + c + ',' + r + ')';
  }).join(' ');
  console.log('  ' + d.name.padEnd(22) + String(d.cells.length).padStart(3) + ' 格  ' + pos
    + (d.cells.length > 12 ? ' …' : ''));
});

/* 差异图：把变化格在当次渲染上涂红，一眼看出动了哪儿 */
(function () {
  const changedSet = {};
  detail.forEach(d => { changedSet[d.name] = new Set(d.cells); });
  const cols = 5, tw = 240, th = Math.round(tw * H / W);
  const rowsN = Math.ceil(scenes.length / cols);
  const wall = createCanvas(tw * cols, th * rowsN);
  const wg = wall.getContext('2d');
  wg.fillStyle = '#ffffff';
  wg.fillRect(0, 0, wall.width, wall.height);

  scenes.forEach(function (sc, i) {
    const cv = render(sc);
    const ox = (i % cols) * tw, oy = Math.floor(i / cols) * th;
    wg.drawImage(cv, ox, oy, tw, th);
    const set = changedSet[sc.name];
    if (!set) return;
    wg.save();
    wg.fillStyle = 'rgba(214,58,58,.55)';
    set.forEach(function (idx) {
      const r = Math.floor(idx / COLS), c = idx % COLS;
      wg.fillRect(ox + c * tw / COLS, oy + r * th / ROWS, tw / COLS + 0.5, th / ROWS + 0.5);
    });
    wg.restore();
    wg.strokeStyle = set.size ? '#d63a3a' : '#dddddd';
    wg.lineWidth = set.size ? 2 : 1;
    wg.strokeRect(ox + 0.5, oy + 0.5, tw - 1, th - 1);
  });

  fs.mkdirSync(path.dirname(DIFF), { recursive: true });
  fs.writeFileSync(DIFF, wall.toBuffer('image/png'));
  console.log('\n差异图：' + DIFF);
})();

console.log('\n确认这些变化都是有意为之后，用 npm run snap:base 收下新基线');
process.exit(1);
