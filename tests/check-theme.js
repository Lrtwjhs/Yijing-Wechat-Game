/* 验证换肤提示：对局页与首页都要弹，文案取 T.note，时长 1300ms
   （照 App 版 applyTheme 的 note(th.note, 1300)） */
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = require('path').join(__dirname, '..');
const store = { yj_persona_on: 0 };
global.wx = {
  getStorageSync: k => store[k] === undefined ? '' : store[k],
  setStorageSync: (k, v) => { store[k] = v; },
  removeStorageSync: k => { delete store[k]; },
  vibrateShort() {}, loadFont() { return ''; },
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } })
};

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const T = require(ROOT + '/theme.js');
const Play = require(ROOT + '/screens/play.js');
const Home = require(ROOT + '/screens/home.js');

const calls = [];
const app = {
  invalidate() {}, back() {}, home() {}, openPlay() {},
  toast: function (t, ms) { calls.push({ t: t, ms: ms }); }
};
const cv = createCanvas(750, 1624);
const g = cv.getContext('2d');
g.setTransform(2, 0, 0, 2, 0, 0);

/* ---- 对局页 ---- */
const before = T.id;
const p = new Play(app, 'gomoku', { side: 'black', levelN: 3 });
p.draw(g, 375, 812, 44, 34);
const dots = (p.hits || []).filter(h => h.type === 'theme');
ok(dots.length === 5, '对局页有五个主题圆点', dots.length);

const other = dots.filter(d => d.id !== before)[0];
calls.length = 0;
p.onTap(other.x + other.w * 0.5, other.y + other.h * 0.5);
ok(calls.length === 1, '换肤后弹一条提示', calls.length);
ok(calls[0] && /·/.test(calls[0].t), '文案是「甲 · 乙」这种 note', calls[0] && calls[0].t);
ok(calls[0] && calls[0].ms === 1300, '时长 1300ms', calls[0] && calls[0].ms);
ok(T.id === other.id, '主题确实换了', T.id);

/* 再点已选中的那个圆点：照 App 版 applyTheme 的写法，它不看是否变化，
   点了就 note 一句 —— 这里验的就是这个口径，别按「省一次提示」想当然 */
const same = (p.hits || []).filter(h => h.type === 'theme' && h.id === T.id)[0];
calls.length = 0;
p.onTap(same.x + same.w * 0.5, same.y + same.h * 0.5);
ok(calls.length === 1, '点当前主题同样会提示（App 版就是这么写的）', calls.length);

/* ---- 首页 ---- */
T.set(before);
const L = Home.layout(375, 812, 44, 34);
const r0 = L.dotSize / 2;
/* 选一个非当前主题的圆点 */
let dotIdx = -1;
const ids = ['xuanzhi', 'tianqing', 'zhuqing', 'subai', 'moyu'];
for (let i = 0; i < ids.length; i++) { if (ids[i] !== T.id) { dotIdx = i; break; } }
const dx = L.dotsX + dotIdx * (L.dotSize + L.dotGap) + r0;
const dy = L.dotsY + r0;
calls.length = 0;
Home.born = Date.now() - 5000;
Home.draw(g, 375, 812, 44, 34);
Home.onTap(dx, dy, app);
ok(calls.length === 1, '首页换肤也弹提示', calls.length);
ok(calls[0] && calls[0].ms === 1300, '首页时长也是 1300ms', calls[0] && calls[0].ms);
ok(calls[0] && calls[0].t.indexOf('·') > 0, '首页文案同样是 note', calls[0] && calls[0].t);

T.set(before);
console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
