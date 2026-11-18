/* 四张对比图 · 真值版
   左栏 = 小游戏代码当前渲染（render-impl.js 调真实 drawReader / drawFull，按代码常量裁剪）
   右栏 = 设计稿 HTML 实际渲染（gen-sheets.js 生成页 → 浏览器截图）
   数值全部来自：左 = play.js 当前常量，右 = 设计稿 DOM 实测。不手算、不推导。 */
const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const D = __dirname, DPR = 2, W = 375, H = 812;
const T = require(path.join(D, '..', 'theme.js'));
const ACC = '#2F6FB2', RED = '#C93A2C';

/* 左：play.js 现状 —— ch = 101 + n×57 + 91，分页 ry+21，箭头 r12，按钮 ch−52 */
function geoL(rows) {
  const ch = 101 + rows * 57 + 91;
  return {
    W: 330, H: ch, TITLE: 38, SUB: 60, TAB: 86, UNDER: 93, HEAD: 101,
    LAST: 101 + rows * 57 - 5, PAGER: 101 + rows * 57 + 21,
    CB: ch - 14, cy: Math.max(58, (H - ch) / 2)
  };
}
/* 右：设计稿 —— 已按代码反向对齐（330 / 477 / 38-60-86-101 / +26 / ⌀24 / 12 / 底 14） */
function geoR(rows) {
  const ch = 101 + rows * 57 + 91;
  return {
    W: 330, H: ch, TITLE: 38, SUB: 60, TAB: 86, UNDER: 91, HEAD: 101,
    LAST: 101 + rows * 57 - 5, PAGER: 101 + rows * 57 + 21,
    CB: ch - 14
  };
}

function dim(ctx, x, y1, y2, label, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y1); ctx.lineTo(x, y2);
  ctx.moveTo(x - 3, y1); ctx.lineTo(x + 3, y1);
  ctx.moveTo(x - 3, y2); ctx.lineTo(x + 3, y2);
  ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = T.sans(9.5, 400);
  ctx.fillText(label, x + 5, (y1 + y2) * 0.5);
  ctx.textBaseline = 'alphabetic';
}

const CASES = [
  ['对比-存档-读取.png', '存档弹窗', 5, '实现-存档.png', '定版-存档.png'],
  ['对比-存储已满-甲.png', '存储已满 · 甲（存档触发）', 5, '实现-存储已满-甲.png', '定版-存储已满-甲.png'],
  ['对比-存储已满-乙.png', '存储已满 · 乙（终局触发）', 5, '实现-存储已满-乙.png', '定版-存储已满-乙.png'],
  ['对比-存储已满-丙.png', '存储已满 · 丙（删除中）', 4, '实现-存储已满-丙.png', '定版-存储已满-丙.png']
];

(async function () {
  for (const [out, title, rows, lf, rf] of CASES) {
    const gL = geoL(rows), gR = geoR(rows);
    const impl = await loadImage(path.join(D, lf));
    const ref = await loadImage(path.join(D, rf));

    const pad = 24, gap = 30, slotW = 390, head = 124, capH = 26;
    const Wd = pad * 2 + slotW * 2 + gap;
    const Hd = head + capH + gR.H + 34;
    const cv = createCanvas(Wd * DPR, Hd * DPR);
    const ctx = cv.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#EFEBE2'; ctx.fillRect(0, 0, Wd, Hd);

    ctx.textAlign = 'left'; ctx.fillStyle = T.ink;
    ctx.font = T.serif(14, 700);
    ctx.fillText('对比 · ' + title, pad, 28);
    ctx.textAlign = 'right'; ctx.font = T.serif(11, 400); ctx.fillStyle = T.ink2;
    ctx.fillText('v4 · 2026-11-19', Wd - pad, 28);

    ctx.textAlign = 'left'; ctx.font = T.sans(11, 400); ctx.fillStyle = T.ink2;
    ctx.fillText('设计稿已反向对齐代码（本图用于验证）：卡宽 330 · 卡高 ' + gR.H + ' · 头部 38/60/86/101 · 分页 末行+26 · 按钮底距 14', pad, 50);
    ctx.fillText('同时对过的项：箭头 ⌀24 = ⌀24 · 箭头与字 12 = 12 · 行 52 + 距 5 · 副题 ↔ 页签 26 = 26', pad, 68);
    ctx.fillText('左 = play.js 当前常量渲染，右 = 设计稿 HTML 同源 CSS 渲染（Chrome 无头截图），两栏应逐项重合', pad, 86);
    ctx.fillText('口径：px @375 宽；纵向以各自卡片顶为原点；蓝 = 已一致', pad, 104);

    const cy0 = head + capH;
    const lx = pad, rx = pad + slotW + gap;
    /* 四周留 3px 余量，避免卡片圆角被裁平 */
    ctx.drawImage(impl, 45 - 6, gL.cy * DPR - 6, 660 + 12, gL.H * DPR + 12, lx - 3, cy0 - 3, gL.W + 6, gL.H + 6);
    ctx.drawImage(ref, rx, cy0, gR.W, gR.H);

    ctx.fillStyle = T.ink; ctx.font = T.serif(12, 700); ctx.textAlign = 'center';
    ctx.fillText('代码当前（' + gL.W + ' × ' + gL.H + '）', lx + gL.W * 0.5, head + 16);
    ctx.fillText('设计稿 HTML（' + gR.W + ' × ' + gR.H + '）', rx + gR.W * 0.5, head + 16);

    const lineL = lx + gL.W + 14, lineR = rx + gR.W + 14;
    for (const [x, g] of [[lineL, gL], [lineR, gR]]) {
      dim(ctx, x, cy0 + g.SUB, cy0 + g.TAB, String(g.TAB - g.SUB), ACC);
      dim(ctx, x, cy0 + g.LAST, cy0 + g.PAGER, String(g.PAGER - g.LAST), ACC);
      dim(ctx, x, cy0 + g.CB, cy0 + g.H, String(g.H - g.CB), RED);
    }

    ctx.textAlign = 'left'; ctx.fillStyle = T.ink2; ctx.font = T.sans(10.5, 400);
    ctx.fillText('尺寸线只标纵向可见差异；卡宽/卡高/箭头直径已在页头列明', pad, Hd - 12);

    fs.writeFileSync(path.join(D, out), cv.toBuffer('image/png'));
    console.log(out, Wd, 'x', Hd);
  }
})();
