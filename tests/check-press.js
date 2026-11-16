/* 按压反馈校验：对自 App 版 CSS 的 :active 口径
   缩放类 .gcard/.lrow/.srow/.seal(.94)/.homebtn(.93)/.orow(.982)，过渡 .13s ease；
   换底色类 .sndbtn/.gback/.cbtn（垫底色）、.aver（opacity .62）、.rbtn.review（brightness .97）。
   用假时钟推进强度，再加像素扫描确认「真的画出来了」，不只看返回值。 */
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');

const store = { yj_persona_on: 0 };
global.wx = {
  getStorageSync: k => store[k] === undefined ? '' : store[k],
  setStorageSync: (k, v) => { store[k] = v; },
  removeStorageSync: k => { delete store[k]; },
  vibrateShort() {}, loadFont() { return ''; },
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 1, safeArea: { top: 0, bottom: 812 } })
};

/* 假时钟：按压强度靠 Date.now 推进，必须可控才能在测试里快进 */
let NOW = 1700000000000;
const realNow = Date.now;
Date.now = function () { return NOW; };

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
function near(a, b, tol) { return Math.abs(a - b) <= (tol === undefined ? 0.001 : tol); }

const T = require(ROOT + '/theme.js');
const UI = require(ROOT + '/core/ui.js');
const Home = require(ROOT + '/screens/home.js');
const Play = require(ROOT + '/screens/play.js');

const W = 375, H = 812;

function newCv() {
  const cv = createCanvas(W, H);
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  return { cv: cv, g: g };
}

/* 取值：返回像素 [r,g,b,a] */
function px(g, x, y) {
  const d = g.getImageData(Math.round(x), Math.round(y), 1, 1).data;
  return [d[0], d[1], d[2], d[3]];
}
function hexOf(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
function diffCount(ga, gb, r) {
  const A = ga.getImageData(r.x, r.y, r.w, r.h).data;
  const B = gb.getImageData(r.x, r.y, r.w, r.h).data;
  let n = 0;
  for (let i = 0; i < A.length; i += 4) {
    if (Math.abs(A[i] - B[i]) > 2 || Math.abs(A[i + 1] - B[i + 1]) > 2 || Math.abs(A[i + 2] - B[i + 2]) > 2) n++;
  }
  return n;
}
/* 沿一行从左往右找第一个与纸色不同的像素：卡片左边缘 */
function edgeAt(g, y, fromX, toX) {
  const paper = hexOf(T.paper.charAt(0) === '#' ? T.paper : '#F5F0E6');
  const w = toX - fromX;
  const d = g.getImageData(fromX, y, w, 1).data;
  for (let i = 0; i < w; i++) {
    const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2];
    if (Math.abs(r - paper[0]) > 4 || Math.abs(gg - paper[1]) > 4 || Math.abs(b - paper[2]) > 4) return fromX + i;
  }
  return -1;
}

/* ---------- 一、强度曲线 ---------- */
UI.press.reset();
ok(UI.press.busy() === false, '静止时不算忙');
ok(UI.press.scale('game:gomoku', 0.978) === 1, '未按压的块缩放恒为 1');

UI.press.begin('game:gomoku');
NOW += 65; UI.press.tick();
const half = UI.press.amt('game:gomoku');
ok(half > 0.3 && half < 0.7, '按下 65ms 走到一半左右', half.toFixed(2));
ok(UI.press.busy() === true, '按压期间算忙');

NOW += 70; UI.press.tick();
ok(near(UI.press.amt('game:gomoku'), 1), '130ms 收满', UI.press.amt('game:gomoku').toFixed(3));
ok(near(UI.press.scale('game:gomoku', 0.978), 0.978, 0.0005), '缩放收到 .978', UI.press.scale('game:gomoku', 0.978).toFixed(4));
ok(UI.press.scale('game:weichi', 0.978) === 1, '别的块不受影响');

UI.press.end();
NOW += 65; UI.press.tick();
const back = UI.press.scale('game:gomoku', 0.978);
ok(back > 0.978 && back < 0.995, '抬手 65ms 弹回一半左右', back.toFixed(4));
NOW += 80; UI.press.tick();
ok(UI.press.scale('game:gomoku', 0.978) === 1, '130ms 完全弹回');
ok(UI.press.busy() === false, '弹回后不再忙');

UI.press.begin('back');
UI.press.reset();
ok(UI.press.busy() === false && UI.press.amt('back') === 0, '换屏清零后无残留');

/* ---------- 二、首页卡片：真的画小了 ---------- */
const A = newCv(), B = newCv();
Home.draw(A.g, W, H, 0, 0);
const L = Home.layout(W, H, 0, 0);
/* 首页 hits 是模块内私有，这里按 layout 自己算矩形（首张卡即五子棋） */
const cardRect = { x: L.cardMX, y: L.cardsTop, w: L.cardsW, h: L.cardH };
const midY = Math.round(cardRect.y + cardRect.h * 0.5);
const e1 = edgeAt(A.g, midY, 0, 120);
ok(e1 > 0 && e1 <= 20, '未按时卡片左边缘在 18px 处', e1);

UI.press.begin('game:gomoku');
NOW += 200; UI.press.tick();
Home.draw(B.g, W, H, 0, 0);
const e2 = edgeAt(B.g, midY, 0, 120);
const shift = e2 - e1;
const expect = (1 - 0.978) * L.cardsW * 0.5;
ok(shift > 0, '按下后左边缘右移（卡片变小）', 'Δ' + shift + 'px');
ok(near(shift, expect, 2.2), '位移与 .978 的理论值吻合', 'Δ' + shift + ' vs ' + expect.toFixed(2));

/* 卡内变化明显，卡外不变 */
const inCard = { x: Math.round(cardRect.x), y: Math.round(cardRect.y), w: Math.round(cardRect.w), h: Math.round(cardRect.h) };
const outCard = { x: 0, y: 0, w: 375, h: Math.max(0, Math.floor(cardRect.y) - 4) };
const nIn = diffCount(A.g, B.g, inCard);
const nOut = diffCount(A.g, B.g, outCard);
ok(nIn > 200, '卡片区域内确有重绘', nIn + 'px');
ok(nOut === 0, '卡片之外一个像素都没动', nOut + 'px');

/* ---------- 三、朱印：.94，比卡片缩得多 ---------- */
const C = newCv();
UI.press.reset();
UI.press.begin('seal');
NOW += 200; UI.press.tick();
Home.draw(C.g, W, H, 0, 0);
const ny = Math.round(L.sealY + L.sealSize * 0.5);
/* 朱印是朱红底：沿行找第一个朱红像素 */
function firstSeal(g, y) {
  const d = g.getImageData(0, y, 375, 1).data;
  for (let x = 200; x < 375; x++) {
    const r = d[x * 4], gg = d[x * 4 + 1], b = d[x * 4 + 2];
    if (r > 120 && gg < 90 && b < 90) return x;
  }
  return -1;
}
const s1 = firstSeal(A.g, ny), s2 = firstSeal(C.g, ny);
ok(s1 > 0 && s2 > 0, '朱印两侧都能找到朱红边界', s1 + ' / ' + s2);
ok(s2 - s1 > 1, '朱印按下后内缩', 'Δ' + (s2 - s1) + 'px');
/* 印章只有 52px 宽，绝对位移自然小于 339px 的卡片，比的是内缩比例 */
const sealRatio = (s2 - s1) / L.sealSize;
const cardRatio = shift / L.cardsW;
ok(sealRatio > cardRatio * 1.6, '朱印内缩比例明显大于卡片（.94 对 .978）',
  sealRatio.toFixed(3) + ' > ' + cardRatio.toFixed(3));

/* ---------- 四、页头图标：垫了 line 底色 ---------- */
UI.press.reset();
const P = newCv();
const app = { invalidate() {}, back() {}, home() {}, openPlay() {}, toast() {} };
const pb = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
pb.draw(P.g, W, H, 0, 0);
const snd = (pb.hits || []).filter(h => h.type === 'snd')[0];
ok(!!snd, '对局页有音效钮');
const sndCx = Math.round(snd.x + snd.w * 0.5);
const sndCy = Math.round(snd.y + snd.h * 0.5);
/* 取图标外侧一格（纽内但不在图标笔迹上）比对底色 */
const probe = { x: sndCx - 16, y: sndCy - 14 };
const p1 = px(P.g, probe.x, probe.y);
UI.press.begin('snd');
NOW += 200; UI.press.tick();
const P2 = newCv();
pb.draw(P2.g, W, H, 0, 0);
const p2 = px(P2.g, probe.x, probe.y);
ok(p1[0] !== p2[0] || p1[1] !== p2[1], '音效钮按下后底色变了', p1.slice(0, 3) + ' → ' + p2.slice(0, 3));

/* ---------- 五、控条：按的是哪一键 ---------- */
UI.press.reset();
const onBtn = pb.L.btns.filter(b => b.on)[0];
const hit = pb.pressAt(onBtn.x + 4, onBtn.y + 4);
ok(!!hit && hit.pk === 'cbtn:' + onBtn.id, '控条按下命中到具体键', hit && hit.pk);
/* 相邻键各自独立：取一个不同的可用键 */
const onBtn2 = pb.L.btns.filter(b => b.on)[1];
if (onBtn2) {
  const hit2 = pb.pressAt(onBtn2.x + 4, onBtn2.y + 4);
  ok(!!hit2 && hit2.pk !== hit.pk, '相邻键各自独立', hit2 && hit2.pk);
} else {
  ok(true, '相邻键各自独立（本局只有一个可用键，跳过）');
}

/* 置灰键不参与按压（App 版 pointer-events:none） */
const offBtn = pb.L.btns.filter(b => !b.on)[0];
if (offBtn) {
  const h3 = pb.pressAt(offBtn.x + 4, offBtn.y + 4);
  ok(!h3, '置灰键按下不缩放', h3 && h3.pk);
} else {
  ok(true, '置灰键按下不缩放（本局无置灰键，跳过）');
}

/* ---------- 六、礼数行：.982 ---------- */
pb.openMore && pb.openMore();
if (pb.askBox && pb.askBox.menu) {
  pb.draw(P.g, W, H, 0, 0);
  const r0 = pb.menuRects[0];
  const h4 = pb.pressAt(r0.x + 10, r0.y + 10);
  ok(!!h4 && h4.pk === 'orow:0', '礼数行按下命中', h4 && h4.pk);
} else {
  ok(false, '礼数面板未打开，无法验行按压');
}

/* ---------- 七、结算卡压着：返回钮不给按下态，其它顶栏钮照旧 ---------- */
{
  const q = new Play(app, 'gomoku', { levelN: 2, side: 'black' });
  q.draw(P.g, W, H, 0, 0);
  q.over = { title: '胜', sub: '', line: '', result: 'win', hidden: false };
  q.draw(P.g, W, H, 0, 0);
  let backHit = null, sndHit = null;
  for (const h of q.hits) {
    if (h.type === 'back') backHit = h;
    if (h.type === 'snd') sndHit = h;
  }
  ok(!!backHit && !!sndHit, '结算卡上仍能取到两个顶栏钮');
  const rb = q.pressAt(backHit.x + 4, backHit.y + 4);
  ok(!rb, '结算卡压着时返回钮不参与按压（点下去没反应，不该给缩/变色）', rb && rb.pk);
  const rs = sndHit && q.pressAt(sndHit.x + 4, sndHit.y + 4);
  ok(!!rs && rs.pk === 'snd', '同排音效钮仍可按下', rs && rs.pk);
}

/* ---------- 八、换键起手：新块从 0 开始，不继承上一块的强度 ---------- */
{
  UI.press.reset();
  UI.press.begin('game:gomoku');
  NOW += 65; UI.press.tick();
  const half = UI.press.amt('game:gomoku');
  ok(half > 0.3 && half < 0.7, '第一块推到一半', half.toFixed(2));
  UI.press.begin('game:go');
  ok(UI.press.amt('game:go') === 0, '换一块按下时新块强度为 0', String(UI.press.amt('game:go')));
  NOW += 130; UI.press.tick();
  ok(UI.press.amt('game:go') > 0.99, '130ms 后新块到位', UI.press.amt('game:go').toFixed(2));
  UI.press.reset();
}

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
Date.now = realNow;
process.exit(fail ? 1 : 0);
