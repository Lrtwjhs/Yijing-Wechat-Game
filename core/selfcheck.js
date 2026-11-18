/* 弈境 · 真机自检
   离屏能测的（规则、着法、逐字排版框）都在 tests/ 里跑过；剩下三件只有真机说得清：
     1. 大乘档长考时主线程会不会被冻住——用 16ms 心跳与 rAF 双重计时，迟到多少就是冻了多久
     2. 楷体在系统缺字时是否回落成方块——把生僻字画出来，人看一眼就知道
     3. 音效与震动到底有没有真发出去——音频上下文状态、wx.vibrateShort 的成功回调都在这里数
     4. 存储的 1MB/key 与 10MB 总容量是不是真的会拒——写满再清理，顺带核对原 key 不丢

   做法：开关打开时接管整块画布，自己跑 AI 对 AI，把数字写在屏上。
   一次扫码、一张截图就能读数，不必再靠外部去点一个只能靠猜坐标的界面。
   正式包把 api.on 留成 false，启动流程完全不受影响。 */

const T = require('../theme.js');
const Sound = require('./sound.js');
const E = require('../engine/gomoku-core.js');

const N = E.N;

/* 与 tests/check-yield.js 同一套局面：十二颗孤立子，已过开局段、无战术早退，
   大乘档会被逼着跑满预算——正是过去最容易把界面冻住的那种局面。
   沿用同一局面还有个好处：离屏量与真机量可以直接对比。 */
const SPARSE = [[0, 0], [0, 3], [3, 0], [3, 3], [6, 0], [6, 3],
  [9, 0], [9, 3], [12, 0], [12, 3], [0, 12], [12, 9]];

const LV = 5;          /* 大乘：搜索最深、时间预算最长 */
const PLIES = 8;       /* 连走八手，覆盖多次长考 */
const BEAT_MS = 16;    /* 心跳间隔：与一帧同宽，迟到即说明主线程被占住 */
const LATE_MS = 100;   /* 超过这个数就算「卡了一下」 */

const S = {
  plies: PLIES,
  ply: 0, stones: 0,
  board: null,
  moveMs: [],
  phase: '准备',
  err: '', done: false, finishedAt: 0,
  t0: 0,
  beat: { n: 0, max: 0, over: 0, at: '', last: 0 },
  raf: { n: 0, max: 0, last: 0, ok: false },
  snd: { n: 0, state: '' },
  vib: { ok: 0, no: 0 },
  font: { title: false, kai: false },
  store: null,
  dirty: true,
  timer: null
};

function now() { return Date.now(); }

function makeBoard() {
  const b = new Array(N * N).fill(0);
  SPARSE.forEach(function (p, i) { b[p[1] * N + p[0]] = (i % 2 === 0) ? E.BLACK : E.WHITE; });
  return b;
}

/* 落一子就试一次音效与震动：真机上这两样离屏测不到，只能让它真的发出去再数回执 */
function pulse() {
  Sound.play('place');
  S.snd.n++;
  S.snd.state = Sound.state();
  if (typeof wx !== 'undefined' && wx.vibrateShort) {
    try {
      wx.vibrateShort({
        type: 'medium',
        success: function () { S.vib.ok++; S.dirty = true; },
        fail: function () { S.vib.no++; S.dirty = true; }
      });
    } catch (e) {
      S.vib.no++;
    }
  }
}

function startClocks() {
  S.beat.last = now();
  S.timer = setInterval(function () {
    const t = now();
    const gap = t - S.beat.last;
    S.beat.last = t;
    S.beat.n++;
    if (gap > S.beat.max) { S.beat.max = gap; S.beat.at = S.phase; }
    if (gap > LATE_MS) S.beat.over++;
    S.dirty = true;
  }, BEAT_MS);

  /* rAF 是用户真正看到的帧：即便心跳有机会插空，画面也可能掉帧，两条都记 */
  if (typeof requestAnimationFrame === 'function') {
    S.raf.ok = true;
    S.raf.last = 0;
    (function tick(ts) {
      const t = (typeof ts === 'number' && ts) ? ts : now();
      if (S.raf.last) {
        const gap = t - S.raf.last;
        if (gap > S.raf.max) S.raf.max = gap;
      }
      S.raf.last = t;
      S.raf.n++;
      requestAnimationFrame(tick);
    })();
  }
}

function finish() {
  S.done = true;
  S.finishedAt = now();
  S.phase = '完成';
  S.snd.state = Sound.state();
  S.dirty = true;
  /* 跑完就停表，免得静止画面上的心跳把「无变化」也算成占住 */
  if (S.timer) { clearInterval(S.timer); S.timer = null; }
}

function nextPly(env) {
  if (S.ply >= S.plies) { finish(); return; }
  S.ply++;
  /* AI 对 AI：黑白轮着走，避免整局只有一方的思考深度 */
  const ai = (S.ply % 2 === 1) ? E.BLACK : E.WHITE;
  E.setSides(ai === E.BLACK ? E.WHITE : E.BLACK, ai);
  S.phase = 'AI 第 ' + S.ply + ' 手';
  S.dirty = true;

  const t0 = now();
  try {
    E.aiDeep(LV, S.board.slice(), null, function (mv) {
      S.moveMs.push(now() - t0);
      if (!mv) { S.err = '第 ' + S.ply + ' 手无着可走'; finish(); return; }
      S.board[mv.y * N + mv.x] = ai;
      S.stones++;
      pulse();
      setTimeout(function () { nextPly(env); }, 40);
    }, function () { return true; });
  } catch (e) {
    S.err = String((e && e.message) || e);
    finish();
  }
}

/* ---------- 存储压力：真机 wx 的 1MB/key、10MB 总容量只有到这里才说得清 ----------
   只在 __qa_ 前缀上折腾，跑完立刻删干净，并核对原有 key 一个不丢。
   主要看三件事：超 1MB 的单个键会不会被拒、写到满会不会被拒、清理后原数据是否完好。 */
function storageCheck() {
  const R = { items: [], ok: true };
  if (typeof wx === 'undefined' || !wx.getStorageInfoSync) {
    R.items.push(['存储', '无 API', true]);
    R.ok = false;
    return R;
  }
  function info() {
    try { return wx.getStorageInfoSync() || {}; } catch (e) { return {}; }
  }
  const i0 = info();
  const keys0 = (i0.keys || []).slice();
  const used0 = i0.currentSize || 0;
  const limit = i0.limitSize || 0;
  R.items.push(['容量', used0 + ' / ' + limit + ' KB', !limit]);

  /* 1. 单 key 超 1MB：实测开发者工具不拦（文档写 1MB，实际放过），只记录不判负 */
  let bigOk = false;
  try {
    wx.setStorageSync('__qa_1m', 'x'.repeat(1024 * 1024 + 64));
    bigOk = true;
  } catch (e) {}
  R.items.push(['单键 1MB+', bigOk ? '未拦截' : '已拒绝', false]);

  /* 2. 一直写到满，确认会抛而不是无限吞 */
  let wrote = 0, rejected = false;
  for (let i = 0; i < 80; i++) {
    try {
      wx.setStorageSync('__qa_' + i, 'y'.repeat(200 * 1024));
      wrote++;
    } catch (e) { rejected = true; break; }
  }
  R.items.push(['写满', wrote + ' 块后' + (rejected ? '被拒' : '仍能写'), !rejected]);
  if (!rejected) R.ok = false;

  /* 3. 占用不能明显越过上限：currentSize 含 key 名与序列化开销，实测写满时比 limitSize 高约 2%，
     取 5% 容差；真正越界远不止这个比例 */
  const i1 = info();
  const over = (i1.currentSize || 0) > (i1.limitSize || 0) * 1.05;
  R.items.push(['占用', (i1.currentSize || 0) + ' / ' + (i1.limitSize || 0) + ' KB', over]);
  if (over) R.ok = false;

  /* 4. 清理临时键，核对原有 key 与占用都回来 */
  let n = 0;
  (i1.keys || []).forEach(function (k) {
    if (k.indexOf('__qa_') === 0) {
      try { wx.removeStorageSync(k); n++; } catch (e) {}
    }
  });
  const i2 = info();
  const lost = keys0.filter(function (k) { return (i2.keys || []).indexOf(k) < 0; });
  const left = (i2.currentSize || 0);
  const back = lost.length === 0 && left <= used0 + 64;
  R.items.push(['清理后', lost.length ? '丢 ' + lost.length + ' 键' : left + ' KB 已归位', !back]);
  if (!back) R.ok = false;

  return R;
}

/* ---------- 报告画面 ---------- */
function draw(env) {
  const g = env.ctx;
  const W = env.win.W;
  const H = env.win.H;
  const top = (env.win.safeTop || 0);

  g.save();
  g.fillStyle = '#161310';
  g.fillRect(0, 0, W, H);

  const PAD = 18;
  let y = top + 16;

  function line(txt, size, color, weight) {
    g.fillStyle = color || '#EFE9DA';
    g.font = T.sans(size || 13, weight || 400);
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText(txt, PAD, y);
    y += (size || 13) * 1.5;
  }
  function rule() {
    g.fillStyle = 'rgba(239,233,218,.18)';
    g.fillRect(PAD, y + 4, W - PAD * 2, 1);
    y += 14;
  }
  function kv(k, v, warn) {
    g.font = T.sans(12, 400);
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillStyle = 'rgba(239,233,218,.62)';
    g.fillText(k, PAD, y);
    g.fillStyle = warn ? '#E4A24B' : '#EFE9DA';
    g.font = T.sans(15, 500);
    g.textAlign = 'right';
    g.fillText(v, W - PAD, y - 2);
    g.textAlign = 'left';
    y += 22;
  }

  const elapsed = S.done ? (S.finishedAt - S.t0) : (now() - S.t0);

  line('真机自检', 19, '#F5EFE0', 600);
  line(elapsed + ' ms  ' + (S.done ? '已完成' : '运行中'), 11, 'rgba(239,233,218,.55)');
  rule();

  kv('屏幕', W + '×' + H + ' @' + (env.win.DPR || 2) + 'x');
  kv('标题字体', S.font.title ? '已加载' : '回落系统字', !S.font.title);
  kv('楷体', S.font.kai ? '已加载' : '回落系统字', !S.font.kai);
  rule();

  /* 存储：真机 wx 的硬约束，离屏 mock 测不出上限，只能在这里量 */
  if (S.store) {
    for (let i = 0; i < S.store.items.length; i++) {
      const it = S.store.items[i];
      kv(it[0], it[1], it[2]);
    }
    line(S.store.ok ? '存储：全部符合预期' : '存储：有不符合预期的项', 12,
      S.store.ok ? '#8FB37A' : '#E4705B');
    rule();
  }

  kv('音效', (S.snd.state || '—') + ' · ' + S.snd.n + ' 次', S.snd.state !== 'running');
  kv('震动', '成功 ' + S.vib.ok + ' / 失败 ' + S.vib.no, S.vib.no > 0);
  rule();

  kv('AI 大乘', '第 ' + S.ply + '/' + S.plies + ' 手', false);
  kv('本手', (S.moveMs.length ? S.moveMs[S.moveMs.length - 1] : 0) + ' ms');
  rule();

  kv('心跳最大间隔', S.beat.max + ' ms', S.beat.max > LATE_MS);
  kv('超 ' + LATE_MS + 'ms', S.beat.over + ' 次', S.beat.over > 0);
  kv('rAF 最大间隔', (S.raf.ok ? S.raf.max + ' ms' : '无 rAF'), S.raf.max > LATE_MS);
  kv('rAF 帧数', String(S.raf.n));
  if (S.beat.at && S.beat.max > LATE_MS) {
    line('最卡出现在：' + S.beat.at, 11, '#E4A24B');
  }
  /* 结论写在明处：判据是「最长一帧不超过 200ms 就算界面没被冻住」，
     真机用户感知的卡顿阈值在 100~200ms 之间，取宽松一侧，免得误报 */
  if (S.moveMs.length) {
    const worst = Math.max.apply(null, S.moveMs);
    const okGap = S.beat.max <= 200;
    line('结论：长考时最长卡 ' + S.beat.max + 'ms' + (okGap ? '，界面未冻住' : '，超过 200ms'),
      12, okGap ? '#8FB37A' : '#E4705B');
    line('单手上限 ' + LV + ' 档预算 6000ms，最慢一手 ' + worst + 'ms', 11, 'rgba(239,233,218,.5)');
  }
  rule();

  /* 逐手耗时：一行放不下就折，数字比文字重要 */
  g.font = T.sans(12, 400);
  g.fillStyle = 'rgba(239,233,218,.62)';
  g.fillText('逐手 ms', PAD, y);
  y += 18;
  g.fillStyle = '#EFE9DA';
  let row = '';
  for (let i = 0; i < S.moveMs.length; i++) {
    const next = row ? row + ' ' + S.moveMs[i] : String(S.moveMs[i]);
    if (g.measureText(next).width > W - PAD * 2) { g.fillText(row, PAD, y); y += 17; row = String(S.moveMs[i]); }
    else row = next;
  }
  if (row) { g.fillText(row, PAD, y); y += 17; }
  y += 4;
  rule();

  /* 生僻字：字形缺了就一定是方块。右侧放常用字作对照。
     行高留 46：龘这类字在回落字体里笔画会顶到行框外，行距不够会压到下一行 */
  line('生僻字（楷体）', 11, 'rgba(239,233,218,.62)');
  g.fillStyle = '#F5EFE0';
  g.font = T.kai(30, 400);
  g.textBaseline = 'top';
  g.fillText('龘 䶮 𠮷 䨻 临江仙', PAD, y);
  y += 48;
  g.font = T.sans(10, 400);
  g.fillStyle = 'rgba(239,233,218,.4)';
  g.fillText('龘䶮𠮷䨻 缺字会显示成空框；临江仙为常用字对照', PAD, y);
  y += 22;
  rule();

  if (S.err) line('出错：' + S.err, 12, '#E4705B');
  else if (S.done) line('完成 · 数字见上', 12, '#8FB37A');
  else line('运行中 · ' + S.phase + ' …', 12, 'rgba(239,233,218,.7)');

  g.restore();
}

function run(env) {
  if (S.t0) return;          /* 只跑一次 */
  /* 存储压力先跑：同步写满可能要一两秒，放在计时起点之前，别污染 AI 的耗时 */
  S.store = storageCheck();
  S.t0 = now();
  S.plies = env.plies || PLIES;
  S.board = makeBoard();
  S.stones = SPARSE.length;
  S.font.title = T.hasTitleFont();
  S.font.kai = T.hasKaiFont();
  S.snd.state = Sound.state();

  startClocks();

  /* 画面自己重画：每 120ms 一趟，够看清进度，也不抢思考的时间 */
  const repaint = setInterval(function () {
    if (S.dirty) { draw(env); S.dirty = false; }
  }, 120);

  nextPly(env);

  return {
    draw: function () { draw(env); },
    stop: function () { clearInterval(repaint); if (S.timer) { clearInterval(S.timer); S.timer = null; } },
    state: S
  };
}

module.exports = {
  /* 正式包关着；要做真机验收时改 true 重新编译，测完改回 */
  on: false,
  LV: LV,
  PLIES: PLIES,
  SPARSE: SPARSE,
  makeBoard: makeBoard,
  storageCheck: storageCheck,
  run: run,
  _S: S
};
