/* 设计稿弹窗 → 定版 PNG
   用本机 Chrome/Edge 无头模式直接渲染 _auto/*.html（同一份设计稿 CSS），
   再按卡片 330×477（丙 330×420）裁出来，2× 像素。 */
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const D = __dirname;
const OUT = path.join(D, '_shot');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CASES = [
  ['sheet-save.html', '定版-存档.png', 477],
  ['sheet-full-a.html', '定版-存储已满-甲.png', 477],
  ['sheet-full-b.html', '定版-存储已满-乙.png', 477],
  ['sheet-full-c.html', '定版-存储已满-丙.png', 420]
];

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);

(async function () {
  for (const [src, out, h] of CASES) {
    const raw = path.join(OUT, src.replace('.html', '.png'));
    execFileSync(CHROME, [
      '--headless=new', '--disable-gpu', '--hide-scrollbars',
      '--force-device-scale-factor=2',
      '--window-size=375,812',
      '--screenshot=' + raw,
      'file:///' + path.join(D, '_auto', src).replace(/\\/g, '/')
    ], { stdio: 'ignore' });

    const img = await loadImage(raw);
    /* 卡片：x 22.5→45（2×），顶 0，宽 330→660，高 h */
    const cv = createCanvas(660, h * 2);
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 45, 0, 660, h * 2, 0, 0, 660, h * 2);
    fs.writeFileSync(path.join(D, out), cv.toBuffer('image/png'));
    console.log(out, img.width + 'x' + img.height, '->', '660x' + h * 2);
  }
})();
