/* 复盘校验：棋谱压缩往返、最近 10 / 手动 100 与存谱去重、对局里逐手抓拍、
   终局入库、回放屏能画，以及最要紧的一条——restore 不会把 AI 招出来补一手。 */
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
  toast: function (t) { app.lastToast = t; },
  back: function () {},
  openLevels: function () {},
  openReplay: function (uid, id) { app.replay = [uid, id]; }
};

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

/* ---- 二、入库：新的在前、最近只留十局、存谱就地移组、访客不收 ---- */
const ua = Store.add('T_复盘甲');
ok(ua.ok, '建测试账号', ua.ok ? ua.user.id : ua.msg);
const uid = ua.user.id;
ok(Replay.push({ ts: 1, game: 'gomoku', steps: [p1] }, '') === false, '访客不记棋谱');
ok(Replay.MAX_RECENT === 10 && Replay.MAX_PINNED === 100, '最近 10 / 手动 100',
  Replay.MAX_RECENT + ' / ' + Replay.MAX_PINNED);
for (let i = 1; i <= 25; i++) Replay.push({ ts: i, game: 'gomoku', steps: [p1] }, uid);
const rows = Replay.list(uid);
ok(rows.length === Replay.MAX_RECENT, '最近只留 ' + Replay.MAX_RECENT + ' 局', rows.length);
ok(rows[0].ts === 25 && rows[rows.length - 1].ts === 16, '新的在前、旧的先淘汰',
  rows[0].ts + ' … ' + rows[rows.length - 1].ts);
ok(!!rows[0].id, '每条棋谱都有 id', rows[0].id);

const keep = rows[0].id;
const pr = Replay.pin(uid, keep);
ok(pr.ok, '存谱成功');
ok(Replay.pinned(uid).length === 1 && Replay.recent(uid).length === 10,
  '存谱后仍留在最近', Replay.pinned(uid).length + ' / ' + Replay.recent(uid).length);
const keepRec = Replay.find(uid, keep);
ok(keepRec && keepRec.pinTs > keepRec.ts, '存谱时间单独记下',
  keepRec && (keepRec.ts + ' / ' + keepRec.pinTs));
ok(Replay.list(uid).length === 10, '总条数不变', Replay.list(uid).length);
ok(Replay.pin(uid, keep).ok && Replay.pinned(uid).length === 1, '重复存谱不重复计');
/* 取消存谱：只去掉存谱标记，最近里还在 */
Replay.unpin(uid, keep);
ok(Replay.pinned(uid).length === 0 && Replay.recent(uid).length === 10,
  '取消存谱后仍在最近');
ok(!!Replay.find(uid, keep), '取消存谱不删数据');
Replay.pin(uid, keep);
ok(Replay.pinned(uid).length === 1, '可重新存谱');
ok(Replay.remove(uid, keep) && !Replay.find(uid, keep), '删谱按 id 删掉');
ok(Replay.list(uid).length === 9, '删后少一条', Replay.list(uid).length);

/* 最近淘汰只清最近标记，存谱那条一直在 */
const keep2 = Replay.recent(uid)[0].id;
Replay.pin(uid, keep2);
for (let i = 0; i < 20; i++) Replay.push({ ts: 2000 + i, game: 'gomoku', steps: [p1] }, uid);
ok(Replay.pinned(uid).length === 1, '最近淘汰不碰存谱', Replay.pinned(uid).length);
ok(Replay.recent(uid).length === 10, '最近仍是十局', Replay.recent(uid).length);
ok(Replay.list(uid).length === 11, '存谱那条仍在库', Replay.list(uid).length);

/* 手动满 100：第 101 局拒绝 */
for (let i = 0; i < 100; i++) {
  const r = Replay.push({ ts: 3000 + i, game: 'gomoku', steps: [p1] }, uid);
  Replay.pin(uid, r);
}
ok(Replay.pinned(uid).length === 100, '手动存满 100 局', Replay.pinned(uid).length);
const extra = Replay.push({ ts: 9999, game: 'gomoku', steps: [p1] }, uid);
const over = Replay.pin(uid, extra);
ok(!over.ok && over.msg.indexOf('100') >= 0, '第 101 局存谱被拒并提示', over.msg);
Replay.drop(uid);
ok(Replay.list(uid).length === 0, '删号连带清棋谱');

/* ---- 二·补、旧数据迁移：没有 id / pinned 的老数组，读时裁到 10 ---- */
const legacy = [];
for (let i = 1; i <= 30; i++) legacy.push({ ts: i, game: 'gomoku', res: 'win', steps: [p1] });
store[Replay.KEY] = {};
store[Replay.KEY]['legacy'] = legacy;
const lm = Replay.list('legacy');
ok(lm.length === 10, '旧数据读时裁到最近 10', lm.length);
ok(!!lm[0].id && lm[0].pinned === false, '旧数据补上 id 与 pinned', lm[0].id + ' / ' + lm[0].pinned);
ok(lm[0].inRecent === true, '旧数据未存谱的留在最近');
ok(lm[0].ts === 30 && lm[9].ts === 21, '留下的是最新的十条', lm[0].ts + ' … ' + lm[9].ts);
delete store[Replay.KEY];

/* 旧存谱没有 pinTs：读时补成终局时刻，不把「现在」当存谱时间 */
store[Replay.KEY] = {};
store[Replay.KEY]['oldp'] = [{ ts: 42, pinned: true, game: 'gomoku', steps: [p1] }];
const op = Replay.list('oldp');
ok(op.length === 1 && op[0].pinTs === 42, '旧存谱补上存谱时间', op[0] && op[0].pinTs);
ok(op[0].inRecent === false, '旧存谱沿用只留在存谱的口径');
delete store[Replay.KEY];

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
ok(!!p.replayId && p.replayId === saved[0].id, '对局记住本局棋谱 id', p.replayId);
ok(saved[0] && saved[0].steps === undefined, '列表只给索引，不带整册快照');
const savedRec = Replay.find(ub.user.id, saved[0].id);
ok(!!savedRec && savedRec.steps.length >= 2 && savedRec.n >= 1, '入库带棋谱与手数',
  savedRec && (savedRec.steps.length + ' 步 / ' + savedRec.n + ' 手'));
ok(!!savedRec && savedRec.res === 'win', '胜负随流水一起入库', savedRec && savedRec.res);
ok(saved[0] && saved[0].pinned === false, '新入库的默认未收藏');

/* ---- 三·补、查看战局后：复盘回放 / 棋谱存档 / 重开 ---- */
p.draw(g, 375, 812, 44, 34);
ok(!!p.overReview, '结算卡有「查看战局」');
p.onTap(p.overReview.x + p.overReview.w * 0.5, p.overReview.y + p.overReview.h * 0.5);
ok(p.overClosed, '查看战局后收起结算卡');
p.draw(g, 375, 812, 44, 34);
function endBtn(id) {
  const bs = p.L.btns || [];
  for (let i = 0; i < bs.length; i++) if (bs[i].id === id) return bs[i];
  return null;
}
const bReplay = endBtn('endReplay');
const bArch = endBtn('endArchive');
const bRestart = endBtn('endRestart');
ok(!!bReplay && !!bArch && !!bRestart, '棋面底部有复盘回放 / 棋局存谱 / 重开',
  (p.L.btns || []).map(function (b) { return b.id; }).join(','));
const endIds = (p.L.btns || []).map(function (b) { return b.id; });
ok(endIds.join(',') === 'endReplay,endRestart,endArchive',
  '终局底栏按 复盘最左 / 重开居中 / 存谱最右 排列', endIds.join(','));
p.onTap(bArch.x + bArch.w * 0.5, bArch.y + bArch.h * 0.5);
ok(p.overPinned && Replay.pinned(ub.user.id).length === 1, '棋谱存档把本局移入存谱',
  Replay.pinned(ub.user.id).length);
p.draw(g, 375, 812, 44, 34);
ok(endBtn('endArchive').on === false && endBtn('endArchive').label === '已存谱',
  '存过之后按钮置灰并改名');
p.onTap(bArch.x + bArch.w * 0.5, bArch.y + bArch.h * 0.5);
ok(Replay.pinned(ub.user.id).length === 1, '再点不重复存', Replay.pinned(ub.user.id).length);
p.onTap(bReplay.x + bReplay.w * 0.5, bReplay.y + bReplay.h * 0.5);
ok(!!app.replay && app.replay[0] === ub.user.id && app.replay[1] === p.replayId,
  '复盘回放打开本局', app.replay && app.replay.join(' / '));
p.thinking = false;   /* 手造终局没过 ctx.gameOver，思考标记得手动落下 */
p.onTap(bRestart.x + bRestart.w * 0.5, bRestart.y + bRestart.h * 0.5);
ok(!!p.askBox && p.askBox.title === '另开新局', '重开先问一句', p.askBox && p.askBox.title);
p.askBox = null;
Replay.pin(ub.user.id, p.replayId);

/* ---- 三·补二、围棋终局底栏多一枚形势 ---- */
const pg = new Play(app, 'go', { side: 'black', levelN: 1 });
pg.over = { result: 'win', why: '数子胜' };
pg.overClosed = true;
pg.draw(g, 375, 812, 44, 34);
const goIds = (pg.L.btns || []).map(function (b) { return b.id; });
ok(goIds.join(',') === 'endReplay,endAnalysis,endRestart,endArchive',
  '围棋终局底栏：复盘 / 形势 / 重开 / 存谱', goIds.join(','));
const bAna = (pg.L.btns || []).filter(function (b) { return b.id === 'endAnalysis'; })[0];
pg.onTap(bAna.x + bAna.w * 0.5, bAna.y + bAna.h * 0.5);
ok(!!pg.analysis && pg.analysis.who !== undefined, '形势按钮就地开出形势卡',
  pg.analysis && pg.analysis.who);

/* ---- 四、回放屏：单局能画且字不打架 ---- */
const rv = new Review(app, ub.user.id, saved[0].id);
const dctx = createCanvas(750, 1624).getContext('2d');
dctx.setTransform(2, 0, 0, 2, 0, 0);
const prb = Probe.attach(dctx, { dpr: 2 });
rv.draw(dctx, 375, 812, 44, 34);
prb.detach();
const outs = Probe.outside(prb.list, 375, 812, 0, 812, 0.5);
ok(outs.length === 0, '回放文字不出界', outs.length ? outs.map(function (b) { return b.text; }).join('/') : prb.list.length + ' 框');
ok(Probe.overlaps(prb.list, 0.5).length === 0, '回放文字不叠字');
const allText = prb.list.map(function (b) { return b.text; }).join('');
ok(allText.indexOf('复') >= 0 && allText.indexOf('盘') >= 0, '页标题含「复盘」');
ok(allText.indexOf('覆') >= 0 || allText.indexOf('观') >= 0, '回放页有复盘落款诗句');
const poem = prb.list.filter(function (b) { return b.text === '覆'; })[0];
const ctrlHit = rv.hits.filter(function (h) { return h.type === 'ctrl'; })[0];
ok(!!poem && !!ctrlHit && ctrlHit.y + ctrlHit.h <= poem.y0 + 1, '控制条落在落款上方',
  poem ? ('控制条底 ' + (ctrlHit.y + ctrlHit.h) + ' / 落款顶 ' + poem.y0) : '未找到落款');
ok(!!rv.engine, '回放建起了引擎');
const st0 = Replay.unpack(savedRec.steps[0]);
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
const vSide = lastOf('执');
ok(!!vSide && !!vB && Math.abs(vSide.y - vB.y) < 1, '执子写在胜负之前',
  vSide ? (vSide.t + ' / ' + vSide.y + ' / ' + vB.y) : '未找到执子');
const vBox = prb.list.filter(function (b) { return b.text === vWord; })[0];
ok(!!vBox && vBox.size <= 14.5, '胜负字号不压过信息带', vBox && vBox.size);
ok(!!vS && !!vT && Math.abs(vS.y - vT.y) < 1, '手数与用时同一行', vS && (vS.y + ' / ' + (vT && vT.y)));
ok(!!vB && !!vS && vS.y - vB.y >= 24, '两行行距 ≥24（不糊在一起）', vB && (vB.y + ' / ' + vS.y));
ok(!!vB && !!vR && vB.c !== vR.c, '胜负与境界颜色不同', vB && (vB.c + ' / ' + vR.c));
ok(!!vB && vB.c === String(T.jade), '胜用主题青绿', vB && vB.c);
ok(!!vS && !!vT && vS.c !== vT.c, '手数与用时颜色不同', vS && (vS.c + ' / ' + vT.c));

/* 旧档（续弈前无过程）：总手数按整局报，另标一句来源；窄屏放不下先撤用时 */
rv.rec.sbase = 30;
rv.rec.n = 100;
spy.length = 0;
rv.draw(spyCtx, 375, 812, 44, 34);
const oldTxt = spy.map(function (b) { return b.t; }).join('');
ok(oldTxt.indexOf('旧') >= 0 && oldTxt.indexOf('自') >= 0, '旧档复盘标「旧档无过程 · 自第 N 手起」');
const oldY = lastOf('旧');
ok(!!oldY && !!vS && Math.abs(oldY.y - vS.y) < 1, '标注与手数同一行，不另起一行',
  oldY ? (oldY.y + ' / ' + vS.y) : '未找到标注');
/* 末手数字要等于总手数（旧档把续点补回去，不能出现 n+1 / n） */
const wantPos = rv.rec.steps.length + 30;
rv.step = rv.rec.steps.length - 1;
spy.length = 0;
rv.draw(spyCtx, 375, 812, 44, 34);
const lastTxt = spy.map(function (b) { return b.t; }).join('');
ok(lastTxt.indexOf(wantPos + ' / ' + wantPos) >= 0, '旧档末手与总手数一致',
  wantPos + ' / ' + wantPos);
rv.step = 0;
const narrowCtx = createCanvas(640, 1624).getContext('2d');
narrowCtx.setTransform(2, 0, 0, 2, 0, 0);
const np = Probe.attach(narrowCtx, { dpr: 2 });
rv.draw(narrowCtx, 320, 812, 44, 34);
np.detach();
const nOut = Probe.outside(np.list, 320, 812, 0, 812, 0.5);
ok(nOut.length === 0, '320 宽也不出界', nOut.map(function (b) { return b.text; }).join('/'));
delete rv.rec.sbase;
rv.rec.n = savedRec.n;

/* 负要朱红：改成负局再画一次，只验这一段的取色 */
rv.rec.res = 'lose';
spy.length = 0;
rv.draw(spyCtx, 375, 812, 44, 34);
const vL = lastOf('负');
ok(!!vL && vL.c === String(T.accent), '负用主题朱红', vL && vL.c);
rv.rec.res = saved[0].res;

const before = rv.step;
rv._step(1);
ok(rv.step === Math.min(before + 1, savedRec.steps.length - 1), '下一手能前进', rv.step);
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

/* 不存在的 id：不炸，给一句「已不在」 */
const gone = new Review(app, ub.user.id, 'nope');
const gctx = createCanvas(750, 1624).getContext('2d');
gctx.setTransform(2, 0, 0, 2, 0, 0);
let missingOk = true;
try { gone.draw(gctx, 375, 812, 44, 34); } catch (e) { missingOk = false; }
ok(missingOk && !gone.engine, '棋谱已删时回放页不炸');
gone.destroy();

/* ---- 五、国际象棋：快照里是 AI 回合，回放不能让它自动走一手 ---- */
const uc = Store.add('T_复盘丙');
Store.setActive(uc.user.id);
const pc = new Play(app, 'chess', { side: 'white', levelN: 1 });
ok(!!pc.engine, '国象对局起得来');
pc.over = { result: 'win', why: '将死' };
pc.startedAt = Date.now() - 3000;
pc.replaySave();
const csaved = Replay.list(uc.user.id);
/* 手动把末帧改成 AI 回合，模拟「存档时轮到 AI」：改完按原 id 重推一局 */
const crec = Replay.find(uc.user.id, csaved[0].id);
const raw = Replay.unpack(crec.steps[crec.steps.length - 1]);
raw.turn = 0;
crec.steps[crec.steps.length - 1] = Replay.pack(raw);
Replay.push(crec, uc.user.id);

const rc = new Review(app, uc.user.id, csaved[0].id);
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
