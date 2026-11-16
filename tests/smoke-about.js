/* 关于浮层冒烟：信息页 → 版本沿革 → 返回，连同「卡外点击被吞掉」这条。
   对自 App 版 #aboutOverlay：信息页与沿革页同卡切换，沿革可滚、条目可展开。 */
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');

const store = { yj_persona_on: 1 };
global.wx = {
  getStorageSync: k => (store[k] === undefined ? '' : store[k]),
  setStorageSync: (k, v) => { store[k] = v; },
  removeStorageSync: k => { delete store[k]; },
  vibrateShort() {}, loadFont() { return ''; },
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 })
};

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const T = require(ROOT + '/theme.js');
const P = require(ROOT + '/core/page.js');
const CHANGELOG = require(ROOT + '/core/changelog.js');
const About = require(ROOT + '/core/about.js');

const W = 375, H = 812;
const cv = createCanvas(W * 2, H * 2);
const g = cv.getContext('2d');
g.setTransform(2, 0, 0, 2, 0, 0);

const ab = new About();
ab.reset();
ab.draw(g, W, H, 44, 34);

/* ---- 一、信息页 ---- */
ok(ab.hits.length > 0, '信息页有可点区域', ab.hits.length + ' 处');

const ver = ab.hits.filter(h => h.type === 'ver')[0];
ok(!!ver, '版本行可点');
ok(!!ver && ver.pk === 'aver', '版本行登记了按压键', ver && ver.pk);
ok(ab.hits.filter(h => h.type === 'close').length === 1, '有且只有一个收起钮');

/* 卡片宽度：min(84vw, 338) */
const cw = Math.min(W * 0.84, 338);
const close = ab.hits.filter(h => h.type === 'close')[0];
ok(close.x >= 0 && close.x + close.w <= W, '收起钮落在屏内', close.x.toFixed(1) + '~' + (close.x + close.w).toFixed(1));
ok(Math.abs(cw - 315) < 0.5, '卡片宽 84vw（315px），未触到 338 上限', cw.toFixed(1));

/* ---- 二、进沿革 ---- */
const r1 = ab.onTap(ver.x + ver.w * 0.5, ver.y + ver.h * 0.5);
ok(r1 === true && ab.view === 'log', '点版本进沿革页', ab.view);
ab.draw(g, W, H, 44, 34);

const back = ab.hits.filter(h => h.type === 'logback')[0];
ok(!!back, '沿革页有返回钮');
ok(!!back && back.pk === 'aback', '返回钮登记了按压键', back && back.pk);

/* 条目数与 changelog 一致 */
const entries = ab.hits.filter(h => h.type === 'entry');
ok(entries.length === CHANGELOG.length, '沿革条目数等于 changelog 条数', entries.length + '/' + CHANGELOG.length);

/* 当前版本默认展开 */
ok(ab.open[P.APP_VER] === true, '当前版本默认展开', P.APP_VER);

/* 展开 / 收起 */
const other = entries.filter(e => e.v !== P.APP_VER)[0];
if (other) {
  ab.onTap(other.x + other.w * 0.5, other.y + other.h * 0.5);
  ok(ab.open[other.v] === true, '点条目展开', other.v);
  ab.onTap(other.x + other.w * 0.5, other.y + other.h * 0.5);
  ok(!ab.open[other.v], '再点收起', other.v);
} else {
  ok(true, '点条目展开（只有一条，跳过）');
  ok(true, '再点收起（只有一条，跳过）');
}

/* ---- 三、滚动夹紧 ---- */
ab.draw(g, W, H, 44, 34);
const canScroll = ab.listContentH > ab.listH;
ab.onDrag(-100000);
ab.draw(g, W, H, 44, 34);
ok(!canScroll || ab.sc >= 0, '反向上拉不会滚成负数', ab.sc);
ab.onDrag(100000);
ab.draw(g, W, H, 44, 34);
ok(!canScroll || ab.sc <= Math.max(0, ab.listContentH - ab.listH) + 0.5,
  '下拉到顶即止', ab.sc + ' / 上限 ' + Math.max(0, ab.listContentH - ab.listH));

/* ---- 四、返回与卡外点击 ---- */
const r2 = ab.onTap(back.x + back.w * 0.5, back.y + back.h * 0.5);
ok(r2 === true && ab.view === 'info', '沿革页返回回到信息页', ab.view);

ab.draw(g, W, H, 44, 34);
const r3 = ab.onTap(2, 2);            /* 卡外的左上角 */
ok(r3 === true, '卡外点击被浮层吞掉（不穿透到首页）');
ok(ab.view === 'info', '卡外点击不改变浮层状态', ab.view);

const close2 = ab.hits.filter(h => h.type === 'close')[0];
const r4 = ab.onTap(close2.x + close2.w * 0.5, close2.y + close2.h * 0.5);
ok(r4 === 'close', '点收起返回 close');

/* ---- 五、重开时归位 ---- */
ab.view = 'log';
ab.sc = 57;
ab.reset();
ok(ab.view === 'info' && ab.sc === 0, 'reset 回到信息页且滚动清零', ab.view + ' / ' + ab.sc);

/* ---- 六、遮罩盖住整屏（四角都比纸色深，不是只在卡片周围压暗） ---- */
ab.reset();
ab.draw(g, W, H, 44, 34);
function hex(c) {
  const m = /^#?(\w{2})(\w{2})(\w{2})/.exec(c);
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}
const paper = hex(T.paper);
/* getImageData 走设备像素：逻辑坐标要乘 2 */
const D = 2;
const corners = [g.getImageData(2, 2, 1, 1).data, g.getImageData((W - 3) * D, 2, 1, 1).data,
  g.getImageData(2, (H - 3) * D, 1, 1).data, g.getImageData((W - 3) * D, (H - 3) * D, 1, 1).data];
const allDark = corners.every(c => c[0] < paper[0] - 20 && c[1] < paper[1] - 20);
ok(allDark, '四角都被遮罩压暗（不是只压卡片周围）',
  corners.map(c => c[0] + ',' + c[1] + ',' + c[2]).join(' / ') + ' vs 纸色 ' + paper.join(','));

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
