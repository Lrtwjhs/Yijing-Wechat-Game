/* 校验脚手架：@napi-rs/canvas 造 2 倍画布 + mock 一份 wx，离屏跑真代码。
   之前这些脚本放在系统临时目录，被系统清理过一次（连同 node_modules 一起没了），
   故收进仓库 tests/ 下，依赖写在 package.json 里，随时可重建。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');

const ROOT = path.join(__dirname, '..');
const W = 375, H = 812, DPR = 2;

function makeWx(opts) {
  opts = opts || {};
  const store = opts.store || {};
  const handlers = {};
  let offscreenCalls = 0;

  const wx = {
    getStorageSync: k => (store[k] === undefined ? '' : store[k]),
    setStorageSync: (k, v) => { store[k] = v; },
    removeStorageSync: k => { delete store[k]; },
    getStorageInfoSync: () => ({ keys: Object.keys(store) }),
    vibrateShort() {},
    loadFont() { return ''; },
    getWindowInfo: () => ({
      windowWidth: W, windowHeight: H, pixelRatio: DPR,
      safeArea: objSafe(opts)
    }),
    createCanvas: () => createCanvas(W * DPR, H * DPR),
    createOffscreenCanvas: o => {
      offscreenCalls++;
      return createCanvas((o && o.width) || (W * DPR), (o && o.height) || (H * DPR));
    },
    onTouchStart: fn => { handlers.start = fn; },
    onTouchMove: fn => { handlers.move = fn; },
    onTouchEnd: fn => { handlers.end = fn; },
    onTouchCancel: fn => { handlers.cancel = fn; },
    onShow: fn => { handlers.show = fn; },
    onHide: fn => { handlers.hide = fn; },
    onWindowResize: fn => { handlers.resize = fn; },
    showShareMenu: o => { handlers.shareMenu = o; },
    onShareAppMessage: fn => { handlers.share = fn; }
  };

  function objSafe(o) {
    if (o.safeArea) return o.safeArea;
    return { top: 0, bottom: H, left: 0, right: W };
  }

  return { wx, store, handlers, offscreenCalls: () => offscreenCalls };
}

/* 2 倍画布，逻辑坐标绘制 */
function screen() {
  const cv = createCanvas(W * DPR, H * DPR);
  const g = cv.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  return { cv, g };
}

let pass = 0, fail = 0, group = '';
function title(t) { group = t; console.log('\n— ' + t + ' —'); }
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
function eq(a, b, name) { ok(a === b, name, a + ' / ' + b); }
function done() {
  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}

module.exports = { ROOT, W, H, DPR, makeWx, screen, ok, eq, title, done, createCanvas, counts: () => ({ pass, fail }) };
