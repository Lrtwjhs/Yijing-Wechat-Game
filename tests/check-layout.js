/* 排版不变量：把「出图靠人眼看」换成「字框自动判」。
   逐屏打探针收集每个字的实际框，自动断言四件事：
     1. 无叠字   —— 任意两字明显压在一起即报（新增账号浮层那类 bug 的通用探针）
     2. 无出界   —— 字框不越屏幕左右边、不压状态栏与底部安全区
     3. 不撞胶囊 —— 有胶囊时任何字不压进胶囊矩形
     4. 探针有效 —— 每屏都确有字被捕获，探针失灵时不会静默全绿

   场景清单在 tests/scenes.js，与像素基线 snap.js 共用一份。

   用法：node tests/check-layout.js [--dump]
   --dump 把有问题的场景渲染成 png 存进 tests/out/bad/，便于当场比对。
   耗时：44 个场景一遍约 1 秒。 */
const path = require('path');
const fs = require('fs');
const { createCanvas } = require('@napi-rs/canvas');

/* scenes.js 里的业务模块需要 wx，必须先 mock */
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
const probed = require('./probe');
const { ok, title, done } = require('./harness');

const W = Scenes.W, H = Scenes.H, DPR = Scenes.S;
const SAFE_TOP = Scenes.SAFE_TOP, SAFE_BOTTOM = Scenes.SAFE_BOTTOM;
const DUMP = process.argv.indexOf('--dump') > 0;
const OUT = path.join(__dirname, 'out', 'bad');

const rows = [];
let boxes = 0;

function check(sc) {
  const cv = createCanvas(W * DPR, H * DPR);
  const g = cv.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  const pr = probed.attach(g, { dpr: DPR });
  sc.draw(g);
  pr.detach();

  const opts = sc.opts || {};
  const list = pr.list;
  boxes += list.length;
  const row = { scene: sc.name, n: list.length, ov: [], out: [], menu: [] };

  if (!list.length) {
    row.ov.push({ a: { text: '（本场景未捕获任何文字，探针可能失效）', x0: 0, y0: 0 }, b: { text: '' }, wx: 0, wy: 0 });
  } else {
    row.ov = probed.overlaps(list, 0.5);
    /* 可滚动屏竖直方向本就超一屏：未滚动时上下都放行，滚到底时只放行顶部。
       豁免由场景显式声明，不靠猜。 */
    row.out = list.filter(function (b) {
      if (b.x0 < -0.5 || b.x1 > W + 0.5) return true;
      if (!opts.skipTop && b.y0 < SAFE_TOP - 0.5) return true;
      if (!opts.skipBottom && b.y1 > H - SAFE_BOTTOM + 0.5) return true;
      return false;
    });
    if (opts.menu) row.menu = probed.hitRect(list, opts.menu);
  }

  if ((row.ov.length || row.out.length || row.menu.length) && DUMP) {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, sc.name.replace(/[\\/:*?"<>|]/g, '_') + '.png'), cv.toBuffer('image/png'));
  }
  rows.push(row);
}

title('主屏与浮层');
Scenes.build().forEach(check);

title('胶囊避让');
Scenes.P.setMenu(Scenes.MENU);
Scenes.buildMenu().forEach(check);
Scenes.P.setMenu(null);

/* ---------- 探针自证 ---------- */
/* 全绿要先证明「能红」：故意叠一次必须抓到，正常行距必须不误报。 */
title('探针自证');
function drawTexts(items) {
  const cv = createCanvas(W * DPR, H * DPR);
  const g = cv.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  const pr = probed.attach(g, { dpr: DPR });
  g.font = '20px serif';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  items.forEach(it => g.fillText(it[0], it[1], it[2]));
  pr.detach();
  return pr.list;
}
ok(probed.overlaps(drawTexts([['叠字探针', 100, 300], ['偏移两字', 104, 300]]), 0.5).length > 0,
  '叠字能被抓到（探针会红）');
ok(probed.overlaps(drawTexts([['上一行', 100, 300], ['下一行', 100, 322]]), 0.5).length === 0,
  '正常行距不误报（22px 行距）');
ok(probed.outside(drawTexts([['越过右缘的一段字', 330, 300]]), W, H, 0, H, 0.5).length > 0,
  '出界能被抓到');

/* ---------- 判定 ---------- */
title('断言');
const w = Math.max(...rows.map(r => r.scene.length));
const badRows = rows.filter(r => r.ov.length || r.out.length || r.menu.length);
for (const r of badRows) {
  console.log('  ' + r.scene.padEnd(w) + '  ' + String(r.n).padStart(3) + ' 字'
    + (r.ov.length ? '  叠字 ' + r.ov.length : '')
    + (r.out.length ? '  出界 ' + r.out.length : '')
    + (r.menu.length ? '  撞胶囊 ' + r.menu.length : ''));
}
console.log('  场景 ' + rows.length + ' 个，捕获字框 ' + boxes + ' 个（平均每屏 ' + Math.round(boxes / rows.length) + ' 字）\n');

ok(boxes / rows.length >= 6, '每屏都有足量文字被捕获（探针未失效）', (boxes / rows.length).toFixed(1));

function flat(key) {
  const out = [];
  rows.forEach(r => r[key].forEach(x => out.push({ scene: r.scene, x: x })));
  return out;
}

const ov = flat('ov');
ok(ov.length === 0, '无叠字', ov.length + ' 对');
ov.slice(0, 10).forEach(function (r) {
  const o = r.x;
  console.log('      叠字 ' + r.scene + '  「' + o.a.text + '」×「' + o.b.text + '」'
    + '  重叠 ' + (o.wx || 0).toFixed(1) + '×' + (o.wy || 0).toFixed(1) + 'px'
    + '  @(' + (o.a.x0 || 0).toFixed(1) + ',' + (o.a.y0 || 0).toFixed(1) + ')');
});

const out = flat('out');
ok(out.length === 0, '无出界', out.length + ' 处');
out.slice(0, 10).forEach(function (r) {
  const b = r.x;
  console.log('      出界 ' + r.scene + '  「' + b.text + '」 框 '
    + b.x0.toFixed(1) + '→' + b.x1.toFixed(1) + ' , ' + b.y0.toFixed(1) + '→' + b.y1.toFixed(1));
});

const menu = flat('menu');
ok(menu.length === 0, '有胶囊时无字压进胶囊', menu.length + ' 处');
menu.slice(0, 10).forEach(function (r) {
  const b = r.x;
  console.log('      撞胶囊 ' + r.scene + '  「' + b.text + '」 框 y '
    + b.y0.toFixed(1) + '→' + b.y1.toFixed(1) + '，胶囊 ' + Scenes.MENU.top + '→' + Scenes.MENU.bottom);
});

if (DUMP && badRows.length) console.log('\n可疑场景已出图：' + OUT);
done();
