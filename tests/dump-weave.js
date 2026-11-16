/* 离屏出图：五套主题各一张首页 + 一张难度页，用来肉眼比对纹样浓淡。
   产物在 tests/out/（已 gitignore）。node tests/dump-weave.js */
const H = require('./harness.js');
const fs = require('fs');
const path = require('path');

/* 入场动效（UI.rise）在构造时就记下出生时刻，同步出图会抓到还没淡入的第一帧，
   故把时钟往前提 3 秒，让所有行都到齐了再画 */
const realNow = Date.now;
let skew = 0;
Date.now = () => realNow() + skew;

const { wx } = H.makeWx();
global.wx = wx;

const T = require(path.join(H.ROOT, 'theme.js'));
const Store = require(path.join(H.ROOT, 'core', 'store.js'));
const Home = require(path.join(H.ROOT, 'screens', 'home.js'));
const Levels = require(path.join(H.ROOT, 'screens', 'levels.js'));
const Weave = require(path.join(H.ROOT, 'core', 'weave.js'));

Store.add('一苇杭之');
const OUT = path.join(__dirname, 'out');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

for (const t of T.list()) {
  T.set(t.id);
  Weave.reset();
  const s = H.screen();
  skew = 3000;
  Home.draw(s.g, H.W, H.H, 44, 34);
  skew = 0;
  fs.writeFileSync(path.join(OUT, 'weave-home-' + t.id + '.png'), s.cv.toBuffer('image/png'));
  process.stdout.write(t.id + ' ');
}

T.set('xuanzhi');
Weave.reset();
{
  const app = { invalidate() {}, toast() {}, back() {}, openSortition() {} };
  const s = H.screen();
  skew = 3000;
  new Levels(app, 'go').draw(s.g, H.W, H.H, 44, 34);
  skew = 0;
  fs.writeFileSync(path.join(OUT, 'weave-levels.png'), s.cv.toBuffer('image/png'));
}
console.log('\n已出图到 ' + OUT);
