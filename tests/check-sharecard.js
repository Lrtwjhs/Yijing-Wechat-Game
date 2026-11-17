/* 分享卡校验：5:4 的尺寸、棋面确实画进卡里、缓存与降级、以及转发回调取用缓存。

   离屏出图依赖 toTempFilePath，@napi-rs/canvas 没有这个接口，故这里用一层薄桩：
   画布是真的（能读像素），导出只是把参数记下来并同步回调。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

/* ---- 桩：离屏画布 + 导出 ---- */
let lastOpt = null;
let exports_ = 0;
function makeOff(w, h) {
  const c = createCanvas(w || 1000, h || 800);
  c.toTempFilePath = function (opt) {
    lastOpt = opt;
    exports_++;
    if (opt && opt.success) opt.success({ tempFilePath: 'wxfile://tmp/yj-card-' + exports_ + '.jpg' });
  };
  return c;
}
const off = makeOff();
global.wx = {
  getStorageSync: function () { return ''; },
  setStorageSync: function () {},
  removeStorageSync: function () {},
  loadFont: function () { return ''; },
  createOffscreenCanvas: function () { return off; },
  onShareAppMessage: function (fn) { shareFn = fn; },
  showShareMenu: function () {}
};
let shareFn = null;

const Card = require(path.join(ROOT, 'core/sharecard.js'));
const Probe = require(path.join(__dirname, 'probe.js'));

/* ---- 一、尺寸就是 5:4 ---- */
ok(Card.W === 500 && Card.H === 400, '逻辑尺寸 500×400', Card.W + '×' + Card.H);
ok(Math.abs(Card.W / Card.H - 5 / 4) < 1e-9, '宽高比 5:4', (Card.W / Card.H).toFixed(3));
ok(Card.SCALE === 2, '出图倍率 2（1000×800）', String(Card.SCALE));

/* ---- 二、出一张对局卡 ---- */
Card.clear();
ok(Card.path() === '', '未出图时没有缓存路径');
let boardRect = null;
const fakeEngine = {
  moves: function () { return 27; },
  draw: function (g, r) {
    boardRect = { x: r.x, y: r.y, w: r.w, h: r.h };
    g.fillStyle = '#123456';
    g.fillRect(r.x, r.y, r.w, r.h);
  }
};
const ret = Card.make({ engine: fakeEngine, game: '五子棋', line: '大乘境 · 第 27 手' });
ok(ret === true, '有离屏画布时出图成功');
ok(Card.path() === 'wxfile://tmp/yj-card-1.jpg', '缓存路径已就位', Card.path());

ok(!!lastOpt, '调了 toTempFilePath');
ok(lastOpt && lastOpt.width === 1000 && lastOpt.height === 800, '导出区域 1000×800',
  lastOpt && lastOpt.width + '×' + lastOpt.height);
ok(lastOpt && Math.abs(lastOpt.width / lastOpt.height - 5 / 4) < 1e-9, '导出宽高比仍是 5:4');
ok(lastOpt && lastOpt.destWidth === lastOpt.width && lastOpt.destHeight === lastOpt.height,
  '导出不二次缩放');
ok(lastOpt && lastOpt.fileType === 'jpg', '导出 jpg（分享图体积敏感）', lastOpt && lastOpt.fileType);

/* ---- 三、棋面真的落在卡的左半，不压右列 ---- */
ok(!!boardRect && boardRect.w === boardRect.h, '棋面区域是正方形', boardRect && boardRect.w + '×' + boardRect.h);
ok(!!boardRect && boardRect.x >= 10 && boardRect.y >= 10 &&
  boardRect.x + boardRect.w <= 352 && boardRect.y + boardRect.h <= Card.H - 10, '棋面完整落在卡内且不压右列',
  boardRect && JSON.stringify(boardRect));
const px = off.getContext('2d').getImageData(100, 200, 1, 1).data;
ok(px[0] === 0x12 && px[1] === 0x34 && px[2] === 0x56, '棋面像素确实画进了卡里',
  'rgb(' + px[0] + ',' + px[1] + ',' + px[2] + ')');

/* ---- 四、字框不出界、不叠字（卡面与整屏同一套探针口径） ---- */
function boxes(o) {
  const ctx = off.getContext('2d');
  const p = Probe.attach(ctx, { dpr: Card.SCALE });
  Card.make(o);
  p.detach();
  return p.list;
}
const longLine = '大乘境 · 胜 · 27 手 · 4 分 12 秒';
let bs = boxes({ engine: fakeEngine, game: '中国象棋', line: longLine });
const out = Probe.outside(bs, Card.W, Card.H, 10, Card.H - 10, 0.5);
ok(out.length === 0, '对局卡文字不出内框', out.length ? out.map(function (b) { return b.text; }).join('/') : bs.length + ' 框');
const ov = Probe.overlaps(bs, 0.5);
ok(ov.length === 0, '对局卡文字不叠字', ov.length ? ov.length + ' 对' : '零对');
const boardHit = bs.filter(function (b) { return b.x1 > 26 && b.x0 < 326 && b.y1 > 50 && b.y0 < 350; });
ok(boardHit.length === 0, '文字不压棋面', boardHit.length ? boardHit.map(function (b) { return b.text; }).join('/') : '');

bs = boxes({});
ok(Probe.outside(bs, Card.W, Card.H, 10, Card.H - 10, 0.5).length === 0, '品牌卡文字不出内框', bs.length + ' 框');
ok(Probe.overlaps(bs, 0.5).length === 0, '品牌卡文字不叠字');

/* ---- 五、品牌卡：没有棋面 ---- */
boardRect = null;
Card.make({});
ok(boardRect === null, '品牌卡不调引擎绘制');
const px2 = off.getContext('2d').getImageData(100, 200, 1, 1).data;
ok(!(px2[0] === 0x12 && px2[1] === 0x34 && px2[2] === 0x56), '品牌卡把上一张棋面覆盖掉了',
  'rgb(' + px2[0] + ',' + px2[1] + ',' + px2[2] + ')');
ok(/^wxfile:\/\/tmp\/yj-card-\d+\.jpg$/.test(Card.path()), '品牌卡也有自己的缓存路径', Card.path());

/* ---- 六、转发回调取缓存 ---- */
require(path.join(ROOT, 'core/share.js')).register();
ok(typeof shareFn === 'function', '注册了 onShareAppMessage');
const r1 = shareFn({ from: 'menu' });
ok(!!r1 && r1.imageUrl === Card.path(), '分享图取自预生成的卡', r1 && r1.imageUrl);
ok(!!r1 && r1.title.indexOf('弈境') === 0, '标题不变', r1 && r1.title);

/* ---- 七、宿主不支持离屏出图：静默降级 ---- */
const keep = Card.path();
delete global.wx.createOffscreenCanvas;
global.wx.createCanvas = function () { return createCanvas(10, 10); };   /* 没有 toTempFilePath */
delete require.cache[require.resolve(path.join(ROOT, 'core/sharecard.js'))];
const Card2 = require(path.join(ROOT, 'core/sharecard.js'));
ok(Card2.make({}) === false, '没有可导出画布时返回 false');
ok(Card2.path() === '', '降级后没有图可给（新进程里没缓存）');

/* ---- 八、完全无宿主能力也不炸 ---- */
global.wx = {};
ok(Card2.make({ engine: fakeEngine, game: '五子棋', line: '' }) === false, '无 createCanvas 时静默返回 false');

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
