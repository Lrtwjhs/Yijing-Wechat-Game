/* 复盘校验：棋谱压缩往返、容量与淘汰、对局里逐手抓拍、终局入库、
   回放屏两种形态能画、以及最要紧的一条——restore 不会把 AI 招出来补一手。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');
const Probe = require(path.join(__dirname, 'probe.js'));

const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  loadFont: function () { return ''; },
  vibrateShort: function () {},
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const T = require(path.join(ROOT, 'theme.js'));
const Store = require(path.join(ROOT, 'core/store.js'));
const Replay = require(path.join(ROOT, 'core/replay.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));
const Review = require(path.join(ROOT, 'screens/replay.js'));
const Rank = require(path.join(ROOT, 'engine/rank.js'));

const app = {
  invalidate: function () {},
  toast: function () {},
  back: function () {},
  openLevels: function () {},
  openReplay: function () {}
};

function render(screen, W, H) {
  const cv = createCanvas(W * 2, H * 2);
  const ctx = cv.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  screen.draw(ctx, W, H, 44, 34);
  return ctx;
}

/* ---- 一、快照压缩：数字面板与围棋的 board 字段都要能往返 ---- */
const s1 = {
  n: 3, bd: [0, 1, -2, 3], me: 1, turn: 1,
  last: { x: 1, y: 2, color: 1 }, ov: false,
  h: [{ bd: [1, 2] }], sq: [1, 2, 3], rk: ['a', 'b']
};
const p1 = Replay.pack(s1);
ok(typeof p1.bd === 'string', '棋盘压成一格一字符', p1.bd);
ok(p1.h === undefined && p1.sq === undefined && p1.rk === undefined, '悔棋栈/手顺/重复局面不入库');
const u1 = Replay.unpack(p1);
ok(JSON.stringify(u1.bd) === JSON.stringify(s1.bd), '解码后与原文一致', JSON.stringify(u1.bd));

const s2 = { board: [0, -1, 2, 0], turn: 2, hashes: {}, capMe: 1, capAI: 0 };
const p2 = Replay.pack(s2);
ok(typeof p2.board === 'string' && p2._b === 1, '围棋用 board 字段，另标 _b', p2._b);
const u2 = Replay.unpack(p2);
ok(JSON.stringify(u2.board) === JSON.stringify(s2.board), '围棋面板往返一致', JSON.stringify(u2.board));
ok(u2.hashes === undefined, '不可序列化的 Set 字段丢弃');

/* ---- 二、入库：新的在前、每人十局、访客不收 ---- */
const ua = Store.add('T_复盘甲');
ok(ua.ok, '建测试账号', ua.ok ? ua.user.id : ua.msg);
const uid = ua.user.id;
ok(Replay.push({ ts: 1, game: 'gomoku', steps: [p1] }, '') === false, '访客不记棋谱');
ok(Replay.MAX_GAMES === 100, '每人上限 100 局', Replay.MAX_GAMES);
for (let i = 1; i <= 105; i++) Replay.push({ ts: i, game: 'gomoku', steps: [p1] }, uid);
const rows = Replay.list(uid);
ok(rows.length === Replay.MAX_GAMES, '每人只留 ' + Replay.MAX_GAMES + ' 局', rows.length);
ok(rows[0].ts === 105 && rows[rows.length - 1].ts === 6, '新的在前、旧的先淘汰',
  rows[0].ts + ' … ' + rows[rows.length - 1].ts);
Replay.drop(uid);
ok(Replay.list(uid).length === 0, '删号连带清棋谱');

/* ---- 三、对局里逐手抓拍，终局入库 ---- */
const ub = Store.add('T_复盘乙');
Store.setActive(ub.user.id);
const p = new Play(app, 'gomoku', { side: 'black', levelN: 1 });
ok(!!p.engine, '五子棋对局起得来');
ok(p.steps.length === 1, '起手局面先入册', p.steps.length);
const cv = createCanvas(750, 1624);
const g = cv.getContext('2d');
g.setTransform(2, 0, 0, 2, 0, 0);
p.draw(g, 375, 812, 44, 34);
const B = p.L.board;
const pad = B.w * 0.055, cell = (B.w - pad * 2) / 14;
p.engine.tap(B.x + pad + 7 * cell, B.y + pad + 7 * cell);
ok(p.steps.length >= 2, '每落一手抓一张快照', p.steps.length);
p.over = { result: 'win', why: '连五' };
p.startedAt = Date.now() - 5000;
p.replaySave();
const saved = Replay.list(ub.user.id);
ok(saved.length === 1, '终局入库一局', saved.length);
ok(saved[0] && saved[0].steps.length >= 2 && saved[0].n >= 1, '入库带棋谱与手数',
  saved[0] && (saved[0].steps.length + ' 步 / ' + saved[0].n + ' 手'));
ok(saved[0] && saved[0].res === 'win', '胜负随流水一起入库', saved[0] && saved[0].res);

/* ---- 四、回放屏：列表能画、细看能画且字不打架 ---- */
const rv = new Review(app, ub.user.id);
const listCtx = render(rv, 375, 812);
ok(rv.hits.some(function (h) { return h.type === 'row'; }), '列表态登记了对局行');
ok(!!listCtx, '列表态绘制不炸');

rv._open(0);
const dctx = createCanvas(750, 1624).getContext('2d');
dctx.setTransform(2, 0, 0, 2, 0, 0);
const pr = Probe.attach(dctx, { dpr: 2 });
rv.draw(dctx, 375, 812, 44, 34);
pr.detach();
const outs = Probe.outside(pr.list, 375, 812, 0, 812, 0.5);
ok(outs.length === 0, '细看态文字不出界', outs.length ? outs.map(function (b) { return b.text; }).join('/') : pr.list.length + ' 框');
ok(Probe.overlaps(pr.list, 0.5).length === 0, '细看态文字不叠字');
const allText = pr.list.map(function (b) { return b.text; }).join('');
ok(allText.indexOf('回') >= 0 && allText.indexOf('放') >= 0, '细看页标题含「回放」');
ok(allText.indexOf('逆') >= 0 || allText.indexOf('旅') >= 0, '细看页有通用落款诗句');
const poem = pr.list.filter(function (b) { return b.text === '逆'; })[0];
const ctrlHit = rv.hits.filter(function (h) { return h.type === 'ctrl'; })[0];
ok(!!poem && !!ctrlHit && ctrlHit.y + ctrlHit.h <= poem.y0 + 1, '控制条落在通用落款上方',
  poem ? ('控制条底 ' + (ctrlHit.y + ctrlHit.h) + ' / 落款顶 ' + poem.y0) : '未找到落款');
ok(!!rv.engine, '细看态建起了引擎');
const st0 = Replay.unpack(saved[0].steps[0]);
ok(JSON.stringify(rv.engine.snapshot().bd) === JSON.stringify(st0.bd), '回放首帧与棋谱同一局面');

/* ---- 四·补〇、信息区两行与分段着色 ---- */
const spy = [];
const spyCv = createCanvas(750, 1624);
const spyCtx = spyCv.getContext('2d');
spyCtx.setTransform(2, 0, 0, 2, 0, 0);
const origFill = spyCtx.fillText.bind(spyCtx);
spyCtx.fillText = function (t, x, y) {
  spy.push({ t: String(t), c: String(spyCtx.fillStyle), y: y });
  return origFill(t, x, y);
};
rv.draw(spyCtx, 375, 812, 44, 34);
function lastOf(ch) {
  for (let i = spy.length - 1; i >= 0; i--) if (spy[i].t === ch) return spy[i];
  return null;
}
const vWord = saved[0].res === 'win' ? '胜' : (saved[0].res === 'draw' ? '和' : '负');
const vRank = Rank.nameOf(saved[0].lv).charAt(0);
const vB = lastOf(vWord), vR = lastOf(vRank), vS = lastOf('第'), vT = lastOf('秒');
ok(!!vB && !!vR && vB.y === vR.y, '胜负与境界同一行');
ok(!!vS && !!vT && Math.abs(vS.y - vT.y) < 1, '手数与用时同一行', vS && (vS.y + ' / ' + (vT && vT.y)));
ok(!!vB && !!vS && vS.y - vB.y >= 24, '两行行距 ≥24（不糊在一起）', vB && (vB.y + ' / ' + vS.y));
ok(!!vB && !!vR && vB.c !== vR.c, '胜负与境界颜色不同', vB && (vB.c + ' / ' + vR.c));
ok(!!vB && vB.c === String(T.jade), '胜用主题青绿', vB && vB.c);
ok(!!vS && !!vT && vS.c !== vT.c, '手数与用时颜色不同', vS && (vS.c + ' / ' + vT.c));

/* 负要朱红：改成负局再画一次，只验这一段的取色 */
rv.rows[0].res = 'lose';
spy.length = 0;
rv.draw(spyCtx, 375, 812, 44, 34);
const vL = lastOf('负');
ok(!!vL && vL.c === String(T.accent), '负用主题朱红', vL && vL.c);
rv.rows[0].res = saved[0].res;

const before = rv.step;
rv._step(1);
ok(rv.step === Math.min(before + 1, saved[0].steps.length - 1), '下一手能前进', rv.step);
rv._step(-1);
ok(rv.step === 0, '上一手能回退', rv.step);
rv._step(-5);
ok(rv.step === 0, '首手再退不越界');

/* ---- 四·补、倍速条 ---- */
ok(JSON.stringify(Review.SPEEDS) === JSON.stringify([0.75, 1, 1.25, 1.5, 1.75, 2, 4, 8]),
  '八档倍速齐全', Review.SPEEDS.join('/'));
ok(rv.speed === 1, '默认 1×', rv.speed);
ok(rv._every() === 700, '1× 时一手 700ms', rv._every());
rv._setSpeed(0);
ok(rv._every() === Math.round(700 / 0.75), '0.75× 放慢', rv._every());
rv._setSpeed(7);
ok(rv._every() === 88, '8× 加速到 88ms', rv._every());
rv._setSpeed(1);
const spdHits = rv.hits.filter(function (h) { return h.type === 'spd'; });
ok(spdHits.length === 8, '倍速条登记了 8 个命中区', spdHits.length);
const chip = spdHits[3];
rv.onTap(chip.x + chip.w * 0.5, chip.y + chip.h * 0.5);
ok(rv.speed === 3, '点芯片能切档', rv.speed);
rv._setSpeed(1);
rv._play();
ok(rv.playing && !!rv.timer, '播放起计时');
rv._setSpeed(5);
ok(rv.playing && !!rv.timer, '播放中改倍速不打断播放', rv.speed);
rv._stop();

/* ---- 四·补二、小屏（320×568）不挤爆 ---- */
const small = createCanvas(640, 1136);
const sctx = small.getContext('2d');
sctx.setTransform(2, 0, 0, 2, 0, 0);
const spr = Probe.attach(sctx, { dpr: 2 });
rv.draw(sctx, 320, 568, 20, 0);
spr.detach();
const sare = Probe.outside(spr.list, 320, 568, 0, 568, 0.5);
ok(sare.length === 0, '320×568 下文字不出界', sare.length ? sare.map(function (b) { return b.text; }).join('/') : '');
ok(rv.hits.filter(function (h) { return h.type === 'spd'; }).length === 8, '小屏倍速条仍是 8 档');
rv.destroy();

/* ---- 五、国际象棋：快照里是 AI 回合，回放不能让它自动走一手 ---- */
const uc = Store.add('T_复盘丙');
Store.setActive(uc.user.id);
const pc = new Play(app, 'chess', { side: 'white', levelN: 1 });
ok(!!pc.engine, '国象对局起得来');
pc.over = { result: 'win', why: '将死' };
pc.startedAt = Date.now() - 3000;
pc.replaySave();
const csaved = Replay.list(uc.user.id);
/* 手动把快照改成 AI 回合，模拟「存档时轮到 AI」 */
const raw = Replay.unpack(csaved[0].steps[csaved[0].steps.length - 1]);
raw.turn = 0;
csaved[0].steps[csaved[0].steps.length - 1] = Replay.pack(raw);
store[Replay.KEY] = store[Replay.KEY];      /* 保持内存档 */
const store2 = {};
store2[Replay.KEY] = {};
store2[Replay.KEY][uc.user.id] = csaved;
store[Replay.KEY] = store2[Replay.KEY];

const rc = new Review(app, uc.user.id);
rc._open(0);
const fp = rc.engine.snapshot().bd.join(',');
const mv0 = rc.engine.moves();
setTimeout(function () {
  const fp2 = rc.engine.snapshot().bd.join(',');
  ok(fp === fp2 && rc.engine.moves() === mv0, 'AI 回合的快照回放时不会自动补一手',
    '手数 ' + mv0 + ' → ' + rc.engine.moves());
  rc.destroy();
  Replay.drop(ub.user.id);
  Replay.drop(uc.user.id);
  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}, 1500);
