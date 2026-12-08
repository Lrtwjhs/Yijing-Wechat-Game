/* 弈境 · 黑白棋（小游戏 Canvas 版）
   规则、评估、搜索、开局库：与 App 版 js/reversi.js 逐字相同（原文件 6~563 行原样搬入）
   渲染与交互：由 SVG + DOM 增量改属性，改为「状态 + 全量 Canvas 重绘」
   控制流（go / onCell / undo / newGame / finish / offer / snapshot / restore）逐段照搬原版 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const Open = require('./open.js');
const Rank = require('./rank.js');
const Respond = require('./respond.js');

const Game = (function () {
  'use strict';


  /* 主题取色：盘面绿底不动，只让末手圈与提示圈随皮肤（SVG 属性里不写 var()） */
  function cv(n, f) { return (n === '--vermilion' ? T.accent : n === '--gold' ? T.gold : null) || f; }

  var BLACK = 1, WHITE = 2;
  var PW = [
    120, -20, 20, 5, 5, 20, -20, 120,
    -20, -40, -5, -5, -5, -5, -40, -20,
    20, -5, 15, 3, 3, 15, -5, 20,
    5, -5, 3, 3, 3, 3, -5, 5,
    5, -5, 3, 3, 3, 3, -5, 5,
    20, -5, 15, 3, 3, 15, -5, 20,
    -20, -40, -5, -5, -5, -5, -40, -20,
    120, -20, 20, 5, 5, 20, -20, 120
  ];
  var DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  var CORNERS = { 0: 1, 7: 1, 56: 1, 63: 1 };
  var XCMAP = { 1: 0, 8: 0, 9: 0, 6: 7, 14: 7, 15: 7, 48: 56, 49: 56, 57: 56, 54: 63, 55: 63, 62: 63 };
  var TLE = { tle: 1 };
  var nodes = 0;
  var uidc = 0;
  /* 执子：AI_C 为 AI 颜色，ME_C 为玩家颜色（start() 内按 ctx.side 赋值） */
  var AI_C = WHITE, ME_C = BLACK;
  /* 本局开局手气（100 套之一），由 start() 从 YJ_OPEN 取 */
  var OPEN = null;

  /* ---------- 开局库（100 条） ---------- */
  /* 坐标约定：列 a-h 自左向右（x = 0..7），行 1-8 自上而下（y = 0..7），
     'f5' 即 idx = (5-1)*8 + ('f'-'a') = 37。初始四子与 newGame 一致：
     d4 白(27)、e4 黑(28)、d5 黑(35)、e5 白(36)；黑先，故每条线按
     「黑、白、黑…」交替落子。100 条按前两手的形分作十族（虎/兎/牛/山/
     川/森/狐/鹿/鷹/鶴），每族十支，长度 4~8 手；每手都已核过当轮有翻子。 */
  var BOOK = [
    /* 虎 · f5 f4 */
    'f5 f4 f3 f6',
    'f5 f4 f3 g4 h3',
    'f5 f4 d3 c4 f3 f6',
    'f5 f4 d3 f6 g3 c3 g5',
    'f5 f4 e3 f6 g5 f3 c3 c6',
    'f5 f4 f3 d6',
    'f5 f4 c3 c6 f3',
    'f5 f4 c3 f6 f3 c4',
    'f5 f4 d3 d6 f3 d2 c5',
    'f5 f4 e3 d6 c5 d3 c3 d2',
    /* 兎 · f5 f6 */
    'f5 f6 e6 d6',
    'f5 f6 e6 f4 c3',
    'f5 f6 c4 c3 d3 e3',
    'f5 f6 d3 c3 c4 e3 c2',
    'f5 f6 c4 c5 c6 c3 d3 c7',
    'f5 f6 c4 e3',
    'f5 f6 c4 f4 g5',
    'f5 f6 d3 c5 b5 c3',
    'f5 f6 d3 e3 f3 c3 c4',
    'f5 f6 d3 f4 g5 c3 f3 f2',
    /* 牛 · f5 d6 */
    'f5 d6 c6 f4',
    'f5 d6 c3 f3 d7',
    'f5 d6 c6 f6 e6 b6',
    'f5 d6 c3 g5 c6 d3 f3',
    'f5 d6 c5 f4 f3 g4 h3 c6',
    'f5 d6 c3 d3',
    'f5 d6 c3 f4 c5',
    'f5 d6 c4 f3 d7 c6',
    'f5 d6 c5 f6 d3 d2 c6',
    'f5 d6 c4 g5 e6 d3 h5 f6',
    /* 山 · e6 f6 */
    'e6 f6 f5 d6',
    'e6 f6 f5 f4 c3',
    'e6 f6 c4 c3 d3 e3',
    'e6 f6 d3 c3 c4 e3 e2',
    'e6 f6 c4 c5 c6 c3 d3 c7',
    'e6 f6 c4 d6',
    'e6 f6 c4 e3 e2',
    'e6 f6 d3 c5 c6 e3',
    'e6 f6 d3 d6 e7 c3 c6',
    'e6 f6 d3 e3 f3 c3 c4 g3',
    /* 川 · e6 f4 */
    'e6 f4 f3 d6',
    'e6 f4 c3 c6 g4',
    'e6 f4 f3 f6 f5 f2',
    'e6 f4 c3 e7 f3 c4 c6',
    'e6 f4 e3 d6 c6 e2 e1 f6',
    'e6 f4 c3 c4',
    'e6 f4 c3 d6 e3',
    'e6 f4 d3 c6 g4 f3',
    'e6 f4 e3 f6 d3 c4 f5',
    'e6 f4 d3 e7 f5 c4 e8 f6',
    /* 森 · c4 c3 */
    'c4 c3 d3 c5',
    'c4 c3 d3 e3 f3',
    'c4 c3 e6 f6 d3 e3',
    'c4 c3 f5 f6 d3 e3 c2',
    'c4 c3 e6 c5 b4 f6 c6 c7',
    'c4 c3 e6 d6',
    'c4 c3 e6 f4 g4',
    'c4 c3 f5 c5 b4 f6',
    'c4 c3 f5 d6 c6 f4 f3',
    'c4 c3 f5 f4 f3 f6 d3 f2',
    /* 狐 · c4 e3 */
    'c4 e3 f3 c5',
    'c4 e3 f3 c3 d3',
    'c4 e3 f6 c6 e2 f3',
    'c4 e3 f6 b4 c3 e6 a4',
    'c4 e3 f4 c5 c6 g4 h4 c3',
    'c4 e3 f4 c3',
    'c4 e3 f5 c6 e2',
    'c4 e3 f6 c5 f4 f5',
    'c4 e3 f6 e6 f3 c5 c3',
    'c4 e3 f5 b4 d3 e6 a4 c3',
    /* 鹿 · c4 c5 */
    'c4 c5 c6 c3',
    'c4 c5 c6 b5 a6',
    'c4 c5 e6 f5 c6 c3',
    'c4 c5 c6 e3 f3 c3 d3',
    'c4 c5 d6 c3 b4 c6 f6 f3',
    'c4 c5 e6 c3',
    'c4 c5 f6 c3 c6',
    'c4 c5 f6 f3 c6 b4',
    'c4 c5 d6 e3 f4 f5 c6',
    'c4 c5 e6 e3 c3 e7 f3 c2',
    /* 鷹 · d3 c3 */
    'd3 c3 c4 c5',
    'd3 c3 c4 e3 f3',
    'd3 c3 e6 f6 c4 e3',
    'd3 c3 f5 f6 c4 e3 c2',
    'd3 c3 e6 d6 c6 f6 c4 b6',
    'd3 c3 e6 e3',
    'd3 c3 e6 f4 f3',
    'd3 c3 f5 d6 d7 f6',
    'd3 c3 f5 e3 d2 f6 f3',
    'd3 c3 f5 f4 f3 f6 c4 f2',
    /* 鶴 · d3 c5 */
    'd3 c5 c6 e3',
    'd3 c5 c6 c3 c4',
    'd3 c5 f6 f3 b5 c6',
    'd3 c5 f6 d2 c3 f5 d1',
    'd3 c5 d6 e3 f3 e2 f1 c3',
    'd3 c5 d6 c3',
    'd3 c5 e6 f3 b5',
    'd3 c5 f6 e3 d6 f5',
    'd3 c5 f6 f5 c6 e3 c3',
    'd3 c5 e6 d2 c4 f5 d1 c3'
  ];
  /* 书线预解析：字符串只在首用时拆成 idx 数组 */
  var BL = null;
  function bookLines() {
    if (BL) return BL;
    BL = [];
    for (var i = 0; i < BOOK.length; i++) {
      var a = BOOK[i].split(' '), one = [];
      for (var k = 0; k < a.length; k++) {
        one.push((a[k].charCodeAt(1) - 49) * 8 + (a[k].charCodeAt(0) - 97));
      }
      BL.push(one);
    }
    return BL;
  }
  /* 本局已落手顺：openingMove 只收「当轮合法着法列表」，拿不到对局手顺，
     故由 applyAndShow 逐手记账（悔棋/续弈在 undo、restore 内同步）。
     SEQ_TAIL 为 true 表示续弈裁档后只剩后半段手顺，本轮不再用书。 */
  var SEQ = [], SEQ_TAIL = false;
  /* 查书：按已落手数做前缀匹配，收集命中线的下一手（可能为空） */
  function bookLookup(n) {
    var lines = bookLines(), out = [], i, k, ln, ok;
    for (i = 0; i < lines.length; i++) {
      ln = lines[i];
      if (ln.length <= n) continue;
      ok = true;
      for (k = 0; k < n; k++) if (ln[k] !== SEQ[k]) { ok = false; break; }
      if (ok) out.push(ln[n]);
    }
    return out;
  }

  /* 开局变着：前几手在近似等价的着法中随机取一，免于千局一路。
     低两档放宽到最优分下 10 分以内，观游/大乘收到 4 分以内（对手难吃到的差别）
     —— 档差仍由搜索深度决定，不为变着让路。 */
  function openingMove(bd, moves, level) {
    /* 先查开局库：命中则以本局手气（OPEN.seed）在命中线里取一支。
       书着须当轮有翻子，校验不过就跳过，仍旧走评分 + 抽签。 */
    if (OPEN && !SEQ_TAIL) {
      var cand = bookLookup(SEQ.length);
      if (cand.length) {
        var sd = OPEN.seed || 1;
        var bm = cand[(sd + SEQ.length) % cand.length];
        if (flipsFor(bd, bm, AI_C)) return bm;
      }
    }
    var list = [], best = -Infinity, i, v;
    for (i = 0; i < moves.length; i++) {
      var m = moves[i], flip = flipsFor(bd, m, AI_C);
      v = (flip ? flip.length : 0) * 2 + PW[m] * 0.12;
      if (CORNERS[m]) v += 40;
      else if (isXC(bd, m)) v -= 25;
      list.push({ m: m, v: v });
      if (v > best) best = v;
    }
    var slack = level >= 4 ? 4 : 10;
    var ok = [];
    for (i = 0; i < list.length; i++) if (list[i].v >= best - slack) ok.push(list[i].m);
    if (OPEN) {
      /* 棋风偏重：进攻＝多翻子，稳健＝少翻（保持盘面薄），实地＝占角，厚势＝避 X 位。
         权重 ±0.4（观游/大乘 ±0.2），只改等价集内的先后，不改评分门槛。 */
      var st = OPEN.style, k = level >= 4 ? 0.2 : 0.4;
      var wOf = function (m) {
        if (st === 1 || st === 2) {
          var lean = (flipsFor(bd, m, AI_C).length - 4) / 4;
          return st === 1 ? 1 + k * lean : 1 - k * lean;
        }
        if (st === 3) return CORNERS[m] ? 1 + k : 1;
        if (st === 4) return isXC(bd, m) ? 1 - k : 1;
        return 1;
      };
      return OPEN.pickWeighted(ok.length ? ok : moves, wOf);
    }
    return ok.length ? ok[0] : moves[0];
  }

  /* ---------- 规则核心 ---------- */
  function flipsFor(bd, idx, color) {
    if (bd[idx]) return null;
    var r0 = idx >> 3, c0 = idx & 7, opp = 3 - color, res = [];
    for (var d = 0; d < 8; d++) {
      var dr = DIRS[d][0], dc = DIRS[d][1];
      var r = r0 + dr, c = c0 + dc, line = [];
      while (r >= 0 && r < 8 && c >= 0 && c < 8 && bd[r * 8 + c] === opp) {
        line.push(r * 8 + c); r += dr; c += dc;
      }
      if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && bd[r * 8 + c] === color) {
        for (var k = 0; k < line.length; k++) res.push(line[k]);
      }
    }
    return res.length ? res : null;
  }
  function legalMoves(bd, color) {
    var r = [];
    for (var i = 0; i < 64; i++) if (flipsFor(bd, i, color)) r.push(i);
    return r;
  }
  function doMove(bd, idx, color, flips) {
    bd[idx] = color;
    for (var k = 0; k < flips.length; k++) bd[flips[k]] = color;
  }
  function undoMove(bd, idx, color, flips) {
    bd[idx] = 0;
    for (var k = 0; k < flips.length; k++) bd[flips[k]] = 3 - color;
  }
  function countEmpty(bd) {
    var n = 0;
    for (var i = 0; i < 64; i++) if (!bd[i]) n++;
    return n;
  }
  function countDiff(bd, turn) {
    var d = 0;
    for (var i = 0; i < 64; i++) {
      if (bd[i] === turn) d++;
      else if (bd[i]) d--;
    }
    return d;
  }
  function isFrontier(bd, idx) {
    var r = idx >> 3, c = idx & 7;
    for (var d = 0; d < 8; d++) {
      var rr = r + DIRS[d][0], cc = c + DIRS[d][1];
      if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && !bd[rr * 8 + cc]) return true;
    }
    return false;
  }
  function cornerCount(bd, color) {
    return (bd[0] === color) + (bd[7] === color) + (bd[56] === color) + (bd[63] === color);
  }
  function isXC(bd, m) {
    var c = XCMAP[m];
    return c !== undefined && bd[c] === 0;
  }

  /* Zobrist：数值键比 64 字符串更快，取 52 位降低碰撞 */
  var Z1 = [], Z2 = [];
  (function () {
    var s = 0x9E3779B9;
    function rnd() { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; }
    for (var i = 0; i < 130; i++) { Z1.push(rnd()); Z2.push(rnd()); }
  })();
  function zhash(bd, turn) {
    var a = 0, b = 0;
    for (var i = 0; i < 64; i++) {
      var v = bd[i];
      if (!v) continue;
      var k = i * 2 + (v - 1);
      a ^= Z1[k]; b ^= Z2[k];
    }
    if (turn === WHITE) { a ^= Z1[128]; b ^= Z2[128]; }
    return a * 1048576 + (b & 0xFFFFF);
  }

  /* ---------- 评估 ---------- */
  /* 边角稳定子：贴角的同色连续段不会被翻转 */
  function edgeStable(bd, color) {
    var seen = new Uint8Array(64), n = 0;
    function run(start, step) {
      for (var k = 0; k < 8; k++) {
        var sq = start + step * k;
        if (bd[sq] !== color) break;
        if (!seen[sq]) { seen[sq] = 1; n++; }
      }
    }
    run(0, 1); run(7, -1); run(56, 1); run(63, -1);
    run(0, 8); run(56, -8); run(7, 8); run(63, -8);
    return n;
  }

  function evaluate(bd, turn, opts, myMob) {
    var opp = 3 - turn, pos = 0, mine = 0, his = 0, myF = 0, hisF = 0;
    for (var i = 0; i < 64; i++) {
      var v = bd[i];
      if (v === turn) { pos += PW[i]; mine++; if (isFrontier(bd, i)) myF++; }
      else if (v === opp) { pos -= PW[i]; his++; if (isFrontier(bd, i)) hisF++; }
    }
    /* 我方着法数在节点处已算过，直接复用，省一次全盘扫描 */
    var myM = (typeof myMob === 'number') ? myMob : legalMoves(bd, turn).length;
    var hiM = legalMoves(bd, opp).length;
    var s = pos + (myM - hiM) * (opts.mob || 0)
      - (myF - hisF) * (opts.frontier || 0)
      + (mine - his) * (opts.discW || 0);
    if (opts.cornerB) s += (cornerCount(bd, turn) - cornerCount(bd, opp)) * opts.cornerB;
    /* 残局：稳定子（边角）与奇偶收益权重加大 */
    var em = 64 - mine - his;
    if (em <= 22) {
      s += (edgeStable(bd, turn) - edgeStable(bd, opp)) * (em <= 14 ? 26 : 16);
      s += (em & 1) ? 6 : -6;
    }
    return s;
  }

  /* ---------- alpha-beta（negamax） ---------- */
  function orderMoves(moves, ttBest, kk, hist) {
    moves.sort(function (a, b) {
      if (a === ttBest) return -1;
      if (b === ttBest) return 1;
      if (kk) {
        var ka = (kk[0] === a) ? 2 : (kk[1] === a ? 1 : 0);
        var kb = (kk[0] === b) ? 2 : (kk[1] === b ? 1 : 0);
        if (ka !== kb) return kb - ka;
      }
      if (hist) {
        var ha = hist[a], hb = hist[b];
        if (ha !== hb) return hb - ha;
      }
      return PW[b] - PW[a];
    });
  }
  function nmax(bd, turn, depth, alpha, beta, opts) {
    /* 每 256 个节点校一次时钟（原为 1024）。1024 粒度下单次 ab 可连跑上百毫秒
       才回头看表，分片形同虚设；收紧后单片阻塞与分片次数回到设计预期。 */
    if (((++nodes & 255) === 0) && (Date.now() > opts.dl || nodes > opts.nodeLimit)) throw TLE;
    var alpha0 = alpha, key = null, ent = null;
    if (opts.tt) {
      key = zhash(bd, turn);
      ent = opts.tt.get(key);
      if (ent && ent.d >= depth) {
        if (ent.f === 0) return ent.v;
        if (ent.f === 1) { if (ent.v > alpha) alpha = ent.v; }
        else if (ent.v < beta) beta = ent.v;
        if (alpha >= beta) return ent.v;
      }
    }
    var moves = legalMoves(bd, turn);
    if (!moves.length) {
      if (!legalMoves(bd, 3 - turn).length) {
        var dd = countDiff(bd, turn);
        return dd > 0 ? 1000000 + dd : dd < 0 ? -1000000 + dd : 0;
      }
      return -nmax(bd, 3 - turn, depth, -beta, -alpha, opts);
    }
    if (depth <= 0) return evaluate(bd, turn, opts, moves.length);
    /* 大乘专属：杀手着法 + 历史启发。黑白棋同一份时限里，定序好能多算 2~3 层 ——
       低档走纯静态定序，高档才有这层「看同一份时间、算更深」的能力。 */
    var kk = null, hist = null;
    if (opts.deep) {
      if (!opts._k) { opts._k = {}; opts._h = new Int32Array(64); }
      kk = opts._k[depth] || null; hist = opts._h;
    }
    orderMoves(moves, ent && ent.b, kk, hist);
    var best = -Infinity, bestM = moves[0];
    for (var k = 0; k < moves.length; k++) {
      var m = moves[k];
      var fl = flipsFor(bd, m, turn);
      doMove(bd, m, turn, fl);
      var v = -nmax(bd, 3 - turn, depth - 1, -beta, -alpha, opts);
      undoMove(bd, m, turn, fl);
      if (v > best) { best = v; bestM = m; }
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        if (opts.deep) {
          if (!kk) kk = opts._k[depth] = [-1, -1];
          if (kk[0] !== m) { kk[1] = kk[0]; kk[0] = m; }
          opts._h[m] += depth * depth;
        }
        break;
      }
    }
    if (opts.tt) {
      opts.tt.set(key, {
        d: depth, v: best,
        f: best <= alpha0 ? 2 : best >= beta ? 1 : 0,
        b: bestM
      });
    }
    return best;
  }
  function rootSearch(bd, depth, opts) {
    var moves = legalMoves(bd, AI_C);
    orderMoves(moves, null);
    var best = -Infinity, bestM = moves[0], alpha = -Infinity;
    for (var k = 0; k < moves.length; k++) {
      var m = moves[k];
      var fl = flipsFor(bd, m, AI_C);
      doMove(bd, m, AI_C, fl);
      var v = -nmax(bd, ME_C, depth - 1, -Infinity, -alpha, opts);
      undoMove(bd, m, AI_C, fl);
      if (v > best) { best = v; bestM = m; }
      if (v > alpha) alpha = v;
    }
    return bestM;
  }

  /* 1 级 · 入微（入门陪练）：完全不看棋理，合法着法里随手取一支。
     实测：旧版「65% 抢角 + 避开 X/C」与 2 级求索打平（12 局 5:5），
     等于两档没有梯度差；陪练档本就该是「会下、但不讲棋理」，
     故回到纯随机，把「抢角 / 避 X/C」的棋理整体让给 2 级。 */
  function aiBeginner(bd, moves) {
    return moves[(Math.random() * moves.length) | 0];
  }
  /* 2 级 · 求索（技术提升）：贪心翻子，带角位加权与 X/C 罚分 —— 会抢角，但仍不懂行动力 */
  function aiGreedy(bd, moves) {
    var best = moves[0], bs = -Infinity;
    for (var k = 0; k < moves.length; k++) {
      var m = moves[k];
      var v = flipsFor(bd, m, AI_C).length;
      if (CORNERS[m]) v *= 5;
      else if (isXC(bd, m)) v -= 10;
      v += Math.random() * 0.6;
      if (v > bs) { bs = v; best = m; }
    }
    return best;
  }
  /* 3~5 级：迭代加深 + 层内分片。登临 0.8s / 观游 1.8s / 大乘 3.0s。
     旧版登临是固定 3 层（无时限），观游起才进迭代加深，中间隔着一个空档；
     现改为三档同框架、预算与深度上限同步递增，档差才落在棋力上。 */
  function computeAi(level, bd, moves, cb, stop, strict) {
    if (!moves || !moves.length) { cb(null); return; }
    if (moves.length === 1) { cb(moves[0]); return; }
    if (level <= 1) { cb(aiBeginner(bd, moves)); return; }
    /* 开局前几手：按本局手气做近似等价变着；「提示」不受手气影响。
       旧口径只在前两手（空位 ≥54）生效，四手之后就一路同形；
       现放宽到双方前五手（空位 ≥50）——开局仍是「翻子多、占角、避 X」的常形。 */
    if (!strict && level >= 2 && countEmpty(bd) >= 50) {
      cb(openingMove(bd, moves, level));
      return;
    }
    if (level === 2) { cb(aiGreedy(bd, moves)); return; }

    var em = countEmpty(bd);
    /* 残局完美搜索阈值随档递增：登临只在空位 ≤10 时搜到底，观游 ≤14、大乘 ≤16。
       大乘实测：3.0s / ≤18 与观游打平（12 局 6:6），6s / ≤20 仍 4:4（8 局）——
       20 空位在 6s 内根本解不完，「搜到底」退化成半截搜索结果，阈值定得再高也没用。
       故大乘的档差改挂在搜索效率上（杀手着法 + 历史启发，同时间多算 2~3 层），
       残局阈值只抬到能真正解完的 ≤16。 */
    var maxD, total;
    if (level === 3) { maxD = em <= 10 ? 32 : 5; total = 800; }
    else if (level === 4) { maxD = em <= 14 ? 64 : 8; total = 1800; }
    else { maxD = em <= 16 ? 64 : 12; total = 4000; }
    /* 层内分片：与象棋/国象同思路。旧写法同步算完一整层（单片冻结 550~700ms），
       现改为每片算到 SLICE_MS 就主动让出主线程，一层凑跨多片算完，深度不变。 */
    var SLICE_MS = 60;
    /* 让出一帧再续算。旧写法 setTimeout(step, 0) 每片算完立刻把下一片排进队列，
       宏任务永不落空，触摸事件与渲染帧排不上号——长考期整屏无响应。 */
    function yieldFrame(fn) { setTimeout(fn, 16); }
    var deadlineTotal = Date.now() + total;
    var base = {
      mob: em > 26 ? (level >= 5 ? 12 : 10) : 4,
      discW: em <= 16 ? 6 : 0,
      frontier: 4,
      cornerB: 25,
      deep: level >= 5,
      tt: new Map()
    };
    var best = moves[0];
    var rootBd = bd.slice();      /* 原局面：超时/异常后靠它把工作盘洗净 */
    var work = bd.slice();        /* 跨片复用的工作盘 */
    nodes = 0;
    var d = 2, st = null;
    /* 早停：着法两遍不变且分值稳定即收手。门槛按档抬（大乘 8 层、其余 6 层） */
    var prevB = -1, prevV = -Infinity, stopD = (level >= 5 ? 8 : 6);
    function cleanWork() { for (var q = 0; q < work.length; q++) work[q] = rootBd[q]; }

    /* 开一层：定序全部根着法 */
    function openLayer() {
      cleanWork();
      var ms = legalMoves(work, AI_C);
      if (!ms.length) return false;
      orderMoves(ms, null);
      st = { ms: ms, i: 0, bv: -Infinity, bm: ms[0], a: -Infinity };
      return true;
    }
    /* 跑一片：返回 true 表示本层根着法全部算完 */
    function runSlice(iter) {
      var sliceEnd = Date.now() + SLICE_MS;
      var ms = st.ms, len = ms.length;
      while (st.i < len) {
        var m = ms[st.i], fl = flipsFor(work, m, AI_C), v;
        doMove(work, m, AI_C, fl);
        try { v = -nmax(work, ME_C, d - 1, -Infinity, -st.a, iter); }
        catch (e) { cleanWork(); throw e; }   /* TLE 会带"半成品局面"往上抛，须整盘洗净 */
        undoMove(work, m, AI_C, fl);
        if (v > st.bv) { st.bv = v; st.bm = m; }
        if (v > st.a) st.a = v;
        st.i++;
        if (Date.now() > sliceEnd) return false;
      }
      return true;
    }
    function step() {
      if (stop()) return;
      try {
        for (;;) {
          if (!st && !openLayer()) { cb(best); return; }
          var iter = {
            mob: base.mob, discW: base.discW, frontier: 4, cornerB: 25,
            tt: base.tt,
            dl: Math.min(deadlineTotal, Date.now() + SLICE_MS),
            nodeLimit: Infinity   /* 只受总时限约束：分层节点闸若先到，余下时间只是空转 */
          };
          var passDone;
          try {
            passDone = runSlice(iter);
          } catch (e) {
            if (e !== TLE) throw e;                              /* 真异常交给外层兜底 */
            if (Date.now() >= deadlineTotal) { cb(best); return; }
            return void yieldFrame(step);                     /* 仅本片到期：下一片接着算 */
          }
          if (!passDone) {
            if (Date.now() >= deadlineTotal) { cb(best); return; }
            return void yieldFrame(step);
          }
          /* 本层定案：同一着法连坐两遍、分值稳定，即认定已定案，提前收手 */
          if (st.bm === prevB && Math.abs(st.bv - prevV) <= 4 && d >= stopD) { cb(st.bm); return; }
          prevB = st.bm; prevV = st.bv;
          best = st.bm;
          var next = (em <= 14 && d === 8) ? 63 : d + 1;
          if (next > maxD || Date.now() >= deadlineTotal) { cb(best); return; }
          d = next;
          st = null;                                             /* 下一层重建并重新定序 */
          return void yieldFrame(step);
        }
      } catch (e) {
        cb(best);       /* 兜底：任何真异常都不许让界面永久停在"AI 思考中" */
      }
    }
    step();
  }

  /* ================================================================
     以下为小游戏改写部分
     原版把盘面做成 800×800 的 SVG，靠改属性做增量刷新；这里改成
     「状态 + 全量重绘」，renderCell / setLast / showHints 只置状态，
     真正落笔集中到 draw()。控制流（go / onCell / undo / newGame /
     finish / offer / snapshot / restore）逐段照搬原版，DOM 调用换成
     状态赋值与 invalidate。
     ================================================================ */

  var VB = 800;     /* 逻辑画布边长，与原 SVG viewBox 一致，比例可直接照抄 */
  var GAP = 100;    /* 每格边长 */
  var RR = 40;      /* 棋子半径 */
  var POP_MS = 220; /* 落子弹入时长，同原版 rvPop .22s */

  function create(o) {
    o = o || {};
    var ctx = o.ctx || {};                    /* 壳提供的上下文适配器 */
    var invalidate = o.invalidate || function () {};
    var level = Rank.rankOf(ctx.level);
    OPEN = Open.create();                     /* 本局开局手气 */

    /* 按执子选择设定双方颜色 */
    ME_C = (ctx.side === 'white') ? WHITE : BLACK;
    AI_C = 3 - ME_C;
    var myName = ME_C === BLACK ? '黑棋' : '白棋';

    var board = new Array(64).fill(0);
    var turn = BLACK;         /* 黑白棋黑先 */
    var history = [];
    var lastMove = -1;
    var gameActive = true;
    var thinking = false;
    var lock = false;
    var timers = [];
    var gen = 0;
    var undoLeft = 3;   /* 一局悔棋不过三次 */
    var undoDead = false;
    var hintLeft = 6;   /* 一局提示不过六次，取六爻之数 */
    var hintDead = false;
    var savedBase = 0;
    var KEEP_SNAP = 16;

    var hints = [];      /* 合法落点 */
    var sug = -1;        /* 拾遗献计的点 */
    var sugUntil = 0;    /* 提示圈保留到此刻 */
    var sugBusy = false;
    var pops = {};       /* 落子动画起点（格号 → 时刻） */
    var hudText = '';    /* 信息条中段的比分 */
    var box = null;      /* 当前棋盘矩形，draw 时由壳写入 */

    function later(fn, ms) {
      var g = gen;
      var id = setTimeout(function () {
        var ix = timers.indexOf(id);
        if (ix >= 0) timers.splice(ix, 1);
        if (g !== gen) return;
        fn();
      }, ms);
      timers.push(id);
    }
    function clearTimers() {
      gen++;
      for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
      timers.length = 0;
    }

    function setThinking(on) {
      thinking = on;
      if (ctx.thinking) ctx.thinking(on);
      invalidate();
    }
    function renderCell(i, pop) {
      if (pop) pops[i] = Date.now();
      invalidate();
    }
    function renderAll() {
      pops = {};
      invalidate();
    }
    function clearHints() {
      hints = [];
      invalidate();
    }
    function showHints(moves) {
      hints = moves ? moves.slice() : [];
      invalidate();
    }
    function setLast(i) {
      lastMove = i;
      invalidate();
    }
    function clearSug() {
      sug = -1;
      sugUntil = 0;
      invalidate();
    }
    function showSug(i) {
      sug = i;
      sugUntil = Date.now() + 5000;
      invalidate();
    }

    /* 提示：为玩家献策，金圈标记，不落子 */
    function hint() {
      if (!gameActive || thinking || lock || turn !== ME_C || sugBusy || hintDead) return;
      if (hintLeft > 1) { hintLeft--; doHint(); return; }
      if (ctx.confirm) {
        ctx.confirm('亢龙有悔', '六爻演尽天下机 · 亢龙有悔悟此回', '继续', function () {
          var last = hintLeft > 0;
          hintLeft = 0;
          hintDead = true;
          if (last) doHint();
          invalidate();
        }, '回返');
      }
    }
    function doHint() {
      if (!gameActive || thinking || lock || turn !== ME_C || sugBusy) return;
      var moves = legalMoves(board, ME_C);
      if (!moves.length) { if (ctx.note) ctx.note('弈境无言 · 请自斟酌'); return; }
      sugBusy = true;
      if (ctx.status) ctx.status('正在筹谋');
      setTimeout(function () {
        sugBusy = false;
        if (!gameActive || turn !== ME_C || lock) return;
        var m = null, tmp;
        try {
          tmp = ME_C; ME_C = AI_C; AI_C = tmp;    /* 临时互换立场 */
          /* 提示走同步定深搜索：computeAi 从登临起是分片异步的，在此调用拿不到结果。
             定深 4 层，约几十毫秒，够「献计」用。 */
          m = rootSearch(board.slice(), 4, { mob: 10, dl: Infinity, nodeLimit: Infinity });
        } catch (e) { m = null; }
        finally {
          tmp = ME_C; ME_C = AI_C; AI_C = tmp;    /* 无论成败都复原 */
        }
        if (m === null || m === undefined) {
          if (ctx.note) ctx.note('弈境无言 · 请自斟酌');
          if (ctx.status) ctx.status('轮到你落子 · ' + myName);
          return;
        }
        showSug(m);
        if (ctx.status) ctx.status('弈境献计 · 请自斟酌');
        setTimeout(function () {
          clearSug();
          if (gameActive && turn === ME_C && !thinking && ctx.status) {
            ctx.status('轮到你落子 · ' + myName);
          }
        }, 5000);
      }, 30);
    }

    function countBoard() {
      var b = 0, w = 0;
      for (var i = 0; i < 64; i++) {
        if (board[i] === BLACK) b++;
        else if (board[i] === WHITE) w++;
      }
      return { b: b, w: w };
    }
    function updateScore() {
      var c = countBoard();
      hudText = '● 黑 ' + c.b + ' — ' + c.w + ' 白 ○';
      invalidate();
    }
    function applyAndShow(m, color, fl) {
      clearSug();
      doMove(board, m, color, fl);
      SEQ.push(m);          /* 开局库按手顺查书，逐手记账 */
      renderCell(m, true);
      lastMove = m;
      if (ctx.tap) ctx.tap('place');
      if (ctx.vibrate) ctx.vibrate(18);
      invalidate();
    }

    function finish() {
      gameActive = false;
      clearTimers();
      clearHints();
      updateScore();
      setThinking(false);
      var c = countBoard();
      var sub = '黑 ' + c.b + ' · 白 ' + c.w;
      var myCount = ME_C === BLACK ? c.b : c.w;
      var aiCount = ME_C === BLACK ? c.w : c.b;
      var title, result;
      if (myCount > aiCount) { title = '胜利 · 翻覆乾坤'; result = 'win'; }
      else if (aiCount > myCount) { title = '惜败 · 半壁失守'; result = 'lose'; }
      else { title = '和棋 · 势均力敌'; result = 'draw'; }
      if (ctx.status) ctx.status(title);
      if (ctx.gameOver) ctx.gameOver(title, sub, result);
      if (ctx.tap) ctx.tap(result === 'win' ? 'win' : 'lose');
      if (ctx.vibrate) ctx.vibrate(result === 'win' ? [34, 46, 34] : (result === 'draw' ? 40 : 70));
    }

    /* ---------- 礼数：认输 / 求和 / 招降 ---------- */
    function strength() {
      var c = countBoard();
      var me = ME_C === BLACK ? c.b : c.w;
      var ai = ME_C === BLACK ? c.w : c.b;
      return (me - ai) / 64;   /* 正数表示我方占优 */
    }
    function endOffer(title, sub, result, why) {
      gameActive = false;
      clearTimers();
      clearHints();
      clearSug();
      updateScore();
      setThinking(false);
      if (ctx.status) ctx.status(title);
      if (ctx.gameOver) ctx.gameOver(title, sub, result, why);
      if (ctx.tap) ctx.tap(result === 'win' ? 'win' : 'lose');
      if (ctx.vibrate) ctx.vibrate(result === 'win' ? [34, 46, 34] : 60);
    }
    function offer(kind) {
      if (!gameActive) return 'na';
      var n = savedBase + history.length;
      if (!Respond.agree(kind, strength(), n, ctx)) return 'rejected';
      if (kind === 'resign') {
        endOffer('认输 · 此局已弃', '共 ' + n + ' 手 · 自行认负', 'lose', '认输');
        return 'accepted';
      }
      if (kind === 'draw') {
        endOffer('和棋 · 双方罢兵', '共 ' + n + ' 手 · 和议达成', 'draw', '求和');
        return 'accepted';
      }
      endOffer('胜利 · 对手归降', '共 ' + n + ' 手 · 招降得胜', 'win', '招降');
      return 'accepted';
    }
    function endByAiOffer(kind) {
      if (!gameActive) return;
      var n = savedBase + history.length;
      if (kind === 'resign') endOffer('胜利 · 对手认负', '共 ' + n + ' 手 · 对手认输', 'win', '对手认输');
      else if (kind === 'draw') endOffer('和棋 · 对手求和', '共 ' + n + ' 手 · 应允和议', 'draw', '对手求和');
      else endOffer('认输 · 对手招降', '共 ' + n + ' 手 · 应下招降', 'lose', '对手招降');
    }

    function go() {
      lock = false;
      updateScore();
      var myMoves = legalMoves(board, ME_C);
      var aiMoves = legalMoves(board, AI_C);
      if (!myMoves.length && !aiMoves.length) { finish(); return; }
      if (turn === ME_C) {
        setThinking(false);
        if (myMoves.length) {
          if (ctx.status) ctx.status('轮到你落子 · ' + myName);
          showHints(myMoves);
        } else {
          if (ctx.status) ctx.status('你无子可下 · 轮到 AI 落子');
          clearHints();
          turn = AI_C;
          lock = true;
          later(go, 600);
        }
      } else {
        clearHints();
        if (!aiMoves.length) {
          if (ctx.status) ctx.status('AI 无子可下 · 轮到你落子');
          turn = ME_C;
          lock = true;
          later(go, 600);
          return;
        }
        if (ctx.status) ctx.status('AI 思考中');
        setThinking(true);
        /* 落子节奏：按境界补足最小思考时长
           —— 只补「想得太快」，长考不再叠加等待 */
        var t0 = Date.now(), minWait = Rank.tempo(level);
        later(function () {
          var myGen = gen;
          function land(m) {
            if (!gameActive || myGen !== gen) return;
            if (m === null || m === undefined || !flipsFor(board, m, AI_C)) {
              setThinking(false);
              go();
              return;
            }
            history.push({ bd: board.slice(), turn: turn, last: lastMove });
            applyAndShow(m, AI_C, flipsFor(board, m, AI_C));
            turn = ME_C;
            setThinking(false);
            go();
          }
          computeAi(level, board, aiMoves, function (m) {
            var left = minWait - (Date.now() - t0);
            if (left > 20) { later(function () { land(m); }, left); return; }
            land(m);
          }, function () { return !gameActive || myGen !== gen; });
        }, 16);
      }
    }

    function onCell(i) {
      if (!gameActive || turn !== ME_C || thinking || lock) return;
      var fl = flipsFor(board, i, ME_C);
      if (!fl) {
        if (ctx.note) ctx.note('此处不可落子', 1300);
        if (ctx.vibrate) ctx.vibrate(10);
        return;
      }
      history.push({ bd: board.slice(), turn: turn, last: lastMove });
      applyAndShow(i, ME_C, fl);
      clearHints();
      turn = AI_C;
      go();
    }

    /* 是否存有可悔的我方着法快照（执白未落子时只有 AI 快照） */
    function hasMySnap() {
      for (var i = history.length - 1; i >= 0; i--) {
        if (history[i].turn === ME_C) return true;
      }
      return false;
    }

    function undo() {
      if (!gameActive || thinking || !history.length) return;
      if (undoLeft <= 0) {
        if (ctx.confirm) {
          ctx.confirm('落子无悔', '悔棋三度已尽 · 自此落子无悔', '确认', function () {
            undoDead = true;
            invalidate();
          }, null);
        }
        return;
      }
      if (!hasMySnap()) {
        if (ctx.note) ctx.note('尚无可悔之着', 1300);
        if (ctx.vibrate) ctx.vibrate(10);
        return;
      }
      if (ctx.confirm) {
        ctx.confirm('落子慎悔', '一着失手犹可悔 · 三番过后莫回头', '悔棋',
          function () { undoLeft--; doUndo(); }, '取消');
      } else {
        undoLeft--; doUndo();
      }
    }
    function doUndo() {
      if (!gameActive || thinking || !history.length) return;
      clearTimers();
      lock = false;
      var snap = null;
      while (history.length) {
        snap = history.pop();
        if (snap.turn === ME_C) break;
        snap = null;
      }
      if (!snap) return;
      board = snap.bd.slice();
      SEQ.length = history.length;   /* 手顺与盘面同步回退 */
      turn = ME_C;
      lastMove = snap.last;
      gameActive = true;
      renderAll();
      setLast(lastMove);
      if (ctx.save) ctx.save();
      /* 交回 go() 统一判定先后手与无子可下，免生僵局 */
      go();
    }

    function newGame() {
      clearTimers();
      clearSug();
      OPEN = Open.create();   /* 重开另抽一套开局 */
      board = new Array(64).fill(0);
      board[27] = WHITE; board[28] = BLACK;
      board[35] = BLACK; board[36] = WHITE;
      history = [];
      SEQ = [];
      SEQ_TAIL = false;
      turn = BLACK;           /* 黑白棋黑先 */
      lastMove = -1;
      gameActive = true;
      lock = false;
      undoLeft = 3;
      undoDead = false;
      hintLeft = 6;
      hintDead = false;
      savedBase = 0;
      setThinking(false);
      renderAll();
      setLast(-1);
      updateScore();
      if (typeof ctx.newGame === 'function') ctx.newGame();   /* 策略余次与用时归零 */
      /* 玩家执白时由 AI 先行下黑 */
      if (turn === AI_C) { lock = true; later(go, 600); } else { go(); }
      if (ctx.save) ctx.save();
    }

    /* 存档：盘面 + 先后手 + 末手 + 最近悔棋快照 + 悔棋余量 */
    function snapshot() {
      var from = Math.max(0, history.length - KEEP_SNAP);
      var h = [];
      for (var i = from; i < history.length; i++) {
        h.push({ bd: history[i].bd.slice(), turn: history[i].turn, last: history[i].last });
      }
      return {
        n: savedBase + history.length,
        bd: board.slice(), turn: turn, last: lastMove, u: undoLeft, t: hintLeft,
        h: h, hb: savedBase + from
      };
    }
    function restore(st) {
      if (!st || !st.bd || st.bd.length !== 64) return false;
      clearTimers();
      clearSug();
      clearHints();
      thinking = false;
      if (ctx.thinking) ctx.thinking(false);
      board = st.bd.slice();
      turn = st.turn === AI_C ? AI_C : ME_C;
      lastMove = (typeof st.last === 'number') ? st.last : -1;
      history = [];
      if (st.h) {
        for (var i = 0; i < st.h.length; i++) {
          var e = st.h[i];
          if (!e || !e.bd || e.bd.length !== 64) return false;
          history.push({ bd: e.bd.slice(), turn: e.turn, last: e.last });
        }
      }
      undoLeft = (typeof st.u === 'number' && st.u >= 0) ? (st.u | 0) : 3;
      undoDead = false;         /* 续弈后「落子无悔」提示可再触发 */
      hintLeft = (typeof st.t === 'number' && st.t >= 0) ? (st.t | 0) : 6;
      hintDead = false;
      savedBase = st.hb | 0;
      /* 续弈重建手顺：history 每条是「某手落下前的局面」，其 last 即上一手，
         末手在 lastMove。裁过档（savedBase > 0）则只剩后半段，不用书。 */
      SEQ = [];
      SEQ_TAIL = savedBase > 0;
      if (!SEQ_TAIL && history.length) {
        for (var j = 1; j < history.length; j++) {
          if (history[j].last >= 0) SEQ.push(history[j].last);
          else { SEQ_TAIL = true; break; }
        }
        if (!SEQ_TAIL) {
          if (lastMove >= 0) SEQ.push(lastMove);
          else SEQ_TAIL = true;
        }
      }
      gameActive = true;
      lock = false;
      setThinking(false);
      renderAll();
      setLast(lastMove);
      updateScore();
      go();
      return true;
    }

    /* ---------------- 绘制 ---------------- */

    /* 在 (cx,cy) 处画一枚棋子：黑/白各一套径向渐变，照 App 版色标 */
    function stone(g, cx, cy, r, isBlack) {
      g.save();
      g.shadowColor = 'rgba(0,0,0,.35)';
      g.shadowBlur = r * 0.16;
      g.shadowOffsetY = r * 0.09;
      var gr = g.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.05, cx, cy, r * 1.12);
      if (isBlack) {
        gr.addColorStop(0, '#4b4b4b');
        gr.addColorStop(0.55, '#1b1b1b');
        gr.addColorStop(1, '#0a0a0a');
      } else {
        gr.addColorStop(0, '#fffef8');
        gr.addColorStop(0.55, '#f6f2e8');
        gr.addColorStop(1, '#d5cfbf');
      }
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fillStyle = gr;
      g.fill();
      g.restore();
    }

    function draw(g, r) {
      box = r;
      var S = r.w / VB;
      g.save();
      g.translate(r.x, r.y);
      g.scale(S, S);

      /* 桌面：绿呢底 + 圆角裁切 */
      g.save();
      g.beginPath();
      UI.roundRectPath(g, 0, 0, VB, VB, 14 / S);
      g.clip();
      g.fillStyle = '#2E6B4F';
      g.fillRect(0, 0, VB, VB);

      var th = T.id;
      /* 素白（羊脂玉）／天青（青瓷釉）：桌面之上叠一层极淡的径向内光 */
      if (th === 'subai' || th === 'tianqing') {
        var sh = g.createRadialGradient(VB * 0.5, VB * 0.44, 0, VB * 0.5, VB * 0.5, VB * 0.76);
        sh.addColorStop(0, 'rgba(255,255,255,.14)');
        sh.addColorStop(0.55, 'rgba(255,255,255,.04)');
        sh.addColorStop(1, 'rgba(0,0,0,.04)');
        g.fillStyle = sh;
        g.fillRect(0, 0, VB, VB);
      }

      /* 盘缘顶部 1px 高光：对自 .rv-board 的 inset 0 1px 0 rgba(255,255,255,.08) */
      T.boardEdge(g, 0, 0, VB, VB, 14 / S, { hi: 'rgba(255,255,255,.08)' });

      /* 格线：坐标与线宽吸到物理像素，免得高 DPR 下 2px 线发虚 */
      g.strokeStyle = 'rgba(255,255,255,.14)';
      var GL = UI.crisp(g, 2);
      g.lineWidth = GL.lw;
      for (var i = 1; i < 8; i++) {
        g.beginPath(); g.moveTo(GL.x(i * GAP), 0); g.lineTo(GL.x(i * GAP), VB); g.stroke();
        g.beginPath(); g.moveTo(0, GL.y(i * GAP)); g.lineTo(VB, GL.y(i * GAP)); g.stroke();
      }
      g.restore();

      /* 圆角描边，压住裁切边 */
      var GB = UI.crisp(g, 2);
      g.beginPath();
      UI.roundRectPath(g, GB.x(1), GB.y(1), GB.x(VB - 1) - GB.x(1), GB.y(VB - 1) - GB.y(1), 14 / S);
      g.strokeStyle = 'rgba(0,0,0,.18)';
      g.lineWidth = GB.lw;
      g.stroke();

      var now = Date.now();
      var k, cx, cy;

      /* 棋子：先画静止的，再画刚落下的一枚（带弹入） */
      for (k = 0; k < 64; k++) {
        var v = board[k];
        if (!v) continue;
        var t0 = pops[k];
        if (t0 && now - t0 < POP_MS) continue;   /* 动画中的留到后面画 */
        cx = (k % 8) * GAP + 50;
        cy = ((k / 8) | 0) * GAP + 50;
        stone(g, cx, cy, RR, v === BLACK);
      }
      for (k = 0; k < 64; k++) {
        var t1 = pops[k];
        if (!t1) continue;
        var age = now - t1;
        cx = (k % 8) * GAP + 50;
        cy = ((k / 8) | 0) * GAP + 50;
        /* 只给最新一手做弹入；翻转或连手时旧子的记录一律清掉并按原尺寸画 */
        if (k !== lastMove || age < 0 || age >= POP_MS) {
          delete pops[k];
          if (board[k]) stone(g, cx, cy, RR, board[k] === BLACK);
          continue;
        }
        /* 0.35 → 1.08 → 1 的弹性放大 */
        var p = age / POP_MS;
        var sc = p < 0.65 ? (0.35 + (1.08 - 0.35) * (p / 0.65))
                          : (1.08 - 0.08 * ((p - 0.65) / 0.35));
        stone(g, cx, cy, RR * sc, board[k] === BLACK);
      }

      /* 合法落点提示：白点 35% */
      g.fillStyle = 'rgba(255,255,255,.35)';
      for (k = 0; k < hints.length; k++) {
        cx = (hints[k] % 8) * GAP + 50;
        cy = ((hints[k] / 8) | 0) * GAP + 50;
        g.beginPath();
        g.arc(cx, cy, 11, 0, Math.PI * 2);
        g.fill();
      }

      /* 末手：朱红小点 */
      if (lastMove >= 0) {
        cx = (lastMove % 8) * GAP + 50;
        cy = ((lastMove / 8) | 0) * GAP + 50;
        g.beginPath();
        g.arc(cx, cy, 8.6, 0, Math.PI * 2);
        g.fillStyle = T.accent;
        g.fill();
      }

      /* 献计：金色虚线圈，缓转 */
      if (sug >= 0 && Date.now() < sugUntil) {
        cx = (sug % 8) * GAP + 50;
        cy = ((sug / 8) | 0) * GAP + 50;
        g.save();
        g.strokeStyle = T.gold;
        g.lineWidth = 7;
        g.lineCap = 'round';
        g.setLineDash([18, 12]);
        g.lineDashOffset = -((Date.now() / 12) % 30);
        g.beginPath();
        g.arc(cx, cy, 46, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        g.restore();
      }

      g.restore();

      /* 动画期间持续重绘 */
      if (Object.keys(pops).length) invalidate();
    }

    function tap(x, y) {
      if (!box) return false;
      if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) return false;
      var S = box.w / VB;
      var c = Math.floor((x - box.x) / S / GAP);
      var rw = Math.floor((y - box.y) / S / GAP);
      if (c < 0 || c > 7 || rw < 0 || rw > 7) return false;
      onCell(rw * 8 + c);
      return true;
    }

    newGame();

    return {
      id: 'reversi',
      cols: 8, rows: 8,
      draw: draw,
      tap: tap,
      hud: function () { return hudText; },
      canUndo: function () { return gameActive && !thinking && !undoDead && (undoLeft > 0) && hasMySnap(); },
      canHint: function () { return gameActive && !hintDead && !thinking && turn === ME_C; },
      undo: undo,
      hint: hint,
      restart: newGame,
      snapshot: snapshot,
      restore: restore,
      offer: offer,
      endByAiOffer: endByAiOffer,
      strength: strength,
      moves: function () { return savedBase + history.length; },
      destroy: function () {
        clearTimers();
        clearSug();
        if (thinking) setThinking(false);
      }
    };
  }

  return {
    id: 'reversi',
    name: '黑白棋',
    cols: 8,
    rows: 8,
    sides: [
      { id: 'black', name: '执黑', desc: '黑棋先行 · 先声夺人' },
      { id: 'white', name: '执白', desc: '白棋后行 · 后发制人' }
    ],
    create: create
  };
})();

module.exports = Game;
