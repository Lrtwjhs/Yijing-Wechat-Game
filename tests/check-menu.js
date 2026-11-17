/* 胶囊避让校验：小游戏右上角的「···」由微信原生绘制，位置机型各异且不能移动。
   真机实测（Mi 10 / 逻辑宽 392.7）：胶囊 x 287→384、y 32→65，
   而页头图标钮原本在 y 40→78、x 341→379 —— 竖向重叠 25px、横向全落其中，
   按钮基本整颗被吞。这里锁住三条红线：
   ① 按钮带顶边不得高于胶囊底边；
   ② 按钮带必须完整落在页头内（下方内容不得被压）；
   ③ 没有胶囊的环境（离屏测试 / 非小游戏宿主）行为与改动前逐值一致。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');

global.wx = global.wx || {
  getStorageSync: function () { return ''; },
  setStorageSync: function () {},
  removeStorageSync: function () {},
  vibrateShort: function () {},
  loadFont: function () { return ''; }
};

const P = require(path.join(ROOT, 'core/page.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const cv = createCanvas(750, 1624);
const ctx = cv.getContext('2d');
ctx.setTransform(2, 0, 0, 2, 0, 0);

const W = 392.7, SAFE = 28;

/* ---------- 一、无胶囊：必须与改动前同值 ---------- */
P.setMenu(null);
ok(P.btnBandTop(W, SAFE) === SAFE + 12, '无胶囊时按钮带回到原位', 'top=' + P.btnBandTop(W, SAFE));
ok(P.headBottom(W, SAFE) === SAFE + 62, '无胶囊时页头高不变', 'bottom=' + P.headBottom(W, SAFE));

/* ---------- 二、Mi 10 实测胶囊 ---------- */
const MI10 = { left: 287.3, right: 383.6, top: 32, bottom: 64.7, width: 96.3, height: 32.7 };
P.setMenu(MI10);
const band = P.btnBandTop(W, SAFE);
const hb = P.headBottom(W, SAFE);

ok(band >= MI10.bottom, '按钮带顶边不低于胶囊底边', band.toFixed(1) + ' vs ' + MI10.bottom);
ok(band - MI10.bottom >= 6, '按钮带与胶囊留出净距', (band - MI10.bottom).toFixed(1) + 'px');
ok(band + 38 + 12 <= hb, '按钮带完整落在页头内', (band + 50).toFixed(1) + ' ≤ ' + hb.toFixed(1));

/* head() 的返回值必须与 headBottom 同源，否则各屏 layout 与实画会错位 */
const hd = P.head(ctx, W, SAFE, { title: '五子棋', btns: [{ type: 'persona' }, { type: 'snd' }, { type: 'offer' }] });
ok(Math.abs(hd.bottom - hb) < 0.01, 'head().bottom 与 headBottom 同源',
  hd.bottom.toFixed(1) + ' / ' + hb.toFixed(1));
ok(hd.btns.length === 3, '三枚图标钮都登记了命中区', String(hd.btns.length));
ok(hd.btns.every(function (b) { return Math.abs(b.y - band) < 0.01; }),
  '每个图标钮的 y 都跟着按钮带走', 'y=' + hd.btns.map(function (b) { return b.y.toFixed(1); }).join(','));
/* 页头整组同带：只让图标钮下移、左边留在原位会导致左右不齐（真机上看得很明显） */
ok(hd.backRect.y === band, '返回钮与图标钮同一条带', 'y=' + hd.backRect.y + ' / band=' + band);

/* 按钮带的横向仍靠右排，不能被竖向避让带歪 */
const rightMost = Math.max.apply(null, hd.btns.map(function (b) { return b.x + b.w; }));
ok(Math.abs(rightMost - (W - 14)) < 0.01, '最右一枚仍距右边 14', rightMost.toFixed(1));

/* ---------- 三、兜底估算 ---------- */
const est = P.estimateMenu(W, SAFE);
ok(est.bottom === SAFE + 36, '兜底估算的胶囊底边 = 状态栏 + 36', String(est.bottom));
ok(est.right === W - 7 && est.width === 87, '兜底估算右侧留 7、宽 87', est.right + ' / ' + est.width);

/* ---------- 四、低状态栏：胶囊比原位还高时不得把按钮拽下去 ---------- */
P.setMenu({ left: 300, right: 380, top: 2, bottom: 10, width: 80, height: 8 });
ok(P.btnBandTop(W, SAFE) === SAFE + 12, '胶囊在按钮带之上时不产生位移',
  'top=' + P.btnBandTop(W, SAFE));

/* ---------- 五、复位可靠 ---------- */
P.setMenu(null);
ok(P.btnBandTop(W, SAFE) === SAFE + 12, '复位后回到无胶囊行为', 'top=' + P.btnBandTop(W, SAFE));
P.setMenu({ width: 0, height: 0 });
ok(P.btnBandTop(W, SAFE) === SAFE + 12, '零尺寸的读取结果视为无胶囊', 'top=' + P.btnBandTop(W, SAFE));

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
