/* 弈境 · 五子棋（小游戏 Canvas 版）
   规则与搜索：engine/gomoku-core.js（纯计算，原样复用，未改一行）
   本文件只做「对局控制 + Canvas 绘制」，接口与其余四棋一致，供通用对局壳调用 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const E = require('./gomoku-core.js');
const Open = require('./open.js');
const Rank = require('./rank.js');
const Respond = require('./respond.js');

const N = E.N;
const EMPTY = E.EMPTY;
const BLACK = E.BLACK;
const WHITE = E.WHITE;

const KEEP_SNAP = 16;   /* 悔棋快照保留手数 */

function create(o) {
  o = o || {};
  const ctx = o.ctx || {};
  const invalidate = o.invalidate || function () {};

  /* 五档齐全：1~2 档走静态启发（同步、几十毫秒），3~5 档走 core 的分层搜索
     （VCF/VCT + 逐层加深 + 分片让出主线程），与 App 版同口径 */
  const maxLevel = 5;
  let level = Rank.rankOf(ctx.level);
  if (level < 1) level = 1;
  if (level > maxLevel) level = maxLevel;

  const me = (ctx.side === 'white') ? WHITE : BLACK;
  const ai = 3 - me;
  const myName = me === BLACK ? '黑棋' : '白棋';

  let board = new Array(N * N).fill(EMPTY);
  let history = [];        /* 每手：{ bd, last, by }，by 为该手执子方 */
  let seq = [];            /* 手顺（格号），开局库查书用 */
  let lastMove = null;     /* { x, y, color } */
  let moves = 0;
  let ended = false;
  let thinking = false;
  let hintPoint = null;    /* 献计点 */
  let hintUntil = 0;
  let hintBusy = false;
  let undoLeft = 3;
  let undoDead = false;
  let hintLeft = 6;
  let hintDead = false;
  let savedBase = 0;
  let tip = '轮到你落子';
  let box = null;
  let pops = {};
  const POP_MS = 190;

  E.setSides(me, ai);

  function say(t) { tip = t; if (ctx.status) ctx.status(t); invalidate(); }

  function place(x, y, color, pop) {
    board[y * N + x] = color;
    lastMove = { x: x, y: y, color: color };
    seq.push(y * N + x);
    moves += 1;
    if (pop) pops[y * N + x] = Date.now();
  }

  function isWin(x, y, color) {
    const b = board;
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let d = 0; d < 4; d++) {
      const dx = dirs[d][0];
      const dy = dirs[d][1];
      let n = 1;
      for (let s = 1; s < 5; s++) {
        const nx = x + dx * s;
        const ny = y + dy * s;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || b[ny * N + nx] !== color) break;
        n++;
      }
      for (let s = 1; s < 5; s++) {
        const nx = x - dx * s;
        const ny = y - dy * s;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || b[ny * N + nx] !== color) break;
        n++;
      }
      if (n >= 5) return true;
    }
    return false;
  }

  function finish(title, sub, result, why) {
    ended = true;
    thinking = false;
    if (ctx.thinking) ctx.thinking(false);
    clearHint();
    say(title);
    if (ctx.gameOver) ctx.gameOver(title, sub, result, why);
    if (ctx.tap) ctx.tap(result === 'win' ? 'win' : 'lose');
    if (ctx.vibrate) ctx.vibrate(result === 'win' ? [34, 46, 34] : 60);
    invalidate();
  }

  /* 形势：双方最佳落点的威胁差，正数表示我方占优 */
  function bestThreat(color) {
    let best = 0;
    for (let i = 0; i < N * N; i++) {
      if (board[i] !== EMPTY) continue;
      const v = E.evalPoint(board, i % N, (i / N) | 0, color);
      if (v > best) best = v;
    }
    return best;
  }
  function strength() {
    const a = bestThreat(me);
    const b = bestThreat(ai);
    return (a - b) / (a + b + 1);
  }

  function offer(kind) {
    if (ended) return 'na';
    const n = savedBase + history.length;
    if (!Respond.agree(kind, strength(), n, ctx)) return 'rejected';
    if (kind === 'resign') {
      finish('认输 · 此局已弃', '共 ' + n + ' 手 · 自行认负', 'lose', '认输');
      return 'accepted';
    }
    if (kind === 'draw') {
      finish('和棋 · 双方罢兵', '共 ' + n + ' 手 · 和议达成', 'draw', '求和');
      return 'accepted';
    }
    finish('胜利 · 对手归降', '共 ' + n + ' 手 · 招降得胜', 'win', '招降');
    return 'accepted';
  }
  function endByAiOffer(kind) {
    if (ended) return;
    const n = savedBase + history.length;
    if (kind === 'resign') finish('胜利 · 对手认负', '共 ' + n + ' 手 · 对手认输', 'win', '对手认输');
    else if (kind === 'draw') finish('和棋 · 对手求和', '共 ' + n + ' 手 · 应允和议', 'draw', '对手求和');
    else finish('认输 · 对手招降', '共 ' + n + ' 手 · 应下招降', 'lose', '对手招降');
  }

  function clearHint() {
    hintPoint = null;
    hintUntil = 0;
    invalidate();
  }

  function doHint() {
    if (ended || thinking || hintBusy) return;
    const k = board.indexOf(EMPTY);
    if (k < 0) { if (ctx.note) ctx.note('弈境无言 · 请自斟酌'); return; }
    hintBusy = true;
    say('正在筹谋');
    setTimeout(function () {
      hintBusy = false;
      if (ended || thinking) return;
      let m = null;
      try {
        /* 临时换边，让搜索替我（玩家）算一手；strict 为真则不查开局库 */
        E.setSides(ai, me);
        m = E.aiMove(3, board, true, null);
      } catch (err) {
        m = null;
      } finally {
        E.setSides(me, ai);
      }
      if (!m) {
        if (ctx.note) ctx.note('弈境无言 · 请自斟酌');
        say('轮到你落子 · ' + myName);
        return;
      }
      hintPoint = { x: m.x, y: m.y };
      hintUntil = Date.now() + 5000;
      say('弈境献计 · 请自斟酌');
      invalidate();
    }, 30);
  }

  function hint() {
    if (ended || thinking || hintBusy || hintDead) return;
    if (hintLeft > 1) { hintLeft--; doHint(); return; }
    if (ctx.confirm) {
      ctx.confirm('亢龙有悔', '六爻演尽天下机 · 亢龙有悔悟此回', '继续', function () {
        const last = hintLeft > 0;
        hintLeft = 0;
        hintDead = true;
        if (last) doHint();
        invalidate();
      }, '回返');
    }
  }

  /* 手顺转 [[x,y], …]：core 的开局库按坐标查谱，格号数组它认不出 */
  function seqPath() {
    const out = [];
    for (let i = 0; i < seq.length; i++) out.push([seq[i] % N, (seq[i] / N) | 0]);
    return out;
  }

  /* 落子并判局：同步档与分层搜索共用。gen 为发起搜索时的手数，
     期间被悔棋 / 重开 / 终局打断则整手作废 */
  function applyAi(m, gen) {
    if (ended || moves !== gen) {
      thinking = false;
      if (ctx.thinking) ctx.thinking(false);
      return;
    }
    thinking = false;
    if (ctx.thinking) ctx.thinking(false);
    if (ended) return;
    if (!m) { say('AI 无着可落'); return; }
    let x = m.x;
    let y = m.y;
    if (board[y * N + x] !== EMPTY) {
      const k = board.indexOf(EMPTY);
      if (k < 0) { finish('和棋 · 势均力敌', '棋盘已满', 'draw'); return; }
      x = k % N;
      y = (k / N) | 0;
    }
    /* 悔棋快照要在落子前拍：bd 为落子前盘面，last 为上一手 */
    const before = board.slice();
    const prevLast = lastMove ? { x: lastMove.x, y: lastMove.y, color: lastMove.color } : null;
    place(x, y, ai, true);
    history.push({ bd: before, last: prevLast, by: ai });
    if (ctx.tap) ctx.tap('place');
    if (ctx.vibrate) ctx.vibrate(18);
    if (isWin(x, y, ai)) {
      finish('惜败 · 一子之差', '共 ' + (savedBase + history.length + 1) + ' 手 · AI 成五', 'lose');
      return;
    }
    if (moves >= N * N) { finish('和棋 · 势均力敌', '棋盘已满', 'draw'); return; }
    say('轮到你落子 · ' + myName);
    if (ctx.save) ctx.save();
  }

  function aiTurn() {
    if (ended) return;
    thinking = true;
    if (ctx.thinking) ctx.thinking(true);
    say('AI 思考中…');
    const gen = moves;
    const t0 = Date.now();
    /* 最小间隔只兜底「想得太快」：算完时不足 tempo 才补，已经想够久就立刻落子。
       入微/求索思考近乎瞬时，补满 0.5s 免得像机器；登临以上动辄数秒，不再叠加等待。 */
    const minWait = Rank.tempo(level);
    function deliver(m) {
      const left = minWait - (Date.now() - t0);
      if (left > 20) setTimeout(function () { applyAi(m, gen); }, left);
      else applyAi(m, gen);
    }
    setTimeout(function () {
      if (ended || moves !== gen) {
        thinking = false;
        if (ctx.thinking) ctx.thinking(false);
        return;
      }
      const path = seqPath();
      /* 入微 / 求索：静态启发式，一次算完，不必分片 */
      if (level <= 2) {
        let m = null;
        try { m = E.aiMove(level, board, false, path); } catch (err) { m = null; }
        deliver(m);
        return;
      }
      /* 登临起：core 里做分层搜索，每 16ms 让出一拍，思考点动画不冻住 */
      E.aiDeep(level, board.slice(), path, function (mv) {
        deliver(mv);
      }, function () { return !ended && moves === gen; });
    }, 16);
  }

  /* 手顺：由 history 各手的 last 复现，供开局库查书 */
  function seqOf() {
    const s = [];
    for (let i = 1; i < history.length; i++) {
      const p = history[i].last;
      if (p) s.push(p.y * N + p.x);
    }
    if (lastMove) s.push(lastMove.y * N + lastMove.x);
    return s;
  }

  function onTapCell(x, y) {
    if (ended || thinking) return;
    if (board[y * N + x] !== EMPTY) return;
    history.push({
      bd: board.slice(),
      last: lastMove ? { x: lastMove.x, y: lastMove.y, color: lastMove.color } : null,
      by: me
    });
    clearHint();
    place(x, y, me, true);
    if (ctx.tap) ctx.tap('place');
    if (ctx.vibrate) ctx.vibrate(18);
    if (isWin(x, y, me)) {
      finish('胜利 · 五子连珠', '共 ' + (savedBase + history.length) + ' 手 · 你成五', 'win');
      return;
    }
    if (moves >= N * N) { finish('和棋 · 势均力敌', '棋盘已满', 'draw'); return; }
    if (ctx.save) ctx.save();
    aiTurn();
  }

  function doUndo() {
    if (ended || thinking || !history.length) return;
    /* 回退到上一手我方落子之前的局面：连续出栈直到「该手由我方所下」 */
    let snap = null;
    while (history.length) {
      snap = history.pop();
      if (snap.by === me) break;
      snap = null;
    }
    if (!snap) {
      /* 我执黑且只落了一手：回到空盘 */
      snap = { bd: new Array(N * N).fill(EMPTY), last: null };
    }
    board = snap.bd.slice();
    lastMove = snap.last ? { x: snap.last.x, y: snap.last.y, color: snap.last.color } : null;
    moves = 0;
    for (let i = 0; i < board.length; i++) if (board[i] !== EMPTY) moves++;
    seq.length = moves;
    ended = false;
    thinking = false;
    if (ctx.thinking) ctx.thinking(false);
    pops = {};
    say('轮到你落子 · ' + myName);
    if (ctx.save) ctx.save();
    invalidate();
  }

  function undo() {
    if (ended || thinking) return;
    if (undoLeft <= 0) {
      if (ctx.confirm) {
        ctx.confirm('落子无悔', '悔棋三度已尽 · 自此落子无悔', '确认', function () {
          undoDead = true;
          invalidate();
        }, null);
      }
      return;
    }
    if (!history.length) {
      if (ctx.note) ctx.note('尚无可悔之着', 1300);
      return;
    }
    if (ctx.confirm) {
      ctx.confirm('落子慎悔', '一着失手犹可悔 · 三番过后莫回头', '悔棋',
        function () { undoLeft--; doUndo(); }, '取消');
    } else {
      undoLeft--; doUndo();
    }
  }

  function newGame() {
    board = new Array(N * N).fill(EMPTY);
    history = [];
    seq = [];
    lastMove = null;
    moves = 0;
    ended = false;
    thinking = false;
    pops = {};
    hintPoint = null;
    undoLeft = 3;
    undoDead = false;
    hintLeft = 6;
    hintDead = false;
    savedBase = 0;
    E.setSides(me, ai);
    E.setOpen(Open.create());
    if (ctx.thinking) ctx.thinking(false);
    if (typeof ctx.newGame === 'function') ctx.newGame();
    say('轮到你落子 · ' + myName);
    if (me === WHITE) aiTurn();
    if (ctx.save) ctx.save();
  }

  function snapshot() {
    const from = Math.max(0, history.length - KEEP_SNAP);
    const h = [];
    for (let i = from; i < history.length; i++) {
      h.push({ bd: history[i].bd.slice(), last: history[i].last, by: history[i].by });
    }
    return {
      n: savedBase + history.length,
      bd: board.slice(), me: me, last: lastMove, u: undoLeft, t: hintLeft,
      h: h, hb: savedBase + from, ov: ended, sq: seq.slice()
    };
  }

  function restore(st) {
    if (!st || !st.bd || st.bd.length !== N * N) return false;
    board = st.bd.slice();
    lastMove = st.last ? { x: st.last.x, y: st.last.y, color: st.last.color } : null;
    history = [];
    if (st.h) {
      for (let i = 0; i < st.h.length; i++) {
        const e = st.h[i];
        if (!e || !e.bd || e.bd.length !== N * N) return false;
        history.push({ bd: e.bd.slice(), last: e.last, by: e.by || (i % 2 === 0 ? me : ai) });
      }
    }
    /* 手顺还原：由盘面无法反推先后手，故以存档里的 sq 为准，缺失时按空手顺处理 */
    seq = (st.sq && st.sq.length) ? st.sq.slice() : [];
    moves = 0;
    for (let i = 0; i < board.length; i++) if (board[i] !== EMPTY) moves++;
    undoLeft = (typeof st.u === 'number' && st.u >= 0) ? (st.u | 0) : 3;
    undoDead = false;
    hintLeft = (typeof st.t === 'number' && st.t >= 0) ? (st.t | 0) : 6;
    hintDead = false;
    savedBase = st.hb | 0;
    ended = !!st.ov;
    thinking = false;
    if (ctx.thinking) ctx.thinking(false);
    pops = {};
    if (ended) say('胜负已定');
    else say('轮到你落子 · ' + myName);
    invalidate();
    return true;
  }

  /* ---------------- 绘制 ---------------- */

  function draw(g, r) {
    box = r;
    const S = r.w;
    const pad = Math.round(S * 0.055);
    const cell = (S - pad * 2) / (N - 1);
    const ox = r.x;
    const oy = r.y;
    const rad = cell * 0.44;      /* App 版 R = CELL * 0.44 */

    UI.withShadow(g, 'rgba(60,40,20,.18)', 9, 3, function () {
      UI.fillRoundRect(g, ox, oy, S, S, 14, T.board);
    });

    g.save();
    UI.roundRectPath(g, ox, oy, S, S, 14);
    g.clip();

    /* 素白／天青：底色之上、格线之下叠一层极淡的径向内光 */
    T.sheen(g, ox, oy, S, S, 14, { cy: 0.44 });

    const x0 = ox + pad;
    const y0 = oy + pad;
    const span = (N - 1) * cell;

    /* 格线：坐标与线宽都吸到物理像素，免得高 DPR 下 1px 线发虚 */
    g.strokeStyle = T.boardLine;
    const GL = UI.crisp(g, 1);
    g.lineWidth = GL.lw;
    g.beginPath();
    for (let i = 0; i < N; i++) {
      const p = pad + i * cell;
      g.moveTo(x0, GL.y(oy + p));
      g.lineTo(x0 + span, GL.y(oy + p));
      g.moveTo(GL.x(ox + p), y0);
      g.lineTo(GL.x(ox + p), y0 + span);
    }
    g.stroke();

    /* 外框 */
    g.strokeStyle = T.boardLineStrong;
    const GF = UI.crisp(g, 1.6);
    g.lineWidth = GF.lw;
    g.strokeRect(GF.x(x0), GF.y(y0), GF.x(x0 + span) - GF.x(x0), GF.y(y0 + span) - GF.y(y0));

    /* 星位：App 版固定 r=3（CELL=36，约 0.083 格），取墨色而非线色 */
    g.fillStyle = T.ink;
    const stars = [[3, 3], [11, 3], [3, 11], [11, 11], [7, 7]];
    for (let i = 0; i < stars.length; i++) {
      g.beginPath();
      g.arc(x0 + stars[i][0] * cell, y0 + stars[i][1] * cell, Math.max(1.5, cell * 0.083), 0, Math.PI * 2);
      g.fill();
    }

    /* 棋子 */
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const v = board[y * N + x];
        if (!v) continue;
        const k = y * N + x;
        const t0 = pops[k];
        const isLast = !!lastMove && lastMove.x === x && lastMove.y === y;
        let sc = 1;
        if (t0) {
          const age = Date.now() - t0;
          /* 只给最新一手做弹入：旧子即使还挂着动画记录也一律按原尺寸画，
             避免翻转 / 连手时出现「旧棋子忽然变小」 */
          if (!isLast || age < 0 || age >= POP_MS) {
            delete pops[k];
          } else {
            const p = age / POP_MS;
            sc = p < 0.7 ? (0.4 + 0.7 * (p / 0.7)) : (1.1 - 0.1 * ((p - 0.7) / 0.3));
          }
        }
        const cx = x0 + x * cell;
        const cy = y0 + y * cell;
        const rr = rad * sc;
        /* 落影：App 版是一枚右下偏移的实心圆（dx 1.4 / dy 2.2，对 R 15.84 的比例） */
        g.beginPath();
        g.arc(cx + rr * 0.088, cy + rr * 0.139, rr, 0, Math.PI * 2);
        g.fillStyle = 'rgba(20,12,6,.25)';
        g.fill();
        const gr = g.createRadialGradient(cx - rr * 0.32, cy - rr * 0.36, rr * 0.12, cx, cy, rr * 1.02);
        if (v === BLACK) {
          gr.addColorStop(0, '#6a6a6a');
          gr.addColorStop(1, '#050505');
        } else {
          gr.addColorStop(0, '#ffffff');
          gr.addColorStop(1, '#d8d8d8');
        }
        g.beginPath();
        g.arc(cx, cy, rr, 0, Math.PI * 2);
        g.fillStyle = gr;
        g.fill();
        if (v === WHITE) {
          g.strokeStyle = 'rgba(0,0,0,.15)';
          g.lineWidth = 0.8;
          g.stroke();
        }
      }
    }

    /* 最后一手：朱红实心小点（App 版 r=5.8 / 子半径 15.84），随入场缩放同步 */
    if (lastMove) {
      const cx = x0 + lastMove.x * cell;
      const cy = y0 + lastMove.y * cell;
      let sc2 = 1;
      const t2 = pops[lastMove.y * N + lastMove.x];
      if (t2) {
        const age2 = Date.now() - t2;
        if (age2 < POP_MS) {
          const p2 = age2 / POP_MS;
          sc2 = p2 < 0.7 ? (0.4 + 0.7 * (p2 / 0.7)) : (1.1 - 0.1 * ((p2 - 0.7) / 0.3));
        }
      }
      g.beginPath();
      g.arc(cx, cy, Math.max(1.6, rad * 0.37 * sc2), 0, Math.PI * 2);
      g.fillStyle = T.vermilion;
      g.fill();
    }

    /* 献计：金色虚线圈 */
    if (hintPoint && Date.now() < hintUntil) {
      const cx = x0 + hintPoint.x * cell;
      const cy = y0 + hintPoint.y * cell;
      g.save();
      g.strokeStyle = T.gold;
      g.lineWidth = Math.max(2, cell * 0.09);
      g.lineCap = 'round';
      g.setLineDash([cell * 0.28, cell * 0.18]);
      g.lineDashOffset = -((Date.now() / 14) % 40);
      g.beginPath();
      g.arc(cx, cy, rad * 1.16, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.restore();
    }

    g.restore();

    if (Object.keys(pops).length) invalidate();
  }

  function tap(x, y) {
    if (!box) return false;
    if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) return false;
    const pad = Math.round(box.w * 0.055);
    const cell = (box.w - pad * 2) / (N - 1);
    const fx = (x - box.x - pad) / cell;
    const fy = (y - box.y - pad) / cell;
    if (fx < -0.5 || fy < -0.5 || fx > N - 0.5 || fy > N - 0.5) return false;
    if (ended || thinking) return true;
    const gx = Math.round(fx);
    const gy = Math.round(fy);
    if (gx < 0 || gy < 0 || gx >= N || gy >= N) return true;
    /* 吸附阈值：偏离交叉点超过半格视为误触 */
    if (Math.abs(fx - gx) > 0.5 || Math.abs(fy - gy) > 0.5) return true;
    onTapCell(gx, gy);
    return true;
  }

  newGame();

  return {
    id: 'gomoku',
    cols: N, rows: N,
    maxLevel: maxLevel,
    draw: draw,
    tap: tap,
    hud: function () { return '第 ' + moves + ' 手'; },
    canUndo: function () { return !ended && !thinking && !undoDead && undoLeft > 0 && history.length > 0; },
    canHint: function () { return !ended && !thinking && !hintDead; },
    undo: undo,
    hint: hint,
    restart: newGame,
    snapshot: snapshot,
    restore: restore,
    offer: offer,
    endByAiOffer: endByAiOffer,
    strength: strength,
    moves: function () { return savedBase + moves; },
    level: function () { return level; },
    setLevel: function (n) {
      level = Math.max(1, Math.min(maxLevel, n | 0));
      invalidate();
    },
    destroy: function () {
      ended = true;
      thinking = false;
      if (ctx.thinking) ctx.thinking(false);
    }
  };
}

module.exports = {
  id: 'gomoku',
  name: '五子棋',
  cols: N,
  rows: N,
  sides: [
    { id: 'black', name: '执黑', desc: '黑棋先行 · 先发制人' },
    { id: 'white', name: '执白', desc: '白棋后行 · 后发制人' }
  ],
  create: create
};
