/* 棋盘格线像素对齐校验
   一、core/ui.js 导出 crisp，且按当前变换比例算物理像素
   二、奇偶线宽各自吸到「线心」：奇数宽对齐 x.5，偶数宽对齐整数
   三、真画一条线：对齐后只占应有的像素列；不对齐会摊成三列淡边
   四、源码护栏：五个棋盘都走 UI.crisp */
const path = require('path');
const fs = require('fs');
const { createCanvas } = require('@napi-rs/canvas');
const { ROOT, ok, title, done } = require('./harness');

const UI = require(path.join(ROOT, 'core/ui.js'));

title('导出与比例');

ok(typeof UI.crisp === 'function', 'core/ui.js 导出 crisp');

/* 假变换：x 2 倍、y 3 倍，验证 x/y 分别取 a/d */
const fake = { getTransform: () => ({ a: 2, d: 3, e: 0, f: 0 }) };
const C1 = UI.crisp(fake, 1);
ok(Math.abs(C1.lw - 1) < 1e-9, 'DPR2·1px → 物理 2px，线宽折回 1', C1.lw);
ok(Math.abs(C1.x(10.3) * 2 - Math.round(10.3 * 2)) < 1e-9, '偶数宽吸到整数物理像素', C1.x(10.3) * 2);
ok(Math.abs(C1.y(10.3) * 3 - Math.round(10.3 * 3)) < 1e-9, 'y 方向用 d 比例', C1.y(10.3) * 3);

const C2 = UI.crisp(fake, 0.5);
ok(Math.abs(C2.lw - 0.5) < 1e-9, 'DPR2·0.5px → 物理 1px', C2.lw);
ok(Math.abs(C2.x(10.3) * 2 - (Math.round(10.3 * 2) + 0.5)) < 1e-9, '奇数宽吸到 x.5', C2.x(10.3) * 2);

/* 棋盘常 translate 到小数位置：平移量必须一起对齐，否则局部坐标吸好了，
   到设备上仍落在半像素 */
const fake2 = { getTransform: () => ({ a: 2, d: 2, e: 5.3, f: -1.1 }) };
const C4 = UI.crisp(fake2, 1);
const devX = C4.x(10.3) * 2 + 5.3;
const devY = C4.y(10.3) * 2 - 1.1;
ok(Math.abs(devX - Math.round(devX)) < 1e-9, '平移量 e 参与对齐', devX);
ok(Math.abs(devY - Math.round(devY)) < 1e-9, '平移量 f 参与对齐', devY);

/* 没有 getTransform 时退回比例 1，仍按整像素对齐 */
const C3 = UI.crisp({}, 1);
ok(C3.lw === 1 && C3.x(10.3) === 10.5, '无 getTransform 时按 1 倍对齐', C3.x(10.3));

title('实际栅格');

/* 2 倍画布上画一条竖线，看它占几列像素。对齐后应只有该占的列是满色，
   不对齐则被抗锯齿摊成相邻三列淡边。 */
function lineCols(half) {
  const cv = createCanvas(80, 40);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.strokeStyle = '#000000';
  const x = half ? UI.crisp(g, 0.5).x(10.3) : 10.3;
  g.lineWidth = half ? UI.crisp(g, 0.5).lw : 0.5;
  g.beginPath();
  g.moveTo(x, 3);
  g.lineTo(x, 17);
  g.stroke();
  const d = g.getImageData(0, 20, 80, 1).data;
  const cols = [];
  for (let i = 0; i < 80; i++) {
    const a = d[i * 4 + 3];
    if (a > 0) cols.push({ i: i, a: a });
  }
  return cols;
}

const crispCols = lineCols(true);
ok(crispCols.length === 1 && crispCols[0].a === 255, '对齐后只占一列且满色', JSON.stringify(crispCols));
const rawCols = lineCols(false);
ok(rawCols.length >= 2 && rawCols.some(function (c) { return c.a < 255; }),
  '不对齐会被摊成多列淡边', JSON.stringify(rawCols));

title('源码护栏');

const ENGINES = ['gomoku.js', 'reversi.js', 'go.js', 'xiangqi.js', 'chess.js'];
for (let i = 0; i < ENGINES.length; i++) {
  const src = fs.readFileSync(path.join(ROOT, 'engine', ENGINES[i]), 'utf8');
  ok(src.indexOf('UI.crisp(') >= 0, ENGINES[i] + ' 调用 UI.crisp', (src.match(/UI\.crisp\(/g) || []).length + ' 处');
}

done();
