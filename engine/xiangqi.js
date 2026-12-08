/* 弈境 · 中国象棋（小游戏 Canvas 版）
   规则、评估、搜索、开局库：与 App 版 js/xiangqi.js 逐字相同（原文件 5~956 行原样搬入）
   渲染与交互：由 SVG + innerHTML 整块替换，改为「状态 + 全量 Canvas 重绘」
   控制流（onPick / aiPlay / undo / newGame / checkEnd / offer / saveState / loadState）逐段照搬 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const Open = require('./open.js');
const Rank = require('./rank.js');
const Respond = require('./respond.js');

const Game = (function () {
  'use strict';


  /* 主题取色：棋盘层色值随皮肤切换，渲染时取具体值（SVG 属性里不写 var()） */
  function cv(n, f) { return (n === '--vermilion' ? T.accent : n === '--jade' ? T.jade : n === '--xq-1' ? T.xq1 : n === '--xq-2' ? T.xq2 : n === '--xq-line' ? T.xqLine : n === '--gold' ? T.gold : null) || f; }

  /* ================= 常量 ================= */
  var ROWS = 10, COLS = 9, SQ = 90;
  var K = 1, A = 2, B = 3, N = 4, R = 5, C = 6, P = 7;
  var RED = 1, BLACK = -1;
  /* 执子：AI_C 为 AI 颜色，ME_C 为玩家颜色（start() 内按 ctx.side 赋值） */
  var AI_C = BLACK, ME_C = RED;
  var INF = 1e9, MATE = 100000, TLE = { tle: 1 };
  /* 本局开局手气（100 套之一），由 start()/newGame() 从 YJ_OPEN 取 */
  var OPEN = null;
  /* 优势兑现：领先方乐见子力变少（CONV）、大乘再把强子贴住对方帅府的分量
     算进去（KATK）。旧评估只有子力与位置，领先一马也照样原地打转，
     相邻档实测出现「3 和 + 3 超限」「2 和 + 5 超限」——赢不出也收不了口。 */
  var CONV = 0;
  var KATK = 0;
  /* 本局已出现过的局面（摆子 + 应手方）：根着法走回旧局要扣分，
     否则同分着法来回摆，十手之内就三次重复判和 */
  var SEEN = [];
  var REP_PEN = 120;

  /* 棋子名：[红, 黑] */
  var NAME = [[], ['帥', '將'], ['仕', '士'], ['相', '象'], ['傌', '馬'], ['俥', '車'], ['炮', '砲'], ['兵', '卒']];
  var VAL = [0, 0, 120, 120, 270, 620, 300, 60];

  function side(p) { return p > 0 ? RED : BLACK; }
  function inB(r, c) { return r >= 0 && r < ROWS && c >= 0 && c < COLS; }
  function inPalace(r, c, color) {
    if (c < 3 || c > 5) return false;
    return color === RED ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2);
  }
  function crossed(r, color) { return color === RED ? r <= 4 : r >= 5; }

  function initBoard() {
    var bd = new Array(SQ).fill(0), c;
    var top = [-R, -N, -B, -A, -K, -A, -B, -N, -R];
    for (c = 0; c < 9; c++) bd[c] = top[c];
    bd[2 * 9 + 1] = -C; bd[2 * 9 + 7] = -C;
    for (c = 0; c < 9; c += 2) bd[3 * 9 + c] = -P;
    for (c = 0; c < 9; c += 2) bd[6 * 9 + c] = P;
    bd[7 * 9 + 1] = C; bd[7 * 9 + 7] = C;
    var bot = [R, N, B, A, K, A, B, N, R];
    for (c = 0; c < 9; c++) bd[9 * 9 + c] = bot[c];
    return bd;
  }

  /* ================= 攻击判定 ================= */
  var ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  var HORSE_M = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  var HORSE_L = [[-1, 0], [-1, 0], [0, -1], [0, 1], [0, -1], [0, 1], [1, 0], [1, 0]];

  function isAttacked(bd, r, c, by) {
    var d, i, rr, cc, p, dr, dc, first;
    /* 车 / 将（飞将） */
    for (d = 0; d < 4; d++) {
      dr = ORTH[d][0]; dc = ORTH[d][1];
      rr = r + dr; cc = c + dc; first = 0;
      while (inB(rr, cc)) {
        p = bd[rr * COLS + cc];
        if (p) { first = p; break; }
        rr += dr; cc += dc;
      }
      if (first && side(first) === by) {
        var t = Math.abs(first);
        if (t === R) return true;
        if (t === K && dc === 0) return true;   /* 白脸将 */
      }
    }
    /* 炮 */
    for (d = 0; d < 4; d++) {
      dr = ORTH[d][0]; dc = ORTH[d][1];
      rr = r + dr; cc = c + dc;
      while (inB(rr, cc) && !bd[rr * COLS + cc]) { rr += dr; cc += dc; }
      if (!inB(rr, cc)) continue;
      rr += dr; cc += dc;
      while (inB(rr, cc)) {
        p = bd[rr * COLS + cc];
        if (p) {
          if (side(p) === by && Math.abs(p) === C) return true;
          break;
        }
        rr += dr; cc += dc;
      }
    }
    /* 马 */
    for (i = 0; i < 8; i++) {
      rr = r + HORSE_M[i][0]; cc = c + HORSE_M[i][1];
      if (!inB(rr, cc)) continue;
      /* 蹩马腿：马位 + 朝目标方向的长轴半步（旧版误用目标格偏移，等于换了一条腿） */
      var dr2 = r - rr, dc2 = c - cc;
      var lr = rr + (Math.abs(dr2) === 2 ? dr2 / 2 : 0);
      var lc = cc + (Math.abs(dc2) === 2 ? dc2 / 2 : 0);
      if (bd[lr * COLS + lc]) continue;
      p = bd[rr * COLS + cc];
      if (p && side(p) === by && Math.abs(p) === N) return true;
    }
    /* 兵 / 卒 */
    var fwd = by === RED ? 1 : -1;
    rr = r + fwd; cc = c;
    if (inB(rr, cc)) {
      p = bd[rr * COLS + cc];
      if (p && side(p) === by && Math.abs(p) === P) return true;
    }
    if (crossed(r, by)) {
      for (i = -1; i <= 1; i += 2) {
        cc = c + i;
        if (cc < 0 || cc >= COLS) continue;
        p = bd[r * COLS + cc];
        if (p && side(p) === by && Math.abs(p) === P) return true;
      }
    }
    return false;
  }

  function kingSq(bd, color) {
    var want = color === RED ? K : -K;
    for (var i = 0; i < SQ; i++) if (bd[i] === want) return i;
    return -1;
  }
  function inCheck(bd, color) {
    var k = kingSq(bd, color);
    if (k < 0) return false;
    return isAttacked(bd, (k / COLS) | 0, k % COLS, -color);
  }

  /* ================= 走法生成 ================= */
  function push(mv, f, t) { mv.push(f * SQ + t); }
  function genKing(bd, r, c, color, mv) {
    for (var d = 0; d < 4; d++) {
      var nr = r + ORTH[d][0], nc = c + ORTH[d][1];
      if (!inPalace(nr, nc, color)) continue;
      var p = bd[nr * COLS + nc];
      if (p && side(p) === color) continue;
      push(mv, r * COLS + c, nr * COLS + nc);
    }
  }
  function genAdvisor(bd, r, c, color, mv) {
    var D = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (var d = 0; d < 4; d++) {
      var nr = r + D[d][0], nc = c + D[d][1];
      if (!inPalace(nr, nc, color)) continue;
      var p = bd[nr * COLS + nc];
      if (p && side(p) === color) continue;
      push(mv, r * COLS + c, nr * COLS + nc);
    }
  }
  function genBishop(bd, r, c, color, mv) {
    var D = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
    for (var d = 0; d < 4; d++) {
      var nr = r + D[d][0], nc = c + D[d][1];
      if (!inB(nr, nc)) continue;
      if (color === RED ? nr < 5 : nr > 4) continue;      /* 不过河 */
      if (bd[(r + D[d][0] / 2) * COLS + (c + D[d][1] / 2)]) continue;  /* 塞象眼 */
      var p = bd[nr * COLS + nc];
      if (p && side(p) === color) continue;
      push(mv, r * COLS + c, nr * COLS + nc);
    }
  }
  function genHorse(bd, r, c, color, mv) {
    for (var i = 0; i < 8; i++) {
      var nr = r + HORSE_M[i][0], nc = c + HORSE_M[i][1];
      if (!inB(nr, nc)) continue;
      if (bd[(r + HORSE_L[i][0]) * COLS + (c + HORSE_L[i][1])]) continue;
      var p = bd[nr * COLS + nc];
      if (p && side(p) === color) continue;
      push(mv, r * COLS + c, nr * COLS + nc);
    }
  }
  function slide(bd, r, c, color, mv, dirs) {
    for (var d = 0; d < dirs.length; d++) {
      var dr = dirs[d][0], dc = dirs[d][1];
      var nr = r + dr, nc = c + dc;
      while (inB(nr, nc)) {
        var p = bd[nr * COLS + nc];
        if (!p) push(mv, r * COLS + c, nr * COLS + nc);
        else { if (side(p) !== color) push(mv, r * COLS + c, nr * COLS + nc); break; }
        nr += dr; nc += dc;
      }
    }
  }
  function genCannon(bd, r, c, color, mv) {
    for (var d = 0; d < 4; d++) {
      var dr = ORTH[d][0], dc = ORTH[d][1];
      var nr = r + dr, nc = c + dc;
      while (inB(nr, nc) && !bd[nr * COLS + nc]) { push(mv, r * COLS + c, nr * COLS + nc); nr += dr; nc += dc; }
      if (!inB(nr, nc)) continue;
      nr += dr; nc += dc;
      while (inB(nr, nc)) {
        var p = bd[nr * COLS + nc];
        if (p) { if (side(p) !== color) push(mv, r * COLS + c, nr * COLS + nc); break; }
        nr += dr; nc += dc;
      }
    }
  }
  function genPawn(bd, r, c, color, mv) {
    var f = color === RED ? -1 : 1;
    var nr = r + f;
    if (inB(nr, c)) {
      var p = bd[nr * COLS + c];
      if (!p || side(p) !== color) push(mv, r * COLS + c, nr * COLS + c);
    }
    if (crossed(r, color)) {
      for (var i = -1; i <= 1; i += 2) {
        var nc = c + i;
        if (nc < 0 || nc >= COLS) continue;
        var q = bd[r * COLS + nc];
        if (q && side(q) === color) continue;
        push(mv, r * COLS + c, r * COLS + nc);
      }
    }
  }

  function genPseudo(bd, color) {
    var mv = [];
    for (var i = 0; i < SQ; i++) {
      var p = bd[i];
      if (!p || side(p) !== color) continue;
      var r = (i / COLS) | 0, c = i % COLS, t = Math.abs(p);
      if (t === K) genKing(bd, r, c, color, mv);
      else if (t === A) genAdvisor(bd, r, c, color, mv);
      else if (t === B) genBishop(bd, r, c, color, mv);
      else if (t === N) genHorse(bd, r, c, color, mv);
      else if (t === R) slide(bd, r, c, color, mv, ORTH);
      else if (t === C) genCannon(bd, r, c, color, mv);
      else genPawn(bd, r, c, color, mv);
    }
    return mv;
  }
  function genLegal(bd, color, kGiven) {
    var ps = genPseudo(bd, color), res = [];
    /* 帅位只找一次：旧写法每试一步都调 inCheck，而 inCheck 内的 kingSq 要扫 90 格，
       等于每节点多扫三四十遍全盘。这里先定位一次、走子后只判攻击点，
       语义不变（帅自己走则判落点）。调用方已定位过帅位时可直接传入（kGiven）。 */
    var k = (typeof kGiven === 'number') ? kGiven : kingSq(bd, color);
    var by = -color, at, ar, ac;
    for (var i = 0; i < ps.length; i++) {
      var m = ps[i], f = (m / SQ) | 0, t = m % SQ;
      var save = bd[t];
      bd[t] = bd[f]; bd[f] = 0;
      at = (f === k) ? t : k;
      if (at < 0) res.push(m);
      else {
        ar = (at / COLS) | 0; ac = at % COLS;
        if (!isAttacked(bd, ar, ac, by)) res.push(m);
      }
      bd[f] = bd[t]; bd[t] = save;
    }
    return res;
  }
  function genCaptures(bd, color) {
    var ps = genPseudo(bd, color), res = [];
    var k = kingSq(bd, color), by = -color, at, ar, ac;
    for (var i = 0; i < ps.length; i++) {
      var m = ps[i], f = (m / SQ) | 0, t = m % SQ;
      if (!bd[t]) continue;
      var save = bd[t];
      bd[t] = bd[f]; bd[f] = 0;
      at = (f === k) ? t : k;
      if (at < 0) res.push(m);
      else {
        ar = (at / COLS) | 0; ac = at % COLS;
        if (!isAttacked(bd, ar, ac, by)) res.push(m);
      }
      bd[f] = bd[t]; bd[t] = save;
    }
    return res;
  }

  /* ================= 评估 ================= */
  function pstBonus(t, r, c, color) {
    var rr = color === RED ? r : (ROWS - 1 - r);   /* 红方视角行 */
    var center = 1 - Math.abs(c - 4) * 0.12;
    var v = 0;
    if (t === N) v = 12 * center + (rr <= 4 ? 10 : 0);
    else if (t === C) v = 10 * center + (rr <= 4 ? 8 : 0);
    else if (t === R) v = 6 * center + (rr <= 4 ? 6 : 0);
    else if (t === P) {
      if (rr <= 4) v = 30 + (4 - rr) * 6 + 8 * center;
      else v = 8;
    } else if (t === A || t === B) v = 4 * center;
    return Math.round(v);
  }
  /* 评估用的临时数组：模块级复用，避免每个叶子节点都 new 两个数组给 GC 添乱。
     evaluate 不递归调用，同一时刻只有一次求值，复用安全。 */
  var EV_PAWN = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  var EV_ROOKS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  function evaluate(bd) {   /* 红方视角 */
    var s = 0, i, p, t;
    var redA = 0, redB = 0, blkA = 0, blkB = 0;
    var pawnFile = EV_PAWN, rooks = EV_ROOKS, rn = 0;
    for (i = 0; i < 9; i++) pawnFile[i] = 0;
    for (i = 0; i < SQ; i++) {
      p = bd[i];
      if (!p) continue;
      t = Math.abs(p);
      if (t === A) { if (p > 0) redA++; else blkA++; }
      else if (t === B) { if (p > 0) redB++; else blkB++; }
      else if (t === P) pawnFile[i % COLS] += (p > 0 ? 1 : -1);
      else if (t === R) rooks[rn++] = i;
      var v = VAL[t] + pstBonus(t, (i / COLS) | 0, i % COLS, side(p));
      s += side(p) === RED ? v : -v;
    }
    /* 仕相残缺扣分：守住帅府比多一兵重要 */
    if (redA < 2) s -= (2 - redA) * 16;
    if (blkA < 2) s += (2 - blkA) * 16;
    if (redB < 2) s -= (2 - redB) * 10;
    if (blkB < 2) s += (2 - blkB) * 10;
    for (i = 0; i < rn; i++) {
      if (!pawnFile[rooks[i] % COLS]) s += (bd[rooks[i]] > 0 ? 10 : -10);
    }
    /* 优势兑现：把「我领先」翻译成「我要收口」。领先方愿意兑子（局面越简单
       越不容易被翻盘），落后方反之；大乘再把强子贴住对方帅府的分量算进去，
       让子力优势能落到将杀上，而不是一路追着吃子拖到回合上限。 */
    if (CONV) {
      var pc = 0;
      for (i = 0; i < SQ; i++) if (bd[i]) pc++;
      s += (s > 0 ? -1 : 1) * pc * CONV;
    }
    if (KATK) {
      var rk = -1, bk = -1;
      for (i = 0; i < SQ; i++) {
        if (bd[i] === K) rk = i; else if (bd[i] === -K) bk = i;
      }
      if (rk >= 0 && bk >= 0) {
        var ratk = 0, batk = 0;
        for (i = 0; i < SQ; i++) {
          p = bd[i];
          if (!p) continue;
          t = Math.abs(p);
          if (t === K || t === A || t === B) continue;
          /* 到对方帅府中心的曼哈顿距离：黑府 (1,4)、红府 (8,4) */
          var da = Math.abs(((i / COLS) | 0) - (p > 0 ? 1 : 8)) + Math.abs(i % COLS - 4);
          if (da <= 2) {
            var w = t === P ? 8 : (t === N || t === R) ? 14 : 10;
            if (p > 0) ratk += w; else batk += w;
          }
        }
        s += (ratk - batk) * KATK;
      }
    }
    return s;
  }

  /* ================= Zobrist / 置换表 ================= */
  var ZORB = [];
  (function () {
    var s = 0x9E3779B9;
    function rnd() { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; }
    for (var i = 0; i < SQ * 14; i++) ZORB.push(rnd());
  })();
  /* 指纹只算「摆子」部分，先手色另用 ZSEED 混合：这样走子即可按 XOR 增量维护，
     不必每个节点重扫 90 格。 */
  var ZSEED = {};
  ZSEED[RED] = 0x2545F491; ZSEED[BLACK] = 0x9E3779B9;
  function ZI(p) { return p > 0 ? p - 1 : 6 + (-p); }
  function zhash(bd) {
    var h = 0;
    for (var i = 0; i < SQ; i++) {
      var p = bd[i];
      if (p) h ^= ZORB[i * 14 + ZI(p)];
    }
    return h;
  }

  var TT_MAX = 200000;   /* 置换表条目上限，超出整表清空 */
  var SEE_M = 60;        /* 静态兑换裁剪的余量 = 一个兵的价值 */
  var nodes = 0;
  function orderMoves(bd, moves, ttMove, killers, history) {
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], t = m % SQ;
      var sc = bd[t] ? VAL[Math.abs(bd[t])] * 16 - VAL[Math.abs(bd[(m / SQ) | 0])] : 0;
      if (m === ttMove) sc += 1000000;
      if (killers) {
        for (var k = 0; k < killers.length; k++) {
          if (m === killers[k]) { sc += 9000 - k * 150; break; }
        }
      }
      if (history) sc += history[m] | 0;
      moves[i] = [sc, m];
    }
    moves.sort(function (a, b) { return b[0] - a[0]; });
    for (i = 0; i < moves.length; i++) moves[i] = moves[i][1];
  }

  function hasBigPiece(bd, color) {
    for (var i = 0; i < SQ; i++) {
      var p = bd[i];
      if (!p || side(p) !== color) continue;
      var t = Math.abs(p);
      if (t === N || t === R || t === C) return true;
    }
    return false;
  }

  /* 静态搜索：lim 为该次吃子链的绝对层数上限，由入口层数 + 余量给出。
     旧版写死 ply > 8：深搜的叶节点早过了 8 层，到叶就不再看吃子，
     等于「搜得越深越没有战术兜底」，正是登临/观游/大乘打不出胜率的根因。 */
  function quiesce(bd, color, alpha, beta, opts, ply, lim) {
    if ((++nodes & 127) === 0 && (Date.now() > opts.deadline || nodes > opts.nodeLimit)) throw TLE;
    var stand = color === RED ? evaluate(bd) : -evaluate(bd);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (ply > lim) return alpha;
    var moves = genCaptures(bd, color);
    orderMoves(bd, moves, 0, null, null);
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], f = (m / SQ) | 0, t = m % SQ;
      var save = bd[t];
      if (Math.abs(save) === K) return MATE - ply;
      var vv = VAL[Math.abs(save)];
      /* delta 裁剪：吃掉这个子也够不到下限，整串吃子不必再算 */
      if (stand + vv + SEE_M < alpha) continue;
      /* SEE 裁剪：目标格被对方守着、且我方这子比吃到的更值钱，就是亏本吃子。
         只在「可能亏」时才落子试探，故这一步不多花 isAttacked。 */
      if (vv < VAL[Math.abs(bd[f])]) {
        bd[t] = bd[f]; bd[f] = 0;
        var guarded = isAttacked(bd, (t / COLS) | 0, t % COLS, -color);
        bd[f] = bd[t]; bd[t] = save;
        if (guarded && vv - VAL[Math.abs(bd[f])] < -SEE_M) continue;
      }
      bd[t] = bd[f]; bd[f] = 0;
      var v = -quiesce(bd, -color, -beta, -alpha, opts, ply + 1, lim);
      bd[f] = bd[t]; bd[t] = save;
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function search(bd, color, depth, alpha, beta, ply, opts, h) {
    if ((++nodes & 127) === 0 && (Date.now() > opts.deadline || nodes > opts.nodeLimit)) throw TLE;
    /* 帅位各找一次：旧写法每节点调一次 inCheck（扫 90 格），且每个子着法再调一次
       inCheck 判「走完是否将到对方」。我方走子不会动对方帅位，故对方帅位在循环里恒定，
       只需一次定位、走完判该点是否受攻，语义与原写法一致（对方帅被吃则原判为 false）。 */
    var kMe = kingSq(bd, color);
    var checked = kMe >= 0 && isAttacked(bd, (kMe / COLS) | 0, kMe % COLS, -color);
    if (checked && ply < 30) depth++;          /* 将军延伸 */
    var kOpp = kingSq(bd, -color);
    var or = kOpp >= 0 ? (kOpp / COLS) | 0 : 0, oc = kOpp >= 0 ? (kOpp % COLS) : 0;
    var alpha0 = alpha, key = h ^ ZSEED[color], ent = opts.tt.get(key), ttMove = 0;
    if (ent && ent.d >= depth) {
      if (ent.f === 0) return ent.v;
      if (ent.f === 1) { if (ent.v > alpha) alpha = ent.v; }
      else if (ent.v < beta) beta = ent.v;
      if (alpha >= beta) return ent.v;
    }
    if (ent) ttMove = ent.m;
    var moves = genLegal(bd, color, kMe);
    if (!moves.length) return -MATE + ply;          /* 无子可动判负 */
    if (depth <= 0) return quiesce(bd, color, alpha, beta, opts, ply, ply + (opts.qsExtra == null ? 8 : opts.qsExtra));

    /* 空着裁剪：非将军、尚有强子、beta 非杀棋分 */
    if (!checked && depth >= 3 && beta < MATE - 200 && hasBigPiece(bd, color)) {
      var nv = -search(bd, -color, depth - 3, -beta, -beta + 1, ply + 1, opts, h);
      if (nv >= beta) return beta;
    }

    var killers = opts.killers[ply] || (opts.killers[ply] = []);
    orderMoves(bd, moves, ttMove, killers, opts.history);
    var best = -INF, bestM = moves[0];
    var first = true;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], f = (m / SQ) | 0, t = m % SQ;
      var save = bd[t];
      var quiet = !save;
      bd[t] = bd[f]; bd[f] = 0;
      /* 增量指纹：起点子搬走 + 终点子落下 + 被吃子拿掉（此处 bd[t] 已是走过来的子） */
      var h2 = h ^ ZORB[f * 14 + ZI(bd[t])] ^ ZORB[t * 14 + ZI(bd[t])];
      if (save) h2 ^= ZORB[t * 14 + ZI(save)];
      var gives = kOpp >= 0 && t !== kOpp && isAttacked(bd, or, oc, color);
      var nd = depth - 1 + (gives ? 1 : 0);
      var red = 0;
      if (!first && nd >= 3 && quiet && !gives && !checked && i >= 3) {
        red = (i >= 6 && nd >= 5) ? 2 : 1;
      }
      var v;
      if (red) {
        v = -search(bd, -color, nd - red, -alpha - 1, -alpha, ply + 1, opts, h2);
        if (v > alpha) v = -search(bd, -color, nd, -beta, -alpha, ply + 1, opts, h2);
      } else if (!first) {
        v = -search(bd, -color, nd, -alpha - 1, -alpha, ply + 1, opts, h2);
        if (v > alpha && v < beta) v = -search(bd, -color, nd, -beta, -alpha, ply + 1, opts, h2);
      } else {
        v = -search(bd, -color, nd, -beta, -alpha, ply + 1, opts, h2);
      }
      bd[f] = bd[t]; bd[t] = save;
      first = false;
      if (v > best) { best = v; bestM = m; }
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        if (quiet) {
          var dup = false;
          for (var q = 0; q < killers.length; q++) if (killers[q] === m) { dup = true; break; }
          if (!dup) { killers.unshift(m); if (killers.length > 2) killers.pop(); }
          opts.history[m] = (opts.history[m] | 0) + depth * depth;
        }
        break;
      }
    }
    /* 置换表容量治理：一手内反复加深，表会一路长到几十万条。给个上限，
       到顶整表清空再续，宁可丢些旧命中，也不让 WebView 里堆到几十 MB。 */
    if (opts.tt.size > TT_MAX) opts.tt.clear();
    opts.tt.set(key, {
      d: depth, v: best, m: bestM,
      f: best <= alpha0 ? 2 : best >= beta ? 1 : 0
    });
    return best;
  }

  function rootBest(bd, color, depth, opts, prev) {
    var moves = genLegal(bd, color);
    if (!moves.length) return { m: 0, v: 0 };
    orderMoves(bd, moves, 0, null, opts.history);
    var win = (typeof prev === 'number') ? 45 : INF;   /* 渴望窗口 */
    for (var guard = 0; guard < 5; guard++) {
      var alpha = (typeof prev === 'number') ? prev - win : -INF;
      var beta = (typeof prev === 'number') ? prev + win : INF;
      var best = -INF, bestM = moves[0], a = alpha;
      for (var i = 0; i < moves.length; i++) {
        var m = moves[i], f = (m / SQ) | 0, t = m % SQ;
        var save = bd[t];
        bd[t] = bd[f]; bd[f] = 0;
        var hr = zhash(bd), v;
        if (i === 0) v = -search(bd, -color, depth - 1, -beta, -a, 1, opts, hr);
        else {
          v = -search(bd, -color, depth - 1, -a - 1, -a, 1, opts, hr);
          if (v > a && v < beta) v = -search(bd, -color, depth - 1, -beta, -a, 1, opts, hr);
        }
        bd[f] = bd[t]; bd[t] = save;
        if (v > best) { best = v; bestM = m; }
        if (v > a) a = v;
      }
      if (typeof prev === 'number' && (best <= alpha || best >= beta)) {
        win *= 6;
        if (win > 3600) prev = undefined;
        continue;
      }
      return { m: bestM, v: best };
    }
    return { m: bestM, v: best };
  }

  function newOpts(deadline) {
    return { deadline: deadline, nodeLimit: Infinity, tt: new Map(), history: {}, killers: {} };
  }

  /* 开局全窗根着法评估：逐着列出真实分值。
     根上走 PVS 剪枝时非首选着只有上界，不能拿来比较，故须全窗另算。
     depth<=0 时只做静态评估（开局前几手无子可失，静态分已够区分优劣），代价极低。 */
  function rootScan(bd, color, depth, opts) {
    var moves = genLegal(bd, color);
    if (!moves.length) return null;
    orderMoves(bd, moves, 0, null, opts.history);
    var list = [];
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], f = (m / SQ) | 0, t = m % SQ, save = bd[t], v;
      bd[t] = bd[f]; bd[f] = 0;
      if (depth <= 0) {
        v = color === RED ? evaluate(bd) : -evaluate(bd);
      } else {
        try { v = -search(bd, -color, depth - 1, -INF, INF, 1, opts, zhash(bd)); }
        catch (e) {
          bd[f] = bd[t]; bd[t] = save;
          if (e !== TLE) throw e;
          return null;        /* 超时则宁可不随机，交给正式搜索 */
        }
      }
      bd[f] = bd[t]; bd[t] = save;
      list.push({ m: m, v: v });
    }
    return list;
  }

  /* 棋风偏重：进攻＝吃子，稳健＝避开早期交换，实地＝兵卒过河推进，
     厚势＝傌/相出动。权重 ±0.3（观游/大乘 ±0.15），只在等价的前几名里换先后。 */
  function openStyleW(bd, level) {
    var k = level >= 4 ? 0.15 : 0.3;
    var st = OPEN ? OPEN.style : 0;
    return function (it) {
      var m = it.m, ty = Math.abs(bd[(m / SQ) | 0]);
      var cap = bd[m % SQ];
      if (st === 1) return cap ? 1 + k : 1;
      if (st === 2) return cap ? 1 - k : 1;
      if (st === 3) return ty === P ? 1 + k : 1;
      if (st === 4) return (ty === N || ty === B) ? 1 + k : 1;
      return 1;
    };
  }
  /* ================= 开局库 ================= */
  /* 100 条开局主线，每条 6~8 手，先红后黑，100 条互不相同。素材仍取自
     chasoft/community-xiangqi-games-database（DhtmlXQ 谱）的公开棋谱，
     左右镜像补齐同一谱的另一侧（象棋初始局面左右对称，镜像后仍是常形），
     另按公认定式补了起横车、上仕、起马对补士等数条；全部用本模块的
     genLegal 逐手复核过合法性。
     首着分 14 族：中炮（炮二平五/炮八平五）、仙人指路（兵七进一/兵三进一）、
     飞相（相三进五/相七进五）、起马（马八进七/马二进三）、过宫炮
     （炮二平六/炮八平六）、仕角炮（炮二平四/炮八平四）、起横车、上仕局。
     黑方应手在族内分散：屏风马、单提马、反宫马、顺炮、列炮、补士、补象、
     卒底炮、贴身车等，不再全部挤在屏风马。
     坐标约定（ICCS）：列 a~i 自左向右对应 c=0..8；行 0~9 自红方底线（r=9）
     向黑方底线（r=0）数，即 rank = 9 - r。故 h2 为红炮原位、h7 为黑炮原位、
     e2 为红方中炮位。每着四位「起点+终点」，如 h2e2 即炮二平五。 */
  var BOOK = [
    /* 中炮（炮二平五）对屏风马 / 顺炮 / 列炮 / 反宫马 / 补士补象 / 卒底卒 */
    'h2e2 h9g7 h0g2 i9h9 i0h0 g6g5 h0h6 b9c7',
    'h2e2 c9e7 h0g2 b9d8 i0i1 h9i7 i1f1 i9h9',
    'h2e2 f9e8 h0g2 h7d7 i0h0 h9g7 b0c2 g9e7',
    'h2e2 d9e8 h0g2 h7d7 e2e6 c9e7 i0i1 h9g7',
    'h2e2 h9g7 h0g2 b9c7 i0h0 i9h9 g3g4 c6c5',
    'h2e2 h9g7 h0g2 g6g5 i0h0 i9h9 h0h6 b9c7',
    'h2e2 b9c7 h0g2 h9g7 i0h0 i9h9 g3g4 c6c5',
    'h2e2 h9g7 g3g4 c6c5 h0g2 i9h9 i0h0 b9c7',
    'h2e2 b9c7 h0g2 g6g5 c3c4 h7f7 i0i1 h9g7',
    'h2e2 b9c7 c3c4 h7f7 b0c2 h9g7 c2d4 c9e7',
    'h2e2 b9c7 c3c4 g6g5 h0g2 h7f7 i0i1 h9g7',
    'h2e2 h7e7 h0g2 h9g7 i0h0 i9i8 h0h6 i8d8',
    'h2e2 h7e7 h0g2 i9i8 i0h0 h9g7 h0h6 i8d8',
    'h2e2 b7e7 h0g2 h9i7 i0h0 i9h9 b0a2 b9c7',
    'h2e2 b7e7 h0g2 b9c7 i0h0 h7g7 h0h8 a9a8',
    'h2e2 b7e7 h0g2 h9g7 i0h0 i9h9 h0h6 h7i7',
    'h2e2 g6g5 h0g2 h9g7 i0h0 i9h9 h0h6 b9c7',
    'h2e2 c6c5 h0g2 h9g7 i0h0 i9h9 g3g4 b9c7',
    /* 中炮（炮八平五）对屏风马 / 顺炮 / 反宫马 / 补士补象 */
    'b2e2 h9g7 b0c2 b7d7 a0b0 b9c7 g3g4 c6c5',
    'b2e2 b7e7 b0c2 b9c7 a0a1 a9b9 a1f1 f9e8',
    'b2e2 b9c7 b0c2 a9b9 a0b0 h9g7 h0i2 c6c5',
    'b2e2 g9e7 b0c2 h9f8 a0a1 b9a7 a1d1 a9b9',
    'b2e2 b9c7 b0c2 h9g7 a0b0 a9b9 c3c4 g6g5',
    'b2e2 d9e8 b0c2 b7f7 a0b0 b9c7 h0g2 c9e7',
    /* 仙人指路（兵七进一）对屏风马 / 卒底炮 / 补象 / 过宫炮 */
    'c3c4 h9g7 b2e2 g6g5 b0c2 b9c7 a0b0 a9b9',
    'c3c4 g6g5 b2e2 h9g7 b0c2 b9c7 a0b0 a9b9',
    'c3c4 b7c7 h2e2 c9e7 e2e6 d9e8 c0e2 b9d8',
    'c3c4 g6g5 b0c2 h9g7 c2d4 b9a7 d4c6 b7e7',
    'c3c4 h7e7 h0g2 h9g7 i0h0 i9h9 b0c2 h9h5',
    'c3c4 h7d7 h0g2 h9g7 i0h0 b9a7 b0c2 g6g5',
    'c3c4 h7f7 h2e2 b9c7 b0c2 c9e7 h0g2 g6g5',
    'c3c4 h9g7 b0c2 b9c7 a0b0 a9b9 h0g2 i9h9',
    /* 仙人指路（兵三进一）对卒底炮 / 屏风马 / 列炮 */
    'g3g4 c6c5 h0g2 b9c7 g2f4 h9i7 f4g6 h7e7',
    'g3g4 b7e7 b0c2 b9c7 a0b0 a9b9 h0g2 b9b5',
    'g3g4 b7f7 b0c2 b9c7 a0b0 h9i7 h0g2 c6c5',
    'g3g4 b7d7 b2e2 h9g7 h0g2 g9e7 b0c2 c6c5',
    'g3g4 b9c7 h2e2 c6c5 h0g2 h9g7 i0h0 i9h9',
    'g3g4 c6c5 h2e2 b9c7 h0g2 h9g7 i0h0 i9h9',
    'g3g4 h7g7 b2e2 g9e7 e2e6 f9e8 g0e2 h9f8',
    'g3g4 b9c7 h0g2 h9g7 i0h0 i9h9 b0c2 a9b9',
    /* 飞相局（相三进五）对屏风马 / 过宫炮 / 士角炮 / 补象补士 */
    'g0e2 g9e7 g3g4 c6c5 b0a2 b9c7 a0a1 b7a7',
    'g0e2 h7e7 h0g2 g6g5 c3c4 b7c7 b0c2 c6c5',
    'g0e2 h9g7 g3g4 c6c5 h0g2 b9c7 b2b6 c7d5',
    'g0e2 h7d7 h0g2 h9g7 i0h0 g6g5 h2i2 b9c7',
    'g0e2 b7d7 a0a1 b9c7 a1d1 h9g7 b0a2 a9b9',
    'g0e2 g6g5 c3c4 h9g7 b0c2 b9a7 a0a1 g9e7',
    'g0e2 b9c7 g3g4 c6c5 h0g2 c7d5 f0e1 h7e7',
    'g0e2 b9a7 b0c2 c6c5 g3g4 g9e7 h0g2 a9a8',
    /* 飞相局（相七进五）对屏风马 / 过宫炮 / 士角炮 / 补象补士 */
    'c0e2 c9e7 c3c4 g6g5 h0i2 h9g7 i0i1 h7i7',
    'c0e2 b7e7 b0c2 c6c5 g3g4 h7g7 h0g2 g6g5',
    'c0e2 b9c7 c3c4 g6g5 b0c2 h9g7 h2h6 g7f5',
    'c0e2 h7f7 i0i1 h9g7 i1f1 b9c7 h0i2 i9h9',
    'c0e2 c6c5 g3g4 b9c7 h0g2 h9i7 i0i1 c9e7',
    'c0e2 h9g7 c3c4 g6g5 b0c2 g7f5 d0e1 b7e7',
    /* 起马局（马八进七）对屏风马 / 卒底炮 / 补象 / 补士 */
    'b0c2 c6c5 g3g4 b9c7 h0g2 h7d7 g2f4 h9g7',
    'b0c2 c6c5 h2e2 h9g7 h0g2 i9h9 i0i1 b9c7',
    'b0c2 c6c5 h2e2 b9c7 h0g2 h7f7 i0i1 i9i8',
    'b0c2 g9e7 h2e2 b9c7 c3c4 a9a8 h0g2 a8f8',
    'b0c2 c6c5 h2f2 b9c7 h0g2 h9i7 i0h0 i9h9',
    'b0c2 h9g7 g3g4 c6c5 h0g2 b9c7 i0h0 i9h9',
    'b0c2 d9e8 g3g4 h9g7 h0g2 c6c5 i0h0 i9h9',
    /* 起马局（马二进三）对卒底炮 / 补象 / 士角炮 / 补士 */
    'h0g2 g6g5 c3c4 h9g7 b0c2 i9i8 b2a2 c6c5',
    'h0g2 g6g5 b2e2 b9c7 b0c2 h9g7 e3e4 f9e8',
    'h0g2 c9e7 b2e2 h9g7 g3g4 i9i8 b0c2 i8d8',
    'h0g2 g6g5 b2d2 h9g7 b0c2 b9a7 a0b0 a9b9',
    'h0g2 g6g5 b2d2 b9a7 b0c2 a9b9 a0b0 b7c7',
    'h0g2 b7d7 b0c2 h9g7 a0b0 a9a8 i0h0 i9h9',
    'h0g2 d9e8 b0c2 h9g7 a0b0 a9a8 i0h0 i9h9',
    /* 过宫炮（炮二平六）对屏风马 / 贴身车 / 补象 / 顺炮 / 卒底炮 */
    'h2d2 h9g7 h0g2 i9h9 i0h0 h7h3 g3g4 h3g3',
    'h2d2 i9i8 h0g2 c9e7 i0h0 i8d8 b0c2 h9i7',
    'h2d2 i9i8 h0g2 h7e7 i0h0 h9g7 b0c2 b9c7',
    'h2d2 h7e7 h0g2 h9g7 i0h0 b9c7 b0c2 i9i8',
    'h2d2 c9e7 h0g2 i9i8 i0h0 i8d8 b0c2 h9i7',
    'h2d2 g6g5 h0g2 h7f7 i0h0 h9g7 h0h6 b9c7',
    'h2d2 i9i8 h0g2 i8d8 f0e1 h7e7 i0h0 h9g7',
    /* 仕角炮（炮二平四）对列炮 / 卒底炮 / 屏风马 */
    'h2f2 b7e7 b2e2 b9c7 b0c2 a9b9 h0g2 h9i7',
    'h2f2 g6g5 h0i2 h7h3 b0c2 h9g7 i0h0 i9h9',
    'h2f2 h9g7 h0g2 i9h9 i0h0 b9c7 c3c4 g6g5',
    'h2f2 c6c5 h0g2 h9g7 i0h0 i9h9 g3g4 b9c7',
    'h2f2 h7e7 b2e2 b9c7 b0c2 h9g7 a0b0 a9b9',
    'h2f2 h7e7 h0g2 h9g7 b2e2 b9c7 i0h0 i9h9',
    /* 仕角炮（炮八平四）对屏风马 / 贴身车 / 补象 / 顺炮 */
    'b2f2 b7e7 b0c2 b9c7 a0b0 a9a8 b0b6 a8f8',
    'b2f2 b9c7 b0c2 a9b9 a0b0 b7b3 c3c4 b3c3',
    'b2f2 a9a8 b0c2 g9e7 a0b0 a8f8 h0g2 b9a7',
    'b2f2 a9a8 b0c2 b7e7 a0b0 b9c7 h0g2 h9g7',
    'b2f2 g9e7 b0c2 a9a8 a0b0 a8f8 h0g2 b9a7',
    'b2f2 a9a8 b0c2 a8f8 d0e1 b7e7 a0b0 b9c7',
    /* 过宫炮（炮八平六）对列炮 / 卒底炮 / 屏风马 */
    'b2d2 h7e7 h2e2 h9g7 h0g2 i9h9 b0c2 b9a7',
    'b2d2 c6c5 b0a2 b7b3 h0g2 b9c7 a0b0 a9b9',
    'b2d2 b9c7 b0c2 a9b9 a0b0 h9g7 g3g4 c6c5',
    'b2d2 g6g5 b0c2 b9c7 a0b0 a9b9 c3c4 h9g7',
    /* 起横车（车九进一）对屏风马 / 卒底炮 / 顺炮 */
    'a0a1 h9g7 a1f1 b9c7 h0g2 i9h9 i0h0 a9b9',
    'a0a1 b9c7 a1f1 h9g7 h0g2 i9h9 i0h0 a9b9',
    'a0a1 g6g5 a1f1 h9g7 h0g2 b9c7 i0h0 i9h9',
    'a0a1 c6c5 a1f1 b9c7 h0g2 h9g7 i0h0 i9h9',
    'a0a1 h7e7 a1f1 h9g7 h0g2 b9c7 i0h0 i9h9',
    /* 上仕局（仕四进五）对屏风马 / 卒底炮 */
    'd0e1 h9g7 h0g2 b9c7 i0h0 i9h9 b0c2 c6c5',
    'd0e1 b9c7 h0g2 h9g7 i0h0 i9h9 b0c2 a9b9',
    'd0e1 g6g5 h0g2 h9g7 i0h0 i9h9 g3g4 b9c7',
    'd0e1 c6c5 h0g2 h9g7 i0h0 i9h9 b0c2 g6g5'
  ];
  var BOOK_COL = 'abcdefghi';
  /* 引擎格号 → 书坐标：列取 c，行取 9-r */
  function bookSq(s) {
    return BOOK_COL.charAt(s % COLS) + (9 - ((s / COLS) | 0));
  }
  /* 引擎着法 → 书坐标串（起点+终点） */
  function bookMove(m) {
    return bookSq((m / SQ) | 0) + bookSq(m % SQ);
  }
  /* 书坐标 → 引擎格号，越界返回 -1 */
  function bookSqIdx(s) {
    var c = s.charCodeAt(0) - 97, rank = s.charCodeAt(1) - 48, r = 9 - rank;
    if (c < 0 || c >= COLS) return -1;
    if (!(rank >= 0 && rank <= 9)) return -1;
    return r * COLS + c;
  }
  /* 开局书查：把已落着法拼成整手前缀，在库里找同主干且尚有后续的线；
     命中多条时按本局抽到的手气号选一条，取其下一手。
     只认前十手内的完整前缀；存档裁过早期手数（base>0）时前缀不完整，不查书。
     书着须在本方合法着法中复核（genLegal），不在则放弃，回落正式搜索。 */
  function bookNext(bd, hist, base) {
    if (!OPEN || base > 0 || !hist) return 0;
    var n = hist.length, pre = '', i;
    if (n > 10) return 0;
    for (i = 0; i < n; i++) pre += (i ? ' ' : '') + bookMove(hist[i].m);
    var hits = [];
    for (i = 0; i < BOOK.length; i++) {
      var line = BOOK[i];
      if (line.indexOf(pre) !== 0 || line.length <= pre.length) continue;
      if (pre.length && line.charAt(pre.length) !== ' ') continue;
      var tok = line.substr(pre.length + (pre.length ? 1 : 0), 4);
      if (tok.length === 4) hits.push(tok);
    }
    if (!hits.length) return 0;
    var tok = hits[(OPEN.seed - 1) % hits.length];
    var f = bookSqIdx(tok.substr(0, 2)), t = bookSqIdx(tok.substr(2, 2));
    if (f < 0 || t < 0) return 0;
    var want = f * SQ + t, moves = genLegal(bd, AI_C), k;
    for (k = 0; k < moves.length; k++) if (moves[k] === want) return want;
    return 0;
  }
  /* 开局手气：先查开局库，库中无此主干或书着不合法时，再在静态分前列的
     着法中随机取一。开局无子可失，静态分足以分辨优劣，又都属常形，
     随机其间既有变化又不至走出怪着。低两档取前八、观游/大乘取前四
     —— 高档的着法窗口收窄，档差仍由搜索与置换表决定。 */
  function openMove(bd, level, hist, base) {
    if (!OPEN) return 0;
    var bm = bookNext(bd, hist, base);
    if (bm) return bm;
    var list = rootScan(bd.slice(), AI_C, 0, newOpts(0));
    if (!list || list.length < 2) return 0;
    list.sort(function (a, z) { return z.v - a.v; });
    var top = level >= 4 ? 4 : 8;
    if (list.length > top) list.length = top;
    return OPEN.pickWeighted(list, openStyleW(bd, level)).m;
  }
  /* AI 执 AI_C：1 档吃子随机、2 档定深 2 层一次算完；3~5 级逐层加深并把控制权交还界面 */
  function computeAi(level, bd, cb, stop, opening, hist, base) {
    /* 兑现能力分层：观游起按「兑子简化」挑着（权重 1.5），大乘加到 2 并叠王城压迫。
       权重做成 0/0/1.5/2 三级：观游明显低于大乘、又高于无兑现的登临。 */
    CONV = level >= 5 ? 2 : (level >= 4 ? 1.5 : 0);
    KATK = level >= 5 ? 2 : 0;
    var moves = genLegal(bd, AI_C);
    if (!moves.length) { cb(null); return; }
    if (moves.length === 1) { cb(moves[0]); return; }
    /* 开局前几手：按本局手气在近似等价着法中随机取一，免于千局一路 */
    if (opening && level >= 2 && !inCheck(bd, AI_C)) {
      var om = openMove(bd, level, hist, base);
      if (om) { cb(om); return; }
    }
    if (level <= 1) {
      var cap = [], i;
      for (i = 0; i < moves.length; i++) if (bd[moves[i] % SQ]) cap.push(moves[i]);
      if (cap.length && Math.random() < 0.7) { cb(cap[(Math.random() * cap.length) | 0]); return; }
      cb(moves[(Math.random() * moves.length) | 0]);
      return;
    }
    if (level === 2) {
      /* 1 层全搜 + 静态搜索（quiesce 有 ply≤8 上限，不会卡死）。
         求索只算一步交换、不送子；「看两步」是登临起的能力。
         旧版曾升到 2 层，实测与登临打平 —— 因为 quiesce 本身就把吃子链
         看穿了，2 层 + quiesce 等效 4~5 层吃子深度，越级了。 */
      cb(rootBest(bd.slice(), AI_C, 1, newOpts(Infinity)).m);
      return;
    }

    /* 3~5 级：迭代加深 + 「层内分片」。登临 0.8s / 观游 1.8s / 大乘 3.0s。
       旧版 1~3 档全是「无时限定深」，4 档空置，登临→观游是 0 秒到 2 秒的台阶；
       现改为三档同框架，预算与深度同步递增。
       另：旧写法一旦某层超时就退回上一层答案，故不能靠调小 perDepth 治冻结
       （每层都跑不完会让有效深度坍缩），这里改为「总时限到才收手」。 */
    /* startD 统一从 2 起（不可随档抬高：迭代加深第一层若搜不完就超时，
       返回的是未定案的初始着法，观游 6:0 大乘就是这么来的）。
       实测：只把时限翻倍（0.8→2.0→4.0s），三档实际都停在 5~7 层，
       相邻档差不出胜率（24 局 4:0 全靠和棋堆出来，12 局 3:4 亦无定论）。
       故改为「先把深度上限拉开，再给高档足够时间」：登临封顶 3 层、观游 6 层，
       大乘 13 层 + 5s 预算；残局（子力 ≤ 阈值）另给更高深度上限，拿精确杀。 */
    /* 静态搜索余量修倒挂：求索是 1 层全搜 + 吃子链 8 层，登临旧值只有 3 层，
       等于「更高档反而把兑换算得更浅」。登临补到 8 层（与求索同深度的兑换解析，
       深度上仍多 2 层），时限相应从 0.5s 放到 0.65s。
       大乘残局阈值 18 → 14：80 手内子力普遍还在 18 以上，旧阈值等于永不触发。 */
    var CFG = level === 3 ? { maxD: 3, startD: 2, total: 650, endMaxD: 9, endN: 8, qs: 8 }
      /* 观游收窄：深度 6→5、预算 1.8s→1.1s、残局 16→13 层、残局阈值 10→9，
         和登临（3 层 / 0.65s / 9 层）保持一档半的差距，又明显低于大乘。 */
      : (level === 4 ? { maxD: 5, startD: 2, total: 1100, endMaxD: 13, endN: 9, qs: 8 }
        : { maxD: 13, startD: 2, total: 5000, endMaxD: 30, endN: 14, qs: 16 });
    var SLICE_MS = 60;
    /* 让出一帧再续算。旧写法 setTimeout(step, 0) 每片算完立刻把下一片排进队列，
       宏任务永不落空，触摸事件与渲染帧排不上号——长考期整屏无响应。 */
    function yieldFrame(fn) { setTimeout(fn, 16); }
    var maxD = CFG.maxD;
    var startD = CFG.startD;
    var total = CFG.total;
    /* 残局增强：子力越少分支越少，观游/大乘能搜到接近到底的深度，拿到精确杀/和。
       这是它们相对登临的质变 —— 登临残局只到 12 层，观游/大乘到 20/28 层。 */
    var pieceCnt = 0;
    for (var pi = 0; pi < SQ; pi++) if (bd[pi]) pieceCnt++;
    if (pieceCnt <= CFG.endN) maxD = CFG.endMaxD;
    var deadline = Date.now() + total;
    var best = moves[0], score = null, d = startD;
    var opts = newOpts(deadline);
    /* 吃子链余量：低档只看见眼前一兑，高档才把整条兑换链看穿。 */
    opts.qsExtra = CFG.qs;
    var rootBd = bd.slice();        /* 原局面：超时/异常后要靠它把工作棋盘洗净 */
    var work = rootBd.slice();      /* 跨片复用的工作棋盘：根着法当场走、当场还原 */
    var st = null;
    function cleanWork() { for (var i = 0; i < SQ; i++) work[i] = rootBd[i]; }

    /* 开一层：定序全部根着法，备好渴望窗口 */
    function openLayer() {
      cleanWork();
      var ms = genLegal(work, AI_C);
      if (!ms.length) return false;
      orderMoves(work, ms, 0, null, opts.history);
      opts.killers = {};
      st = { ms: ms, win: (typeof score === 'number') ? 45 : INF, guard: 0 };
      rewindow();
      return true;
    }
    /* 渴望窗口：与原 rootBest 同策略，落空就放大重搜，放过头回全窗口 */
    function rewindow() {
      st.a0 = (typeof score === 'number') ? score - st.win : -INF;
      st.b0 = (typeof score === 'number') ? score + st.win : INF;
      st.a = st.a0; st.bv = -INF; st.bm = st.ms[0]; st.i = 0;
    }
    /* 跑一片：返回 true 表示本遍根着法全部算完 */
    function runSlice(iter) {
      var sliceEnd = Date.now() + SLICE_MS;
      var ms = st.ms, len = ms.length;
      while (st.i < len) {
        var i = st.i, m = ms[i], f = (m / SQ) | 0, t = m % SQ;
        var save = work[t];
        work[t] = work[f]; work[f] = 0;
        var hr = zhash(work), v;
        try {
          if (i === 0) v = -search(work, -AI_C, d - 1, -st.b0, -st.a, 1, iter, hr);
          else {
            v = -search(work, -AI_C, d - 1, -st.a - 1, -st.a, 1, iter, hr);
            if (v > st.a && v < st.b0) v = -search(work, -AI_C, d - 1, -st.b0, -st.a, 1, iter, hr);
          }
        } catch (e) {
          cleanWork();            /* TLE 会带着"半成品局面"往上抛，必须整盘洗净才能续算 */
          throw e;
        }
        /* 走回旧局面只影响「挑哪一着」，不进置换表：同分着法来回摆正是三次
           重复判和的根源，宁可变着也不要成和。还原前取指纹，此刻工作盘
           正好是子局面，与 checkEnd 存入的格式一致。 */
        var jv = v;
        if (SEEN.length) {
          var kk = work.join(',') + '|' + (-AI_C);
          if (SEEN.indexOf(kk) >= 0) jv -= REP_PEN;
        }
        work[f] = work[t]; work[t] = save;
        if (jv > st.bv) { st.bv = jv; st.bm = m; }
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
            deadline: Math.min(deadline, Date.now() + SLICE_MS),
            nodeLimit: Infinity,   /* 只受总时限约束：分层节点闸若先到，余下时间只是空转 */
            tt: opts.tt, history: opts.history, killers: opts.killers
          };
          var passDone;
          try {
            passDone = runSlice(iter);
          } catch (e) {
            if (e !== TLE) throw e;                            /* 真异常交给外层兜底 */
            if (Date.now() >= deadline) { cb(best); return; }  /* 总时限到：用已算出的最好着法 */
            return void yieldFrame(step);                   /* 仅本片到期：下一片重算该根着法 */
          }
          if (!passDone) {
            if (Date.now() >= deadline) { cb(best); return; }
            return void yieldFrame(step);
          }
          /* 本遍算完，渴望窗口落空则放大重搜。
             重搜前必先让出：否则最多可连跑 5 遍才喘气，仍会攒出长阻塞。 */
          if (typeof score === 'number' && (st.bv <= st.a0 || st.bv >= st.b0) && st.guard < 5) {
            st.win *= 6; st.guard++;
            if (st.win > 3600) score = undefined;
            if (Date.now() >= deadline) { cb(best); return; }
            rewindow();
            return void yieldFrame(step);
          }
          /* 本层定案 */
          var same = (st.bm === best);
          /* 早停：最佳着法与上一层相同、分值变化不到一兵（60），说明再加深
             也不会改主意；此时多跑一层只是让玩家多等一等，故直接收手。
             门槛按档抬：大乘至少到 5 层才许早停，观游/登临 4 层即可，
             免得顶档在平稳局面里与观游停在同一深度。 */
          var drift = (typeof score === 'number') ? st.bv - score : Infinity;
          best = st.bm; score = st.bv;
          if (same && d >= (level >= 5 ? 5 : 4) && Math.abs(drift) <= 60) { cb(best); return; }
          if (same && d >= 5 && Math.abs(score) >= 700) { cb(best); return; }
          if (d >= maxD || Date.now() >= deadline) { cb(best); return; }
          d++;
          st = null;                                           /* 下一层重建，跑排序次序 */
          return void yieldFrame(step);
        }
      } catch (e) {
        cb(best);       /* 兜底：任何真异常都不许让界面永久停在"AI 思考中" */
      }
    }
    step();
  }

  /* ================= 界面 ================= */
  /* ================================================================
     以下为小游戏改写部分
     原版把棋盘做成 SVG、棋子做成一堆 <g>，靠 innerHTML 整块替换刷新；
     这里改为「状态 + 全量 Canvas 重绘」，控制流逐段照搬原版。
     ================================================================ */

  /* 逻辑坐标：与原 SVG viewBox 同尺寸（536×580），比例可直接照抄 */
  var PAD_X = 44, PAD_Y = 38, CELL = 56;
  var VW = PAD_X * 2 + CELL * 8;
  var VH = PAD_Y * 2 + CELL * 9;
  var FLIP = false;   /* 执黑时棋盘旋转 180°，己方在下、面向玩家 */

  var STARS = [[1, 2], [7, 2], [0, 3], [2, 3], [4, 3], [6, 3], [8, 3],
               [1, 7], [7, 7], [0, 6], [2, 6], [4, 6], [6, 6], [8, 6]];

  function px(c) { return PAD_X + (FLIP ? COLS - 1 - c : c) * CELL; }
  function py(r) { return PAD_Y + (FLIP ? ROWS - 1 - r : r) * CELL; }

  function create(o) {
    o = o || {};
    var ctx = o.ctx || {};
    var invalidate = o.invalidate || function () {};
    var level = Rank.rankOf(ctx.level);
    OPEN = Open.create();

    /* 按执子选择设定双方颜色 */
    ME_C = (ctx.side === 'red') ? RED : BLACK;
    AI_C = -ME_C;
    FLIP = (ME_C === BLACK);
    var myName = ME_C === RED ? '红棋' : '黑棋';

    var board = initBoard();
    var turn = RED;           /* 象棋红先 */
    var history = [];
    var lastMove = -1;
    var selected = -1;
    var legalForSel = [];
    var over = false;
    var aiBusy = false;
    var halfmove = 0;
    var timers = [];
    var gen = 0;
    var hintMove = -1;
    var hintUntil = 0;
    var undoLeft = 3;
    var undoDead = false;
    var hintLeft = 6;
    var hintDead = false;
    var savedBase = 0;
    var KEEP_SNAP = 16;
    var repKeys = [];
    var capText = '';
    var box = null;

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
      aiBusy = on;
      if (ctx.thinking) ctx.thinking(on);
      invalidate();
    }

    function updateCap() {
      var rb = 0, rw = 0, i;
      for (i = 0; i < SQ; i++) {
        if (!board[i]) continue;
        var v = VAL[Math.abs(board[i])];
        if (side(board[i]) === RED) rb += v; else rw += v;
      }
      var myCap = ME_C === RED ? rb : rw;
      var aiCap = ME_C === RED ? rw : rb;
      capText = '子力差 ' + Math.max(0, aiCap - myCap);
      invalidate();
    }

    function posKey(colorToMove) {
      var s = board.join(',') + '|' + colorToMove;
      var h = 5381;
      for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) | 0;
      return h;
    }

    function doMove(m) {
      var f = (m / SQ) | 0, t = m % SQ;
      var p = board[f];
      var cap = board[t];
      board[t] = p; board[f] = 0;
      halfmove = (Math.abs(p) === P || cap) ? 0 : halfmove + 1;
      lastMove = m;
      if (ctx.tap) ctx.tap('place');
      if (ctx.vibrate) ctx.vibrate(18);
      invalidate();
      return cap;
    }
    function undoMove(m, cap) {
      var f = (m / SQ) | 0, t = m % SQ;
      var p = board[t];
      board[f] = p; board[t] = cap || 0;
    }

    function finish(title, sub, result, why) {
      over = true;
      clearTimers();
      setThinking(false);
      if (ctx.status) ctx.status(title);
      if (ctx.gameOver) ctx.gameOver(title, sub, result, why);
      if (result === 'win') { if (ctx.tap) ctx.tap('win'); if (ctx.vibrate) ctx.vibrate([34, 46, 34]); }
      else if (result === 'lose') { if (ctx.tap) ctx.tap('lose'); if (ctx.vibrate) ctx.vibrate(70); }
      else { if (ctx.tap) ctx.tap('lose'); if (ctx.vibrate) ctx.vibrate(40); }
      invalidate();
    }

    /* ---------- 礼数 ---------- */
    function strength() {
      var me = 0, ai = 0;
      for (var i = 0; i < SQ; i++) {
        var p = board[i];
        if (!p) continue;
        var v = VAL[Math.abs(p)] || 0;
        if (side(p) === ME_C) me += v; else ai += v;
      }
      var s = (me - ai) / 900;   /* 正数表示我方占优；一车≈620 */
      return Math.max(-1, Math.min(1, s));
    }
    function offer(kind) {
      if (over) return 'na';
      var n = savedBase + history.length;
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
      if (over) return;
      var n = savedBase + history.length;
      if (kind === 'resign') finish('胜利 · 对手认负', '共 ' + n + ' 手 · 对手认输', 'win', '对手认输');
      else if (kind === 'draw') finish('和棋 · 对手求和', '共 ' + n + ' 手 · 应允和议', 'draw', '对手求和');
      else finish('认输 · 对手招降', '共 ' + n + ' 手 · 应下招降', 'lose', '对手招降');
    }

    function checkEnd(colorToMove) {
      var key = posKey(colorToMove);
      repKeys.push(key);
      SEEN.push(board.join(',') + '|' + colorToMove);
      var same = 0;
      for (var i = 0; i < repKeys.length; i++) if (repKeys[i] === key) same++;
      if (same >= 3) { finish('和棋 · 循环往复', '同一局面三度重逢', 'draw'); return true; }
      if (halfmove >= 120) { finish('和棋 · 势均力敌', '双方久无进展', 'draw'); return true; }
      var mv = genLegal(board, colorToMove);
      if (!mv.length) {
        if (colorToMove === ME_C) finish('惜败 · 将帅受缚', '你无子可动', 'lose');
        else finish('胜利 · 一定乾坤', 'AI 无子可动', 'win');
        return true;
      }
      return false;
    }

    function aiPlay() {
      if (over) return;
      setThinking(true);
      if (ctx.status) ctx.status('AI 思考中');
      /* 落子节奏：算得快才补到 tempo，长考不再额外白等 */
      var t0 = Date.now(), minWait = Math.max(120, Rank.tempo(level));
      later(function () {
        if (over) return;
        var myGen = gen;
        function land(m) {
          if (over || myGen !== gen) return;
          if (m == null) {
            setThinking(false);
            if (ctx.status) ctx.status(inCheck(board, ME_C) ? '被将军 · 速作应对' : '轮到你落子 · ' + myName);
            return;
          }
          history.push({ m: m, half: halfmove, cap: board[m % SQ], by: AI_C });
          doMove(m);
          turn = ME_C;
          hintMove = -1;
          setThinking(false);
          updateCap();
          if (checkEnd(ME_C)) return;
          if (ctx.status) ctx.status(inCheck(board, ME_C) ? '被将军 · 速作应对' : '轮到你落子 · ' + myName);
        }
        computeAi(level, board, function (m) {
          var left = minWait - (Date.now() - t0);
          if (left > 20) { later(function () { land(m); }, left); return; }
          land(m);
        }, function () { return over || myGen !== gen; }, history.length < 10, history, savedBase);
      }, 16);
    }

    function onPick(i) {
      if (over || aiBusy || turn !== ME_C) return;
      if (selected < 0) {
        if (board[i] && side(board[i]) === ME_C) select(i);
        return;
      }
      if (i === selected) { selected = -1; legalForSel = []; invalidate(); return; }
      if (board[i] && side(board[i]) === ME_C) { select(i); return; }
      for (var k = 0; k < legalForSel.length; k++) {
        if (legalForSel[k] % SQ === i) {
          var m = legalForSel[k];
          history.push({ m: m, half: halfmove, cap: board[m % SQ], by: ME_C });
          doMove(m);
          selected = -1; legalForSel = []; hintMove = -1;
          updateCap();
          turn = AI_C;
          if (checkEnd(AI_C)) return;
          aiPlay();
          return;
        }
      }
      selected = -1; legalForSel = []; invalidate();
      if (ctx.note) ctx.note('此处不可落子', 1300);
      if (ctx.vibrate) ctx.vibrate(10);
    }

    function select(i) {
      selected = i;
      var all = genLegal(board, ME_C);
      legalForSel = [];
      for (var k = 0; k < all.length; k++) if (((all[k] / SQ) | 0) === i) legalForSel.push(all[k]);
      invalidate();
    }

    function hasMyMove() {
      for (var i = history.length - 1; i >= 0; i--) {
        if (history[i].by === ME_C) return true;
      }
      return false;
    }

    function undo() {
      if (aiBusy || !history.length || !hasMyMove()) return;
      if (undoLeft <= 0) {
        if (ctx.confirm) {
          ctx.confirm('落子无悔', '悔棋三度已尽 · 自此落子无悔', '确认', function () {
            undoDead = true;
            invalidate();
          }, null);
        }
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
      if (aiBusy || !history.length || !hasMyMove()) return;
      clearTimers();
      while (history.length) {
        var h = history.pop();
        undoMove(h.m, h.cap);
        halfmove = h.half;
        if (h.by === ME_C) break;
      }
      selected = -1; legalForSel = []; hintMove = -1;
      repKeys.length = savedBase + history.length + 1;
      lastMove = history.length ? history[history.length - 1].m : -1;
      turn = ME_C;
      setThinking(false);
      updateCap();
      if (ctx.save) ctx.save();
      if (ctx.status) ctx.status('轮到你落子 · ' + myName);
    }

    function newGame() {
      clearTimers();
      OPEN = Open.create();
      board = initBoard();
      turn = RED; history = []; lastMove = -1;
      selected = -1; legalForSel = []; hintMove = -1;
      over = false; halfmove = 0;
      undoLeft = 3;
      undoDead = false;
      hintLeft = 6;
      hintDead = false;
      savedBase = 0;
      repKeys = [posKey(RED)];
      SEEN = [board.join(',') + '|' + RED];
      setThinking(false);
      if (typeof ctx.newGame === 'function') ctx.newGame();
      updateCap();
      if (ctx.save) ctx.save();
      if (turn === AI_C) aiPlay();
      else if (ctx.status) ctx.status('轮到你落子 · ' + myName);
    }

    function hint() {
      if (over || aiBusy || turn !== ME_C || hintDead) return;
      if (hintLeft > 1) { hintLeft--; showHint(); return; }
      if (ctx.confirm) {
        ctx.confirm('亢龙有悔', '六爻演尽天下机 · 亢龙有悔悟此回', '继续', function () {
          var last = hintLeft > 0;
          hintLeft = 0;
          hintDead = true;
          setThinking(false);
          if (last) showHint();
        }, '回返');
      }
    }
    function showHint() {
      if (over || aiBusy || turn !== ME_C) return;
      setThinking(true);
      if (ctx.status) ctx.status('正在筹谋');
      later(function () {
        if (over) return;
        var work = board.slice();
        var moves = genLegal(work, ME_C);
        var m = -1;
        if (moves.length) {
          /* 预算 1600ms：旧值 900ms 稍有负载即抛 TLE */
          try { var rr = rootBest(work, ME_C, 3, newOpts(Date.now() + 1600)); m = rr.m; }
          catch (e) { m = -1; }
        }
        setThinking(false);
        if (m >= 0) {
          hintMove = m;
          hintUntil = Date.now() + 5000;
          if (ctx.status) ctx.status('弈境献计 · 请自斟酌');
          invalidate();
          later(function () { hintMove = -1; invalidate(); }, 5000);
        } else {
          if (ctx.note) ctx.note('弈境无言 · 请自斟酌');
          if (ctx.status) ctx.status(inCheck(board, ME_C) ? '被将军 · 速作应对' : '轮到你落子 · ' + myName);
        }
      }, 80);
    }

    function saveState() {
      var from = Math.max(0, history.length - KEEP_SNAP);
      var h = [];
      for (var i = from; i < history.length; i++) {
        h.push([history[i].m, history[i].half, history[i].cap || 0, history[i].by === ME_C ? 1 : 0]);
      }
      return {
        n: savedBase + history.length,
        bd: board.slice(),
        turn: turn === ME_C ? 1 : 0,
        half: halfmove,
        last: lastMove,
        u: undoLeft,
        t: hintLeft,
        h: h,
        hb: savedBase + from,
        rk: repKeys.slice()
      };
    }
    function loadState(st) {
      if (!st || !st.bd || st.bd.length !== SQ) return false;
      clearTimers();
      over = false;
      board = st.bd.slice();
      turn = st.turn ? ME_C : AI_C;
      halfmove = st.half || 0;
      lastMove = typeof st.last === 'number' ? st.last : -1;
      undoLeft = typeof st.u === 'number' ? st.u : 3;
      undoDead = false;
      hintLeft = typeof st.t === 'number' ? (st.t | 0) : 6;
      hintDead = false;
      savedBase = st.hb | 0;
      history = [];
      for (var i = 0; i < (st.h || []).length; i++) {
        var e = st.h[i];
        history.push({ m: e[0], half: e[1], cap: e[2], by: e[3] ? ME_C : AI_C });
      }
      repKeys = (st.rk && st.rk.slice) ? st.rk.slice() : [posKey(turn)];
      SEEN = [board.join(',') + '|' + turn];
      selected = -1; legalForSel = []; hintMove = -1;
      setThinking(false);
      updateCap();
      if (ctx.save) ctx.save();
      if (turn === AI_C) aiPlay();
      else if (inCheck(board, ME_C)) { if (ctx.status) ctx.status('被将军 · 速作应对'); }
      else if (inCheck(board, AI_C)) { if (ctx.status) ctx.status('将军 · 攻势已成'); }
      else if (ctx.status) ctx.status('轮到你落子 · ' + myName);
      return true;
    }

    /* ---------------- 绘制 ---------------- */

    function drawBoard(g) {
      var XQ1 = T.xq1, XQ2 = T.xq2, XQLINE = T.xqLine;

      /* 木色底：上浅下深的线性渐变 + 圆角 */
      var wg = g.createLinearGradient(0, 0, 0, VH);
      wg.addColorStop(0, XQ1);
      wg.addColorStop(1, XQ2);
      g.beginPath();
      UI.roundRectPath(g, 0, 0, VW, VH, 20);
      g.fillStyle = wg;
      g.fill();

      /* 素白／天青／玄墨：底色之上、格线之下叠一层极淡的径向内光 */
      T.sheen(g, 0, 0, VW, VH, 20, { cy: 0.50, moyu: true });
      /* 不画外框线（宋器素面），盘缘交给内压边交代 */
      T.boardEdge(g, 0, 0, VW, VH, 20, { inset: { color: 'rgba(58,42,24,.20)', blur: 18 } });

      /* 格线：第 4~5 行之间是河，竖线在此断开。
         坐标与线宽吸到物理像素，免得高 DPR 下细线发虚 */
      g.strokeStyle = XQLINE;
      var GL = UI.crisp(g, 1.15);
      g.lineWidth = GL.lw;
      g.globalAlpha = 0.62;
      var r, c;
      g.beginPath();
      for (r = 0; r < ROWS; r++) {
        g.moveTo(px(0), GL.y(py(r)));
        g.lineTo(px(8), GL.y(py(r)));
      }
      for (c = 0; c < COLS; c++) {
        if (c === 0 || c === 8) {
          g.moveTo(GL.x(px(c)), py(0));
          g.lineTo(GL.x(px(c)), py(9));
        } else {
          g.moveTo(GL.x(px(c)), py(0));
          g.lineTo(GL.x(px(c)), py(4));
          g.moveTo(GL.x(px(c)), py(5));
          g.lineTo(GL.x(px(c)), py(9));
        }
      }
      g.stroke();

      /* 九宫斜线：端点跟格线一起吸像素，线宽也取整，免得斜线在两宫角差出一像素 */
      g.lineWidth = UI.crisp(g, 1.1).lw;
      g.beginPath();
      g.moveTo(GL.x(px(3)), GL.y(py(0))); g.lineTo(GL.x(px(5)), GL.y(py(2)));
      g.moveTo(GL.x(px(5)), GL.y(py(0))); g.lineTo(GL.x(px(3)), GL.y(py(2)));
      g.moveTo(GL.x(px(3)), GL.y(py(7))); g.lineTo(GL.x(px(5)), GL.y(py(9)));
      g.moveTo(GL.x(px(5)), GL.y(py(7))); g.lineTo(GL.x(px(3)), GL.y(py(9)));
      g.stroke();

      /* 兵炮位标记：四角短刻痕也是横平竖直，锚点与端点一并吸像素 */
      var GM = UI.crisp(g, 1.05);
      g.lineWidth = GM.lw;
      g.globalAlpha = 0.55;
      for (var i = 0; i < STARS.length; i++) {
        var sc = STARS[i][0], sr = STARS[i][1];
        var x = px(sc), y = py(sr), gp = 4.5, l = 6;
        var dirs = [];
        if (sc > 0) dirs.push([-1, -1], [-1, 1]);
        if (sc < 8) dirs.push([1, -1], [1, 1]);
        for (var k = 0; k < dirs.length; k++) {
          var ox = dirs[k][0] * gp, oy = dirs[k][1] * gp;
          var ax = GM.x(x + ox), ay = GM.y(y + oy);
          g.beginPath();
          g.moveTo(GM.x(x + ox + dirs[k][0] * l), ay);
          g.lineTo(ax, ay);
          g.lineTo(ax, GM.y(y + oy + dirs[k][1] * l));
          g.stroke();
        }
      }
      g.globalAlpha = 1;

      /* 楚河漢界：font-size 23 / 字距 9 / opacity .72，与 App 版 SVG 的
         letter-spacing="9" 同观感；measureSpaced 不含末字后的那一个字距，
         故锚点直接用 px(2)、px(6) 即为墨迹正中，无需像 SVG 那样补 4.5 */
      var riverY = PAD_Y + CELL * 4.5 + 9;
      g.font = '23px ' + T.SERIF;
      g.fillStyle = XQLINE;
      g.globalAlpha = 0.72;
      g.textBaseline = 'alphabetic';
      UI.drawSpacedText(g, '楚 河', px(2), riverY, 9, 'center');
      UI.drawSpacedText(g, '漢 界', px(6), riverY, 9, 'center');
      g.globalAlpha = 1;
      g.textAlign = 'left';
    }

    function drawPiece(g, i) {
      var p = board[i];
      if (!p) return;
      var rr = (i / COLS) | 0, cc = i % COLS;
      var isRed = side(p) === RED;
      var col = isRed ? '#B03A2E' : '#26221F';
      var sel = (i === selected);
      var nm = NAME[Math.abs(p)][isRed ? 0 : 1];
      var cx = px(cc), cy = py(rr);

      g.save();
      g.shadowColor = 'rgba(90,67,38,.32)';
      g.shadowBlur = 6;
      g.shadowOffsetY = 2.4;
      g.beginPath();
      g.arc(cx, cy, 25.5, 0, Math.PI * 2);
      g.fillStyle = '#FDF8EC';
      g.fill();
      g.restore();

      g.beginPath();
      g.arc(cx, cy, 25.5, 0, Math.PI * 2);
      g.strokeStyle = sel ? T.accent : '#C2B49A';
      g.lineWidth = sel ? 2.6 : 1.2;
      g.stroke();

      g.beginPath();
      g.arc(cx, cy, 20.6, 0, Math.PI * 2);
      g.strokeStyle = col;
      g.globalAlpha = 0.55;
      g.lineWidth = 0.9;
      g.stroke();
      g.globalAlpha = 1;

      g.font = '700 26px ' + T.SERIF;
      g.fillStyle = col;
      g.textAlign = 'center';
      /* 按墨迹外框落笔（同 App 版 inkOf）：26px 时默认下沉 0.365em，
         有真实墨迹框就按 ascent/descent 精确取中，避免字心偏上 */
      g.textBaseline = 'alphabetic';
      var tm = g.measureText ? g.measureText(nm) : null;
      var idy = (tm && tm.actualBoundingBoxAscent != null
        && tm.actualBoundingBoxDescent != null)
        ? (tm.actualBoundingBoxAscent - tm.actualBoundingBoxDescent) * 0.5
        : 26 * 0.365;
      g.fillText(nm, cx, cy + idy);
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
    }

    function draw(g, r) {
      box = r;
      var S = Math.min(r.w / VW, r.h / VH);
      var ox = r.x + (r.w - VW * S) * 0.5;
      var oy = r.y + (r.h - VH * S) * 0.5;

      g.save();
      g.translate(ox, oy);
      g.scale(S, S);

      drawBoard(g);

      var i;

      /* 末手标记：起止两点各一圈 */
      if (lastMove >= 0) {
        var lf = (lastMove / SQ) | 0, lt = lastMove % SQ;
        g.strokeStyle = T.accent;
        g.beginPath();
        g.arc(px(lt % COLS), py((lt / COLS) | 0), 30, 0, Math.PI * 2);
        g.globalAlpha = 0.78;
        g.lineWidth = 3;
        g.stroke();
        g.beginPath();
        g.arc(px(lf % COLS), py((lf / COLS) | 0), 30, 0, Math.PI * 2);
        g.globalAlpha = 0.5;
        g.lineWidth = 2;
        g.stroke();
        g.globalAlpha = 1;
      }

      /* 献计着法 */
      if (hintMove >= 0 && Date.now() < hintUntil) {
        var hf = (hintMove / SQ) | 0, ht = hintMove % SQ;
        g.strokeStyle = T.jade;
        g.beginPath();
        g.arc(px(ht % COLS), py((ht / COLS) | 0), 33, 0, Math.PI * 2);
        g.lineWidth = 2.6;
        g.stroke();
        g.beginPath();
        g.arc(px(hf % COLS), py((hf / COLS) | 0), 33, 0, Math.PI * 2);
        g.lineWidth = 2.2;
        g.stroke();
      }

      /* 可走点：有子画圈，空点画实心点 */
      for (i = 0; i < legalForSel.length; i++) {
        var t = legalForSel[i] % SQ;
        var tr = (t / COLS) | 0, tc = t % COLS;
        if (board[t]) {
          g.beginPath();
          g.arc(px(tc), py(tr), 29, 0, Math.PI * 2);
          g.strokeStyle = T.accent;
          g.globalAlpha = 0.85;
          g.lineWidth = 2.8;
          g.stroke();
          g.globalAlpha = 1;
        } else {
          g.beginPath();
          g.arc(px(tc), py(tr), 8.5, 0, Math.PI * 2);
          g.fillStyle = T.accent;
          g.globalAlpha = 0.5;
          g.fill();
          g.globalAlpha = 1;
        }
      }

      /* 棋子 */
      for (i = 0; i < SQ; i++) drawPiece(g, i);

      /* 选中光环 */
      if (selected >= 0) {
        g.beginPath();
        g.arc(px(selected % COLS), py((selected / COLS) | 0), 31, 0, Math.PI * 2);
        g.strokeStyle = T.accent;
        g.globalAlpha = 0.72;
        g.lineWidth = 3;
        g.stroke();
        g.globalAlpha = 1;
      }

      g.restore();
    }

    function tap(x, y) {
      if (!box) return false;
      if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) return false;
      var S = Math.min(box.w / VW, box.h / VH);
      var ox = box.x + (box.w - VW * S) * 0.5;
      var oy = box.y + (box.h - VH * S) * 0.5;
      var vx = (x - ox) / S;
      var vy = (y - oy) / S;
      var best = -1, bd2 = 1e9;
      for (var i = 0; i < SQ; i++) {
        var cc = i % COLS, rr = (i / COLS) | 0;
        var dx = vx - px(cc), dy = vy - py(rr);
        var d2 = dx * dx + dy * dy;
        if (d2 < bd2) { bd2 = d2; best = i; }
      }
      /* 命中半径：半个格距以内算点到交叉点 */
      if (best < 0 || bd2 > (CELL * 0.52) * (CELL * 0.52)) return false;
      onPick(best);
      return true;
    }

    newGame();

    return {
      id: 'xiangqi',
      cols: 9, rows: 10,
      vb: { w: VW, h: VH },
      draw: draw,
      tap: tap,
      hud: function () { return capText; },
      canUndo: function () { return !over && !aiBusy && !undoDead && undoLeft > 0 && hasMyMove(); },
      canHint: function () { return !over && !aiBusy && !hintDead; },
      undo: undo,
      hint: hint,
      restart: newGame,
      snapshot: saveState,
      restore: loadState,
      offer: offer,
      endByAiOffer: endByAiOffer,
      strength: strength,
      moves: function () { return savedBase + history.length; },
      destroy: function () {
        clearTimers();
        if (aiBusy) { aiBusy = false; if (ctx.thinking) ctx.thinking(false); }
      }
    };
  }

  return {
    id: 'xiangqi',
    name: '中国象棋',
    cols: 9,
    rows: 10,
    vb: { w: VW, h: VH },
    sides: [
      { id: 'red', name: '执红', desc: '红方先行 · 兵贵神速' },
      { id: 'black', name: '执黑', desc: '黑方后行 · 以静制动' }
    ],
    create: create
  };
})();

module.exports = Game;
