/* 像素回归：代码真实渲染 vs 设计稿渲染，逐像素比，输出差异率与热图
   左图 = _preview/实现-*.png（play.js 真实绘制函数，整屏 750×1624，按卡片几何裁出）
   右图 = _preview/定版-*.png（设计稿同一份 CSS，Chrome 无头截图）
   容差 24（每通道）；超过即算差异像素。热图里红 = 差异，灰 = 一致。 */
const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const D = __dirname;
const TOL = 24;
const RATE_FAIL = 0.05;   /* 差异像素超过 5% 判失败 */

const CASES = [
  ['实现-存档.png', '定版-存档.png', '存档', 5],
  ['实现-存储已满-甲.png', '定版-存储已满-甲.png', '存储已满-甲', 5],
  ['实现-存储已满-乙.png', '定版-存储已满-乙.png', '存储已满-乙', 5],
  ['实现-存储已满-丙.png', '定版-存储已满-丙.png', '存储已满-丙', 4]
];

(async function () {
  let bad = 0;
  for (const [af, bf, name, rows] of CASES) {
    const raw = await loadImage(path.join(D, af));
    const B = await loadImage(path.join(D, bf));

    /* 按卡片几何从整屏里裁：宽 330、5 行高 477、4 行高 420，居中 */
    const ch = 101 + rows * 57 + 91;
    const cy = Math.max(58, (812 - ch) / 2);
    const W = 660, H = ch * 2;
    const A = createCanvas(W, H);
    A.getContext('2d').drawImage(raw, 45, cy * 2, W, H, 0, 0, W, H);

    if (B.width !== W || B.height !== H) {
      console.log('> FAIL  ' + name + '  尺寸不一致 ' + W + 'x' + H + ' vs ' + B.width + 'x' + B.height);
      bad++;
      continue;
    }

    const bc = createCanvas(B.width, B.height);
    bc.getContext('2d').drawImage(B, 0, 0);
    const ga = A.getContext('2d'), gb = bc.getContext('2d');
    const da = ga.getImageData(0, 0, W, H).data;
    const db = gb.getImageData(0, 0, W, H).data;

    const out = createCanvas(W, H), go = out.getContext('2d');
    const od = go.createImageData(W, H);
    let diff = 0, maxd = 0;
    const rowsHit = new Array(H).fill(0);
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(
        Math.abs(da[i] - db[i]),
        Math.abs(da[i + 1] - db[i + 1]),
        Math.abs(da[i + 2] - db[i + 2])
      );
      if (d > maxd) maxd = d;
      const p = i >> 2;
      const y = (p / W) | 0;
      if (d > TOL) {
        diff++; rowsHit[y]++;
        od.data[i] = 201; od.data[i + 1] = 58; od.data[i + 2] = 44; od.data[i + 3] = 255;
      } else {
        od.data[i] = 210; od.data[i + 1] = 206; od.data[i + 2] = 198; od.data[i + 3] = 70;
      }
    }
    go.putImageData(od, 0, 0);
    fs.writeFileSync(path.join(D, '像素差-' + name + '.png'), out.toBuffer('image/png'));

    const rate = diff / (W * H);
    /* 差异最集中的 5 个 20px 带，换算成 CSS px（2× 像素） */
    const bands = [];
    for (let y0 = 0; y0 < H; y0 += 20) {
      let s = 0;
      for (let y = y0; y < Math.min(H, y0 + 20); y++) s += rowsHit[y];
      bands.push([y0 / 2, s]);
    }
    bands.sort((a, b) => b[1] - a[1]);
    const top = bands.slice(0, 5).map(b => 'y' + Math.round(b[0]) + '(' + b[1] + ')').join(' ');
    const mark = rate > RATE_FAIL ? '> FAIL' : '  PASS';
    if (rate > RATE_FAIL) bad++;
    console.log(mark + '  ' + name.padEnd(12) + ' 差异 ' + (rate * 100).toFixed(2) + '%  最大通道差 ' + maxd + '  热点 ' + top);
  }
  console.log('\n结果: ' + (CASES.length - bad) + ' 通过, ' + bad + ' 失败（阈值 ' + (RATE_FAIL * 100) + '%）');
  process.exit(bad ? 1 : 0);
})();
