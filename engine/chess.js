/* 弈境 · 国际象棋（小游戏 Canvas 版）
   规则、评估、搜索、开局库：与 App 版 js/chess.js 逐字相同（原文件 5~1042 行原样搬入）
   渲染与交互：由 SVG + innerHTML 整块替换，改为「状态 + 全量 Canvas 重绘」
   棋子剪影沿用原版 24×24 的 path，经 core/svgpath.js 在 Canvas 上重放
   控制流（onPick / aiPlay / checkEnd / undo / newGame / offer / saveState / loadState）逐段照搬 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const SP = require('../core/svgpath.js');
const Open = require('./open.js');
const Rank = require('./rank.js');
const Respond = require('./respond.js');

const Game = (function () {
  'use strict';


  /* 主题取色：棋盘层色值随皮肤切换，渲染时取具体值（SVG 属性里不写 var()） */
  function cv(n, f) { return (n === '--vermilion' ? T.accent : n === '--jade' ? T.jade : n === '--gold' ? T.gold : null) || f; }

  /* ================= 常量 ================= */
  var SQ = 64, COLS = 8;
  var P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  var WHITE = 1, BLACK = -1;
  /* 执子：AI_C 为 AI 颜色，ME_C 为玩家颜色（start() 内按 ctx.side 赋值） */
  var AI_C = BLACK, ME_C = WHITE;
  var OPEN = null;   /* 本局开局手气（100 套之一），由 start()/newGame() 取 */
  var INF = 1e9, MATE = 100000, TLE = { tle: 1 };

  /* 走法编码：m = from*64 + to + promo*4096（promo: 1马 2象 3车 4后） */
  function fOf(m) { return ((m % 4096) / 64) | 0; }
  function tOf(m) { return m % 64; }
  function pOf(m) { return (m / 4096) | 0; }

  var ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  var DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var BOTH = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
  var KN = [[-1, -2], [1, -2], [-2, -1], [2, -1], [-2, 1], [2, 1], [-1, 2], [1, 2]];
  var KI = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

  var VAL = [0, 100, 320, 330, 500, 900, 0];
  var GLYPH = [[], ['♙', '♟'], ['♘', '♞'], ['♗', '♝'], ['♖', '♜'], ['♕', '♛'], ['♔', '♚']];

  function side(p) { return p > 0 ? WHITE : BLACK; }
  function inB(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }

  /* 初始布局：row 0 = 黑方底线，row 7 = 白方底线 */
  function initBoard() {
    var bd = new Array(SQ).fill(0);
    var top = [-R, -N, -B, -Q, -K, -B, -N, -R];
    var bot = [R, N, B, Q, K, B, N, R];
    var i;
    for (i = 0; i < 8; i++) { bd[i] = top[i]; bd[8 + i] = -P; }
    for (i = 0; i < 8; i++) { bd[48 + i] = P; bd[56 + i] = bot[i]; }
    return bd;
  }

  function newState() {
    return { bd: initBoard(), cast: 15, ep: -1, half: 0 };
  }

  /* ================= 攻击判定 ================= */
  function isAttacked(bd, sq, by) {
    var f = sq % 8, r = (sq / 8) | 0;
    var i, nf, nr, p;

    /* 兵（白兵向下走，故白兵自下一行攻击本行） */
    nr = by === WHITE ? r + 1 : r - 1;
    for (i = -1; i <= 1; i += 2) {
      nf = f + i;
      if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
      p = bd[nr * 8 + nf];
      if (p && side(p) === by && Math.abs(p) === P) return true;
    }
    /* 马 */
    for (i = 0; i < 8; i++) {
      nf = f + KN[i][0]; nr = r + KN[i][1];
      if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
      p = bd[nr * 8 + nf];
      if (p && side(p) === by && Math.abs(p) === N) return true;
    }
    /* 王 */
    for (i = 0; i < 8; i++) {
      nf = f + KI[i][0]; nr = r + KI[i][1];
      if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
      p = bd[nr * 8 + nf];
      if (p && side(p) === by && Math.abs(p) === K) return true;
    }
    /* 车 / 后（直线） */
    for (i = 0; i < 4; i++) {
      nf = f + ORTH[i][0]; nr = r + ORTH[i][1];
      while (inB(nr, nf)) {
        p = bd[nr * 8 + nf];
        if (p) {
          if (side(p) === by && (Math.abs(p) === R || Math.abs(p) === Q)) return true;
          break;
        }
        nf += ORTH[i][0]; nr += ORTH[i][1];
      }
    }
    /* 象 / 后（斜线） */
    for (i = 0; i < 4; i++) {
      nf = f + DIAG[i][0]; nr = r + DIAG[i][1];
      while (inB(nr, nf)) {
        p = bd[nr * 8 + nf];
        if (p) {
          if (side(p) === by && (Math.abs(p) === B || Math.abs(p) === Q)) return true;
          break;
        }
        nf += DIAG[i][0]; nr += DIAG[i][1];
      }
    }
    return false;
  }

  function kingSq(bd, color) {
    var want = color === WHITE ? K : -K;
    for (var i = 0; i < SQ; i++) if (bd[i] === want) return i;
    return -1;
  }
  function inCheck(bd, color) {
    var k = kingSq(bd, color);
    if (k < 0) return false;
    return isAttacked(bd, k, -color);
  }

  /* ================= 走法生成 ================= */
  function pushPromo(mv, f, t) {
    mv.push(f * 64 + t + 4 * 4096);
    mv.push(f * 64 + t + 3 * 4096);
    mv.push(f * 64 + t + 2 * 4096);
    mv.push(f * 64 + t + 1 * 4096);
  }

  function genCastle(S, color, sq, mv) {
    var bd = S.bd, enemy = -color;
    if (color === WHITE) {
      if (sq !== 60) return;
      if ((S.cast & 1) && !bd[61] && !bd[62] && bd[63] === R &&
        !isAttacked(bd, 60, enemy) && !isAttacked(bd, 61, enemy) && !isAttacked(bd, 62, enemy))
        mv.push(60 * 64 + 62);
      if ((S.cast & 2) && !bd[59] && !bd[58] && !bd[57] && bd[56] === R &&
        !isAttacked(bd, 60, enemy) && !isAttacked(bd, 59, enemy) && !isAttacked(bd, 58, enemy))
        mv.push(60 * 64 + 58);
    } else {
      if (sq !== 4) return;
      if ((S.cast & 4) && !bd[5] && !bd[6] && bd[7] === -R &&
        !isAttacked(bd, 4, enemy) && !isAttacked(bd, 5, enemy) && !isAttacked(bd, 6, enemy))
        mv.push(4 * 64 + 6);
      if ((S.cast & 8) && !bd[3] && !bd[2] && !bd[1] && bd[0] === -R &&
        !isAttacked(bd, 4, enemy) && !isAttacked(bd, 3, enemy) && !isAttacked(bd, 2, enemy))
        mv.push(4 * 64 + 2);
    }
  }

  function genPseudo(S, color, mv) {
    var bd = S.bd, i, j, r, c, t, p, nr, nc, tt, q, dir, startR, lastR;
    for (var sq = 0; sq < SQ; sq++) {
      p = bd[sq];
      if (!p || side(p) !== color) continue;
      r = (sq / 8) | 0; c = sq % 8;
      var ty = Math.abs(p);
      if (ty === P) {
        dir = color === WHITE ? -1 : 1;
        startR = color === WHITE ? 6 : 1;
        lastR = color === WHITE ? 0 : 7;
        nr = r + dir;
        if (inB(nr, c) && !bd[nr * 8 + c]) {
          t = nr * 8 + c;
          if (nr === lastR) pushPromo(mv, sq, t); else {
            mv.push(sq * 64 + t);
            if (r === startR && !bd[(r + 2 * dir) * 8 + c]) mv.push(sq * 64 + (r + 2 * dir) * 8 + c);
          }
        }
        for (i = -1; i <= 1; i += 2) {
          nc = c + i;
          if (!inB(nr, nc)) continue;
          tt = nr * 8 + nc;
          q = bd[tt];
          if (q && side(q) !== color) {
            if (nr === lastR) pushPromo(mv, sq, tt); else mv.push(sq * 64 + tt);
          } else if (!q && tt === S.ep) {
            mv.push(sq * 64 + tt);          /* 吃过路兵 */
          }
        }
      } else if (ty === N) {
        for (i = 0; i < 8; i++) {
          nr = r + KN[i][0]; nc = c + KN[i][1];
          if (!inB(nr, nc)) continue;
          t = nr * 8 + nc;
          if (!bd[t] || side(bd[t]) !== color) mv.push(sq * 64 + t);
        }
      } else if (ty === K) {
        for (i = 0; i < 8; i++) {
          nr = r + KI[i][0]; nc = c + KI[i][1];
          if (!inB(nr, nc)) continue;
          t = nr * 8 + nc;
          if (!bd[t] || side(bd[t]) !== color) mv.push(sq * 64 + t);
        }
        genCastle(S, color, sq, mv);
      } else {
        var dirs = ty === B ? DIAG : (ty === R ? ORTH : BOTH);
        for (i = 0; i < dirs.length; i++) {
          nr = r + dirs[i][0]; nc = c + dirs[i][1];
          while (inB(nr, nc)) {
            t = nr * 8 + nc;
            if (!bd[t]) mv.push(sq * 64 + t);
            else { if (side(bd[t]) !== color) mv.push(sq * 64 + t); break; }
            nr += dirs[i][0]; nc += dirs[i][1];
          }
        }
      }
    }
  }

  /* ================= make / unmake ================= */
  var CAST_KEEP = [];
  for (var ci = 0; ci < SQ; ci++) CAST_KEEP.push(15);
  CAST_KEEP[60] = 12; CAST_KEEP[63] = 14; CAST_KEEP[56] = 13;
  CAST_KEEP[4] = 3;   CAST_KEEP[7] = 11;  CAST_KEEP[0] = 7;

  function make(S, m, u) {
    var bd = S.bd, f = fOf(m), t = tOf(m), promo = pOf(m);
    var piece = bd[f], color = side(piece);
    u.m = m; u.piece = piece; u.cap = bd[t];
    u.cast = S.cast; u.ep = S.ep; u.half = S.half;
    u.epCap = 0; u.epSq = -1; u.rf = -1; u.rt = -1;
    bd[t] = piece; bd[f] = 0;
    S.ep = -1;
    if (Math.abs(piece) === P) {
      if (t === u.ep) {
        var es = f < t ? t - 8 : t + 8;
        u.epCap = bd[es]; u.epSq = es;
        bd[es] = 0;
      } else if (Math.abs(t - f) === 16) {
        S.ep = (f + t) / 2;
      }
      if (promo) bd[t] = color * (promo + 1);
      S.half = 0;
    } else {
      S.half = u.cap ? 0 : S.half + 1;
      if (Math.abs(piece) === K && Math.abs((t % 8) - (f % 8)) === 2) {
        if (t > f) { u.rf = f + 3; u.rt = f + 1; }
        else { u.rf = f - 4; u.rt = f - 1; }
        bd[u.rt] = bd[u.rf]; bd[u.rf] = 0;
      }
    }
    S.cast &= CAST_KEEP[f] & CAST_KEEP[t];
  }

  function unmake(S, u) {
    var bd = S.bd, f = fOf(u.m), t = tOf(u.m);
    bd[f] = u.piece; bd[t] = u.cap;
    if (u.epSq >= 0) bd[u.epSq] = u.epCap;
    if (u.rf >= 0) { bd[u.rf] = bd[u.rt]; bd[u.rt] = 0; }
    S.cast = u.cast; S.ep = u.ep; S.half = u.half;
  }

  function genLegal(S, color, kGiven) {
    var out = [], ps = [], u = {};
    genPseudo(S, color, ps);
    /* 王位只找一次：旧写法每试一步都 kingSq 扫全盘 64 格。
       走子后若动的是王（含易位），被攻点就是落点，否则仍是原位；语义不变。
       调用方已定位过王位时可直接传入（kGiven）。 */
    var k0 = (typeof kGiven === 'number') ? kGiven : kingSq(S.bd, color);
    var king = color === WHITE ? K : -K;
    for (var i = 0; i < ps.length; i++) {
      var mv = ps[i], base = mv & 4095, from = base >> 6, to = base & 63;
      var kmove = S.bd[from] === king;
      make(S, mv, u);
      var k = kmove ? to : k0;
      if (k < 0 || !isAttacked(S.bd, k, -color)) out.push(mv);
      unmake(S, u);
    }
    return out;
  }

  /* ================= 棋子位置价值 ================= */
  var PST_P = [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0];
  var PST_N = [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50];
  var PST_B = [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20];
  var PST_R = [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0];
  var PST_Q = [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20];
  var PST_K = [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20];
  var PST = [null, PST_P, PST_N, PST_B, PST_R, PST_Q, PST_K];

  /* 评估分层：0 只认子力（求索/登临），1 全局面项（基础），
     2 再加通路兵、七线车与兵推进（观游），3 再加攻王（大乘）。
     难度梯度落在这里 —— 只靠搜索深度，三档会互相镜像、反复成和（16 局 13 和），
     而且优势兑现不了：顶档 6 局全和、均 103 手，就是评估层没有「往前进」的方向。 */
  var EVALMODE = 1;
  /* 根着法扰动幅度（厘兵）：只有低两档有，档高越大越稳 */
  var JIT = 0;

  function matScore(bd) {   /* AI 视角的物质分，失手判定用 */
    var s = 0, i, p;
    for (i = 0; i < SQ; i++) {
      p = bd[i];
      if (p) s += (p > 0 ? VAL[p] : -VAL[-p]) * (AI_C === WHITE ? 1 : -1);
    }
    return s;
  }

  /* 评估临时数组：模块级复用，叶子节点不再 new 数组（国象每叶子曾新建 4 个）。 */
  var EV_PF = [0, 0, 0, 0, 0, 0, 0, 0];
  var EV_ROOKS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var EV_WPS = [0, 0, 0, 0, 0, 0, 0, 0];
  var EV_BPS = [0, 0, 0, 0, 0, 0, 0, 0];
  /* 白方视角评估：子力 + 位置 + 兵型 + 王前兵盾 + 车占线 + 双象 */
  function evaluate(bd) {
    var s = 0, i, p, ty;
    if (EVALMODE === 0) {          /* 低档只算子力：看不见结构，自然下不出计划 */
      for (i = 0; i < SQ; i++) {
        p = bd[i];
        if (p) s += p > 0 ? VAL[Math.abs(p)] : -VAL[Math.abs(p)];
      }
      return s + 8;
    }
    var pf = EV_PF, rooks = EV_ROOKS, rn = 0;
    var wB = 0, bB = 0, wK = 60, bK = 4;
    for (i = 0; i < 8; i++) pf[i] = 0;
    for (i = 0; i < SQ; i++) {
      p = bd[i];
      if (!p) continue;
      ty = Math.abs(p);
      if (ty === P) pf[i & 7] += (p > 0 ? 1 : -1);
      else if (ty === B) { if (p > 0) wB++; else bB++; }
      else if (ty === K) { if (p > 0) wK = i; else bK = i; }
      else if (ty === R) rooks[rn++] = i;
      var v = VAL[ty] + PST[ty][p > 0 ? i : (SQ - 1 - i)];
      s += p > 0 ? v : -v;
    }
    if (wB >= 2) s += 28;
    if (bB >= 2) s -= 28;
    for (var f = 0; f < 8; f++) {
      var n = pf[f];
      if (n > 1) s -= 14 * (n - 1);
      if (n < -1) s += 14 * (-n - 1);
      if (n === 1 && !((f > 0 && pf[f - 1] > 0) || (f < 7 && pf[f + 1] > 0))) s -= 12;
      if (n === -1 && !((f > 0 && pf[f - 1] < 0) || (f < 7 && pf[f + 1] < 0))) s += 12;
    }
    for (i = 0; i < rn; i++) {
      var sq = rooks[i], file = sq & 7;
      if (!pf[file]) s += (bd[sq] > 0 ? 12 : -12);
      else if ((bd[sq] > 0 ? pf[file] : -pf[file]) < 0) s += (bd[sq] > 0 ? 6 : -6);
    }
    /* 王前兵盾：三格缺一扣分 */
    var wShield = 0, bShield = 0;
    var wr = (wK / 8) | 0, wc = wK & 7, br = (bK / 8) | 0, bc = bK & 7;
    for (var dc = -1; dc <= 1; dc++) {
      var wcc = wc + dc, bcc = bc + dc;
      if (wcc >= 0 && wcc <= 7 && wr > 0 && bd[(wr - 1) * 8 + wcc] === P) wShield++;
      if (bcc >= 0 && bcc <= 7 && br < 7 && bd[(br + 1) * 8 + bcc] === -P) bShield++;
    }
    s += (wShield - 3) * 9 - (bShield - 3) * 9;
    if (EVALMODE >= 2) {
      var wps = EV_WPS, bps = EV_BPS, wN = 0, bN = 0, q, wq, bq;
      for (i = 0; i < SQ; i++) {
        q = bd[i];
        if (!q || Math.abs(q) !== P) continue;
        if (q > 0) wps[wN++] = i; else bps[bN++] = i;
      }
      for (i = 0; i < wN; i++) {
        var wr = wps[i] >> 3, wf = wps[i] & 7, wPass = true;
        for (var j = 0; j < bN; j++) {
          bq = bps[j];
          if ((bq >> 3) <= wr && Math.abs((bq & 7) - wf) <= 1) { wPass = false; break; }
        }
        if (wPass) { wq = 7 - wr; s += wq * wq * 2; }   /* 距底线越近越值钱 */
      }
      for (i = 0; i < bN; i++) {
        var bqr = bps[i] >> 3, bqf = bps[i] & 7, bPass = true;
        for (var k = 0; k < wN; k++) {
          wq = wps[k];
          if ((wq >> 3) >= bqr && Math.abs((wq & 7) - bqf) <= 1) { bPass = false; break; }
        }
        if (bPass) { bq = bqr; s -= bq * bq * 2; }
      }
      for (i = 0; i < SQ; i++) {
        q = bd[i];
        if (!q || Math.abs(q) !== R) continue;
        if (q > 0 && (i >> 3) === 1) s += 14;
        else if (q < 0 && (i >> 3) === 6) s -= 14;
      }
      /* 兵推进：均势下也要有「向前走」的方向。只认通路兵时，双方都愿意在原地摆子，
         盘面不变，三次重复必然先到（顶档 6 局全和即此症）。每进一格给 3 厘兵。 */
      for (i = 0; i < SQ; i++) {
        q = bd[i];
        if (!q || Math.abs(q) !== P) continue;
        if (q > 0) s += (6 - (i >> 3)) * 3; else s -= ((i >> 3) - 1) * 3;
      }
    }
    if (EVALMODE >= 3) {
      /* 大乘再进一步：攻王。重子贴近对方王方圆两格就加分（不另算具体线路，
         只给「有攻势」这件事一个分量，免得只为子力而在王城附近犹豫） */
      var wK = -1, bK = -1, wAtk = 0, bAtk = 0;
      for (i = 0; i < SQ; i++) {
        if (bd[i] === K) wK = i; else if (bd[i] === -K) bK = i;
      }
      if (wK >= 0 && bK >= 0) {
        for (i = 0; i < SQ; i++) {
          p = bd[i];
          if (!p || Math.abs(p) === P || Math.abs(p) === K) continue;
          if (Math.max(Math.abs((i >> 3) - (bK >> 3)), Math.abs((i & 7) - (bK & 7))) <= 2) wAtk++;
          if (Math.max(Math.abs((i >> 3) - (wK >> 3)), Math.abs((i & 7) - (wK & 7))) <= 2) bAtk++;
        }
        s += (wAtk - bAtk) * 12;
      }
    }
    return s + 8;   /* 先手 tempo */
  }

  /* ================= Zobrist ================= */
  var ZORB = (function () {
    var a = [], s = 0x9E3779B9;
    function rnd() { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; }
    for (var i = 0; i < SQ * 13; i++) a.push(rnd());
    return a;
  })();
  /* 指纹只算「摆子」部分，先手色另用 ZSEED 混合：这样走子即可按 XOR 增量维护，
     不必每个节点重扫 64 格。 */
  var ZSEED = {};
  ZSEED[WHITE] = 0x2545F491; ZSEED[BLACK] = 0x9E3779B9;
  function ZI(p) { return p > 0 ? p - 1 : 6 + (-p); }
  function zhash(bd) {
    var h = 0;
    for (var i = 0; i < SQ; i++) {
      var p = bd[i];
      if (p) h ^= ZORB[i * 13 + ZI(p)];
    }
    return h;
  }
  var TT_MAX = 200000;   /* 置换表条目上限，超出整表清空 */
  var SEE_M = 100;       /* 静态兑换裁剪的余量 = 一个兵的价值 */

  /* ================= 搜索 ================= */
  var nodes = 0;
  function orderMoves(S, moves, ttMove, killers, history) {
    var bd = S.bd;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], t = tOf(m), sc = 0;
      if (m === ttMove) sc += 1000000;
      var cap = bd[t];
      if (cap) sc += 100000 + VAL[Math.abs(cap)] * 10 - VAL[Math.abs(bd[fOf(m)])];
      if (pOf(m)) sc += 90000;
      if (killers) {
        for (var k = 0; k < killers.length; k++) {
          if (m === killers[k]) { sc += 8000 - k * 120; break; }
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
      var ty = Math.abs(p);
      if (ty === N || ty === B || ty === R || ty === Q) return true;
    }
    return false;
  }

  /* 静态搜索：lim 为「本次吃子链允许搜到的最深层数」，由调用处按入口层数 + 余量给出。
     旧版写成绝对层数上限（ply > 10），深处的叶节点一到 10 层就不再搜吃子，
     等于深搜反而没有战术兜底：实测 6 层与 13 层打平、3:3 全卡在和棋，就是它。 */
  function quiesce(S, color, alpha, beta, ply, opts, lim) {
    if ((++nodes & 127) === 0 && (Date.now() > opts.deadline || nodes > opts.nodeLimit)) throw TLE;
    var stand = color === WHITE ? evaluate(S.bd) : -evaluate(S.bd);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (ply > lim) return alpha;
    var ps = [], caps = [], u = {}, i;
    genPseudo(S, color, ps);
    for (i = 0; i < ps.length; i++) {
      var m = ps[i], t = tOf(m);
      var isCap = S.bd[t] || pOf(m) || (Math.abs(S.bd[fOf(m)]) === P && t === S.ep);
      if (isCap) caps.push(m);
    }
    orderMoves(S, caps, 0, null, null);
    /* 己方王位只找一次：旧写法每吃一子都 kingSq 扫 64 格；
       吃子不可能是易位，动的若是王则落点即王位，否则王位不变。 */
    var k0 = kingSq(S.bd, color);
    for (i = 0; i < caps.length; i++) {
      var cm = caps[i], cf = fOf(cm), ct = tOf(cm);
      var capv = S.bd[ct] ? VAL[Math.abs(S.bd[ct])]
        : (Math.abs(S.bd[cf]) === P && ct === S.ep ? VAL[P] : 0);
      var movv = VAL[Math.abs(S.bd[cf])];
      /* 升变不走这条裁剪：兵升后价值完全变了，静态值算不准 */
      if (!pOf(cm)) {
        /* delta 裁剪：吃掉这个子也够不到下限，整串吃子不必再算 */
        if (stand + capv + SEE_M < alpha) continue;
        /* SEE 裁剪：目标格被对方守着、且我方这子比吃到的更值钱，就是亏本吃子。
           只在「可能亏」时才落子试探，故这一步不多花 isAttacked。 */
        if (capv < movv) {
          var capv0 = S.bd[ct];
          S.bd[ct] = S.bd[cf]; S.bd[cf] = 0;
          var guarded = isAttacked(S.bd, ct, -color);
          S.bd[cf] = S.bd[ct]; S.bd[ct] = capv0;
          if (guarded && capv - movv < -SEE_M) continue;
        }
      }
      make(S, caps[i], u);
      var k = (Math.abs(u.piece) === K) ? tOf(caps[i]) : k0;
      if (k >= 0 && isAttacked(S.bd, k, -color)) { unmake(S, u); continue; }
      var v = -quiesce(S, -color, -beta, -alpha, ply + 1, opts, lim);
      unmake(S, u);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function search(S, color, depth, alpha, beta, ply, opts, h) {
    if ((++nodes & 127) === 0 && (Date.now() > opts.deadline || nodes > opts.nodeLimit)) throw TLE;
    /* 王位各找一次：旧写法每节点调一次 inCheck（扫 64 格），且每个子着法再调一次
       inCheck 判「走完是否将到对方」。我方走子不会动对方王位，故对方王位在循环里恒定，
       只需一次定位、走完判该点是否受攻，语义与原写法一致（王被吃则原判为 false）。 */
    var kMe = kingSq(S.bd, color);
    var checked = kMe >= 0 && isAttacked(S.bd, kMe, -color);
    if (checked && ply < 30) depth++;        /* 将军延伸 */
    var kOpp = kingSq(S.bd, -color);
    var alpha0 = alpha, key = h ^ ZSEED[color];
    var ent = opts.tt.get(key), ttMove = 0;
    if (ent && ent.d >= depth) {
      if (ent.f === 0) return ent.v;
      if (ent.f === 1) { if (ent.v > alpha) alpha = ent.v; }
      else if (ent.v < beta) beta = ent.v;
      if (alpha >= beta) return ent.v;
    }
    if (ent) ttMove = ent.m;

    var moves = genLegal(S, color, kMe);
    if (!moves.length) return checked ? -MATE + ply : 0;
    if (depth <= 0) {
      if (!opts.qsExtra) return color === WHITE ? evaluate(S.bd) : -evaluate(S.bd);
      return quiesce(S, color, alpha, beta, ply, opts, ply + opts.qsExtra);
    }

    /* 空着裁剪：非将军、有强子、beta 非杀棋分 */
    if (!checked && depth >= 3 && beta < MATE - 200 && hasBigPiece(S.bd, color)) {
      var epSave = S.ep;
      S.ep = -1;
      var nv;
      try { nv = -search(S, -color, depth - 3, -beta, -beta + 1, ply + 1, opts, h); }
      finally { S.ep = epSave; }
      if (nv >= beta) return beta;
    }

    var killers = opts.killers[ply] || (opts.killers[ply] = []);
    orderMoves(S, moves, ttMove, killers, opts.history);
    var best = -INF, bestM = moves[0], u = {};
    var first = true;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], t = tOf(m);
      var quiet = !S.bd[t] && !pOf(m);
      make(S, m, u);
      /* 增量指纹：起点子搬走 + 终点子落下（升变后取 bd[t]）+ 被吃子拿掉；
         过路兵与易位随带的换位一并算进。 */
      var h2 = h ^ ZORB[fOf(m) * 13 + ZI(u.piece)] ^ ZORB[t * 13 + ZI(S.bd[t])];
      if (u.cap) h2 ^= ZORB[t * 13 + ZI(u.cap)];
      if (u.epSq >= 0) h2 ^= ZORB[u.epSq * 13 + ZI(u.epCap)];
      if (u.rf >= 0) h2 ^= ZORB[u.rf * 13 + ZI(S.bd[u.rt])] ^ ZORB[u.rt * 13 + ZI(S.bd[u.rt])];
      var gives = kOpp >= 0 && t !== kOpp && isAttacked(S.bd, kOpp, color);
      var nd = depth - 1 + (gives ? 1 : 0);
      var red = 0;
      if (!first && nd >= 3 && quiet && !gives && !checked && i >= 3) {
        red = (i >= 6 && nd >= 5) ? 2 : 1;
      }
      var v;
      if (red) {
        v = -search(S, -color, nd - red, -alpha - 1, -alpha, ply + 1, opts, h2);
        if (v > alpha) v = -search(S, -color, nd, -beta, -alpha, ply + 1, opts, h2);
      } else if (!first) {
        v = -search(S, -color, nd, -alpha - 1, -alpha, ply + 1, opts, h2);
        if (v > alpha && v < beta) v = -search(S, -color, nd, -beta, -alpha, ply + 1, opts, h2);
      } else {
        v = -search(S, -color, nd, -beta, -alpha, ply + 1, opts, h2);
      }
      unmake(S, u);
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

  function rootBest(S, color, depth, opts, prev) {
    var moves = genLegal(S, color);
    if (!moves.length) return { m: 0, v: 0 };
    orderMoves(S, moves, 0, null, opts.history);
    var win = (typeof prev === 'number') ? 45 : INF;   /* 渴望窗口：先小窗试探，失败再放大 */
    for (var guard = 0; guard < 5; guard++) {
      var alpha = (typeof prev === 'number') ? prev - win : -INF;
      var beta = (typeof prev === 'number') ? prev + win : INF;
      var best = -INF, bestM = moves[0], a = alpha, u = {};
      for (var i = 0; i < moves.length; i++) {
        make(S, moves[i], u);
        var hr = zhash(S.bd), v;
        if (i === 0) v = -search(S, -color, depth - 1, -beta, -a, 1, opts, hr);
        else {
          v = -search(S, -color, depth - 1, -a - 1, -a, 1, opts, hr);
          if (v > a && v < beta) v = -search(S, -color, depth - 1, -beta, -a, 1, opts, hr);
        }
        unmake(S, u);
        if (v > best) { best = v; bestM = moves[i]; }
        if (v > a) a = v;
      }
      if (typeof prev === 'number' && (best <= alpha || best >= beta)) {
        win *= 6;
        if (win > 3600) prev = undefined;   /* 三次不成即回到全窗口 */
        continue;
      }
      return { m: bestM, v: best };
    }
    return { m: bestM, v: best };
  }

  function newOpts(deadline) {
    return { deadline: deadline, nodeLimit: Infinity, qsExtra: 10, tt: new Map(), history: {}, killers: {} };
  }

  /* 开局全窗根着法评估：逐着列出真实分值。
     根上走 PVS 剪枝时非首选着只有上界，不能拿来比较，故须全窗另算。
     depth<=0 时只做静态评估（开局前几手无子可失，静态分已够区分优劣），代价极低。 */
  function rootScan(S, color, depth, opts) {
    var moves = genLegal(S, color);
    if (!moves.length) return null;
    orderMoves(S, moves, 0, null, opts.history);
    var list = [];
    for (var i = 0; i < moves.length; i++) {
      var u = {}, v;
      make(S, moves[i], u);
      if (depth <= 0) {
        v = color === WHITE ? evaluate(S.bd) : -evaluate(S.bd);
      } else {
        try { v = -search(S, -color, depth - 1, -INF, INF, 1, opts, zhash(S.bd)); }
        catch (e) {
          unmake(S, u);
          if (e !== TLE) throw e;
          return null;        /* 超时则宁可不随机，交给正式搜索 */
        }
      }
      unmake(S, u);
      list.push({ m: moves[i], v: v });
    }
    return list;
  }

  /* 棋风偏重：进攻＝吃子/升变，稳健＝避开早期交换，实地＝兵卒推进，
     厚势＝轻子出动。权重 ±0.3（观游/大乘 ±0.15），只在等价的前几名里换先后。 */
  function openStyleW(S, level) {
    var k = level >= 4 ? 0.15 : 0.3;
    var st = OPEN ? OPEN.style : 0;
    return function (it) {
      var m = it.m, ty = Math.abs(S.bd[fOf(m)]);
      var cap = S.bd[tOf(m)] || pOf(m);
      if (st === 1) return cap ? 1 + k : 1;
      if (st === 2) return cap ? 1 - k : 1;
      if (st === 3) return ty === P ? 1 + k : 1;
      if (st === 4) return (ty === N || ty === B) ? 1 + k : 1;
      return 1;
    };
  }
  /* 开局书：100 条真实开局主线（取自 lichess chess-openings，每条前 6~8 手，from-to 坐标，升变末位 n/b/r/q；
     白首着 e2e4 / d2d4 / c2c4 / g1f3 各 25 条，同一前缀尽量分叉） */
  var BOOK = [
    /* 1. 王兵开局（西班牙 / 意大利 / 苏格兰 / 四马 / 彼得罗夫 / 维也纳 / 王翼弃兵 / 西西里 / 法兰西 / 卡罗康 / 北欧 / 皮尔茨 / 现代 / 阿廖欣 / 尼姆佐维奇 / 圣乔治）：25 条 */
    'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 f8b4',
    'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 d2d3 d7d6',
    'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6 d7c6',
    'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1 f8c5',
    'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8e7',
    'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 f8c5',
    'e2e4 e7e5 g1f3 g8f6 b1c3 b8c6 f1b5 c6d4',
    'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4',
    'e2e4 e7e5 b1c3 b8c6 g2g3 g8f6 f1g2 f8c5',
    'e2e4 e7e5 f2f4 f8c5 g1f3 d7d6 c2c3 c8g4',
    'e2e4 c7c5 g1f3 g8f6 b1c3 d7d6 d2d4 c5d4',
    'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g7g6',
    'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 b8c6',
    'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6',
    'e2e4 c7c5 c2c3 d7d5 e4d5 d8d5 d2d4 g7g6',
    'e2e4 e7e6 d2d4 d7d5 b1c3 f8b4 e4d5 e6d5',
    'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 e4e5 f6d7',
    'e2e4 c7c6 d2d4 d7d5 b1d2 d5e4 d2e4 c8f5',
    'e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 b1c3 e7e6',
    'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 e7e5',
    'e2e4 d7d6 d2d4 g8f6 b1c3 g7g6 c1e3 c7c6',
    'e2e4 g7g6 d2d4 f8g7 b1c3 c7c6 f1c4 d7d6',
    'e2e4 g8f6 e4e5 f6d5 f1c4 d5b6 c4b3 c7c5',
    'e2e4 b8c6 d2d4 e7e5 d4e5 c6e5 f2f4 e5g6',
    'e2e4 a7a6 d2d4 b7b5 g1f3 c8b7 f1d3 e7e6',
    /* 2. 后兵开局（拒后翼弃兵 / 接受后翼弃兵 / 斯拉夫 / 半斯拉夫 / 拉戈齐 / 尼姆佐印度 / 后翼印度 / 特龙波夫斯基 / 王翼印度 / 格林菲尔德 / 卡塔兰 / 英国防御 / 现代 / 贝诺尼 / 荷兰 / 韦德 / 恩格隆德）：25 条 */
    'd2d4 d7d5 g1f3 g8f6 c2c4 e7e6 b1c3 f8e7',
    'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 e2e3 f8e7',
    'd2d4 d7d5 c2c4 c7c5 g1f3 g8f6 b1c3 e7e6',
    'd2d4 d7d5 c2c4 e7e6 b1c3 f8e7 g1f3 g8f6',
    'd2d4 d7d5 c2c4 d5c4 g1f3 g8f6 e2e3 e7e6',
    'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 g2g3 d5c4',
    'd2d4 d7d5 c2c4 c7c6 b1c3 g8f6 g1f3 e7e6',
    'd2d4 g8f6 c2c4 e7e6 g1f3 d7d5 b1c3 f8b4',
    'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 b8c6',
    'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 d1c2 e8g8',
    'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 g1f3 c7c5',
    'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6 a2a3 c8a6',
    'd2d4 g8f6 g1f3 b7b6 e2e3 c8b7 f1d3 e7e6',
    'd2d4 g8f6 c1g5 c7c5 d4d5 d8b6 b1c3',
    'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4',
    'd2d4 g8f6 g1f3 g7g6 c2c4 f8g7 b1c3 e8g8',
    'd2d4 g8f6 c2c4 g7g6 b1c3 d7d5 c4d5 f6d5',
    'd2d4 e7e6 c2c4 g8f6 g1f3 d7d5 g2g3 f8e7',
    'd2d4 e7e6 c2c4 b7b6 e2e4 c8b7 f1d3 b8c6',
    'd2d4 g7g6 c2c4 f8g7 b1c3 c7c5 d4d5 g7c3',
    'd2d4 c7c5 d4d5 d7d6 b1c3 g7g6',
    'd2d4 f7f5 g2g3 c7c6 f1g2 g7g6 g1f3 f8g7',
    'd2d4 f7f5 c2c4 e7e6 g1f3 g8f6 g2g3 c7c6',
    'd2d4 d7d6 g1f3 c8g4 c2c4 b8d7 d1b3 a8b8',
    'd2d4 e7e5 d4e5 b8c6 g1f3 d8e7 d1d5',
    /* 3. 英国式开局（对称变例 / 王翼英国 / 印英防御 / 阿金库尔 / 反贝诺尼 / 盎格鲁-斯堪的纳维亚 / 盎格鲁-斯拉夫 / 刺猬）：25 条 */
    'c2c4 c7c5 g1f3 g8f6 b1c3 b8c6 g2g3 d7d5',
    'c2c4 c7c5 e2e4 b8c6 b1c3 g7g6 g2g3 f8g7',
    'c2c4 c7c5 b1c3 b8c6 g2g3 g7g6 f1g2 f8g7',
    'c2c4 c7c5 g2g3 g7g6 f1g2 f8g7 b1c3 b8c6',
    'c2c4 c7c5 g1f3 b8c6 g2g3 g7g6 f1g2 f8g7',
    'c2c4 e7e5 b1c3 b8c6 g2g3 d7d6 f1g2 c8e6',
    'c2c4 e7e5 g2g3 g8f6 f1g2 b8c6 b1c3 f8b4',
    'c2c4 e7e5 b1c3 g8f6 g2g3 f8c5 f1g2 c7c6',
    'c2c4 e7e5 b1c3 d7d6 g2g3 c7c6',
    'c2c4 e7e5 b1c3 b8c6 g2g3 g7g6 a1b1 g8h6',
    'c2c4 g8f6 b1c3 d7d5 c4d5 f6d5 g2g3 g7g6',
    'c2c4 g8f6 g1f3 g7g6 g2g3 b7b6 f1g2 c8b7',
    'c2c4 g8f6 b1c3 g7g6 g1f3 f8g7 e2e4',
    'c2c4 g8f6 b1c3 c7c5 g2g3 d7d5 c4d5 f6d5',
    'c2c4 g8f6 g2g3 c7c6 g1f3 d7d5 b2b3 c8f5',
    'c2c4 e7e6 g1f3 d7d5 b2b3 g8f6 c1b2 f8e7',
    'c2c4 e7e6 g1f3 g8f6 g2g3 d7d5 f1g2 d5c4',
    'c2c4 e7e6 b1c3 g8f6 g1f3 b7b6 e2e4 c8b7',
    'c2c4 e7e6 g1f3 c7c5 b1c3 g8f6 g2g3 b7b6',
    'c2c4 e7e6 d2d4 c7c5 g1f3 c5d4 f3d4 g8f6',
    'c2c4 d7d5 c4d5 d8d5 b1c3 d5a5',
    'c2c4 c7c6 g1f3 d7d5 e2e3 g8f6 b1c3 b8d7',
    'c2c4 c7c6 g1f3 d7d5 g2g3 g8f6 b2b3 g7g6',
    'c2c4 f7f5 b1c3 g8f6 e2e4 f5e4 g2g4',
    'c2c4 g7g6 b1c3 f8g7 g2g3 g8f6 f1g2 e8g8',
    /* 4. 列蒂开局与王翼印度进攻（列蒂弃兵 / 盎格鲁-斯拉夫 / 后翼弃兵 / 半斯拉夫 / 后翼印度 / 王翼印度进攻 / 祖克托茨 / 现代半阿维尔巴赫）：25 条 */
    'g1f3 d7d5 b2b3 g8f6 c1b2 g7g6 c2c4 c7c6',
    'g1f3 d7d5 c2c4 e7e6 g2g3 g8f6 f1g2 f8e7',
    'g1f3 d7d5 d2d4 g8f6 c2c4 e7e6 b1c3 f8e7',
    'g1f3 d7d5 e2e3 g8f6 c2c4 c7c6 b1c3 e7e6',
    'g1f3 d7d5 e2e3 g8f6 c2c4 e7e6 b1c3 f8e7',
    'g1f3 d7d5 g2g3 c7c6 f1g2 c8g4 e1g1 b8d7',
    'g1f3 d7d5 g2g3 g7g6 f1g2 f8g7 e1g1 e7e5',
    'g1f3 d7d5 g2g3 c7c5 f1g2 g8f6 e1g1 e7e6',
    'g1f3 d7d5 c2c4 c7c6 g2g3 g8f6 f1g2 e7e6',
    'g1f3 d7d5 g2g3 c7c6 f1g2 g8f6 e1g1 c8g4',
    'g1f3 d7d5 g2g3 c8g4 f1g2 b8d7',
    'g1f3 d7d5 c2c4 c7c6 b2b3 c8f5 c1b2',
    'g1f3 d7d5 c2c4 d5c4 e2e3 c8e6',
    'g1f3 d7d5 g2g3 c7c5 f1g2 b8c6 d2d4 g8f6',
    'g1f3 g8f6 g2g3 d7d5 f1g2 c7c6 e1g1 c8f5',
    'g1f3 g8f6 g2g3 d7d5 f1g2 e7e6 e1g1 f8e7',
    'g1f3 g8f6 g2g3 g7g6 f1g2 f8g7 e1g1 e8g8',
    'g1f3 g8f6 g2g3 d7d5 f1g2 c7c6 e1g1 c8g4',
    'g1f3 g8f6 c2c4 c7c6 b2b3 d7d5 c1b2 c8f5',
    'g1f3 g8f6 g2g3 g7g6 b2b3 f8g7 c1b2 e8g8',
    'g1f3 g8f6 g2g3 d7d5 f1g2 e7e6',
    'g1f3 c7c5 c2c4 g7g6 d2d4 f8g7 e2e4 d8b6',
    'g1f3 c7c5 e2e3 g7g6 d2d4 f8g7 d4c5 d8a5',
    'g1f3 e7e6 c2c4 a7a6 b1c3 c7c5 g2g3 b7b5',
    'g1f3 g7g6 d2d4 f8g7 e2e4 d7d6 c2c4 c7c5'
  ];

  /* 棋位 → 代数坐标（引擎序 row0 为黑底线，故纵坐标 8-row） */
  function sqName(sq) { return 'abcdefgh'.charAt(sq % 8) + (8 - ((sq / 8) | 0)); }

  /* 开局书查：当前手顺与书线做前缀匹配，命中多条按本局手气 seed 取一条；
     取书里的下一手并到当前合法着法里找引擎编码，找不到/不合法即回落 0。 */
  function bookMove(S, history) {
    if (!history || history.length > 9) return 0;
    var cur = '', i, b;
    for (i = 0; i < history.length; i++) {
      cur += (i ? ' ' : '') + sqName(fOf(history[i].m)) + sqName(tOf(history[i].m));
    }
    var want = [], seen = {};
    for (b = 0; b < BOOK.length; b++) {
      var line = BOOK[b];
      if (cur && (line.charAt(cur.length) !== ' ' || line.slice(0, cur.length) !== cur)) continue;
      var next = line.split(' ')[history.length];
      if (!next || seen[next]) continue;
      seen[next] = 1;
      want.push(next);
    }
    if (!want.length) return 0;
    var moves = genLegal(S, AI_C), start = OPEN.seed % want.length;
    for (i = 0; i < want.length; i++) {
      var tok = want[(start + i) % want.length];
      var f = (8 - Number(tok.charAt(1))) * 8 + 'abcdefgh'.indexOf(tok.charAt(0));
      var t = (8 - Number(tok.charAt(3))) * 8 + 'abcdefgh'.indexOf(tok.charAt(2));
      var pr = tok.length > 4 ? ('nbrq'.indexOf(tok.charAt(4)) + 1) : 0;
      for (var k = 0; k < moves.length; k++) {
        if (fOf(moves[k]) === f && tOf(moves[k]) === t && pOf(moves[k]) === pr) return moves[k];
      }
    }
    return 0;
  }

  /* 开局手气：静态分前列的着法中随机取一。开局无子可失，静态分足以分辨优劣，
     又都属常形，随机其间既有变化又不至走出怪着。低两档取前八、观游/大乘取前四
     —— 高档的着法窗口收窄，档差仍由搜索与置换表决定。 */
  function openMove(S, level, history) {
    if (!OPEN) return 0;
    var bm = bookMove(S, history);
    if (bm) return bm;
    var list = rootScan(copyState(S), AI_C, 0, newOpts(0));
    if (!list || list.length < 2) return 0;
    list.sort(function (a, z) { return z.v - a.v; });
    var top = level >= 4 ? 4 : 8;
    if (list.length > top) list.length = top;
    return OPEN.pickWeighted(list, openStyleW(S, level)).m;
  }
  /* AI 执 AI_C：1 档吃子随机、2 档定深 2 层一次算完；3~5 级逐层加深并把控制权交还界面 */
  function computeAi(level, S, cb, stop, opening, hist) {
    EVALMODE = level <= 3 ? 0 : (level >= 5 ? 3 : 2);
    JIT = level <= 2 ? 150 : (level === 3 ? 60 : 0);
    var moves = genLegal(S, AI_C);
    if (!moves.length) { cb(null); return; }
    if (moves.length === 1) { cb(moves[0]); return; }
    /* 低两档按概率「失手」：只靠深度与评估，三档在安静局面里全是和棋
       （实测 24 局零胜负），胜负根本分不出来。失手就真送子：从「走完对手能白吃
       一子以上」的着法里随机挑一着。求索三成半、登临一成，观游/大乘绝不错着 ——
       这就是真人玩家在「简单」「普通」档能摸到的差别。 */
    /* 登临从一成半收到一成：送子是纯负能力，少送一着必然更强，
       让「登临 > 求索」在算法上定向，而不是只靠深度多一层。 */
    var BLUNDER = level <= 2 ? 0.35 : (level === 3 ? 0.10 : 0);
    if (BLUNDER && Math.random() < BLUNDER) {
      var hung = [], hungMoves = genLegal(S, AI_C);
      for (var hi = 0; hi < hungMoves.length; hi++) {
        var hu = {};
        make(S, hungMoves[hi], hu);
        var base = matScore(S.bd), loss = 0;
        var caps = genLegal(S, -AI_C);
        for (var ci = 0; ci < caps.length; ci++) {
          var cu = {};
          make(S, caps[ci], cu);
          var after = matScore(S.bd);
          unmake(S, cu);
          if (base - after > loss) loss = base - after;
        }
        unmake(S, hu);
        if (loss >= 250) hung.push(hungMoves[hi]);
      }
      if (hung.length) { cb(hung[(Math.random() * hung.length) | 0]); return; }
    }
    /* 开局前几手：按本局手气在近似等价着法中随机取一，免于千局一路 */
    if (opening && level >= 2 && !inCheck(S.bd, AI_C)) {
      var om = openMove(S, level, hist);
      if (om) { cb(om); return; }
    }
    if (level <= 1) {
      var cap = [], i;
      for (i = 0; i < moves.length; i++) {
        var t = tOf(moves[i]);
        if (S.bd[t] || pOf(moves[i])) cap.push(moves[i]);
      }
      if (cap.length && Math.random() < 0.6) { cb(cap[(Math.random() * cap.length) | 0]); return; }
      cb(moves[(Math.random() * moves.length) | 0]);
      return;
    }
    if (level === 2) {
      /* 1 层全搜 + 静态评估。国象的吃子链极长（皇后/车/象远距离吃子），
         给求索配静态搜索会把「1 层」放大成「2~3 层」，与登临打平甚至反超，
         故求索不看吃子链 —— 吃子链是登临起的能力。 */
      var qo = newOpts(Infinity);
      qo.qsExtra = 0;   /* 0 = 求索不看吃子链：只看一步 + 静态分，吃子链是登临起的能力 */
      cb(rootBest(copyState(S), AI_C, 1, qo).m);
      return;
    }

    /* 3~5 级：迭代加深 + 「层内分片」（与象棋同思路）。
       实测：只把时限翻倍（0.8→2.0→4.0s）时，三档实际都停在 5~7 层，
       相邻档差不出胜率（12 局 2:2 与 3:3，和棋过半）。故改为「先把深度上限
       拉开，再给高档足够时间」：登临封顶 3 层，观游封顶 6 层，大乘 15 层 +
       5s 预算 + 更宽的残局深度。 */
    /* 吃子链余量：登临看近处一兑（旧值 0 与「吃子链是登临起的能力」自相矛盾，
       等于登临和求索一样不看兑换链），观游看四层，大乘把整条兑换链看穿。
       这一条是 12 局 1:1、十局和棋之后加上的 —— 三档若都看穿兑换，就只剩互相
       镜像、反复成和；故登临只给 4 层，仍与求索拉开、与观游留差。 */
    var CFG = level === 3 ? { maxD: 2, startD: 2, total: 400, endMaxD: 6, endN: 8, qs: 4 }
      : (level === 4 ? { maxD: 6, startD: 2, total: 1500, endMaxD: 16, endN: 10, qs: 8 }
        : { maxD: 15, startD: 2, total: 5000, endMaxD: 30, endN: 14, qs: 16 });
    var SLICE_MS = 60;
    /* 让出一帧再续算。旧写法 setTimeout(step, 0) 每片算完立刻把下一片排进队列，
       宏任务永不落空，触摸事件与渲染帧排不上号——长考期整屏无响应。 */
    function yieldFrame(fn) { setTimeout(fn, 16); }
    var maxD = CFG.maxD;
    var startD = CFG.startD;
    var total = CFG.total;
    /* 残局增强：子力越少分支越少，观游/大乘能搜到接近到底的深度，拿到精确杀/和。 */
    var pieceCnt = 0;
    for (var pi = 0; pi < 64; pi++) if (S.bd[pi]) pieceCnt++;
    if (pieceCnt <= CFG.endN) maxD = CFG.endMaxD;
    var deadline = Date.now() + total;
    var best = moves[0], score = null, d = startD;
    var opts = newOpts(deadline);
    opts.qsExtra = CFG.qs;
    var rootS = copyState(S);        /* 原局面：超时/异常后靠它洗净工作局面 */
    var work = copyState(S);
    var st = null;
    function cleanWork() {
      work.bd = rootS.bd.slice(); work.cast = rootS.cast; work.ep = rootS.ep; work.half = rootS.half;
    }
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
        var i = st.i, m = ms[i], u = {}, v;
        make(work, m, u);
        var hr = zhash(work.bd);
        try {
          if (i === 0) v = -search(work, -AI_C, d - 1, -st.b0, -st.a, 1, iter, hr);
          else {
            v = -search(work, -AI_C, d - 1, -st.a - 1, -st.a, 1, iter, hr);
            if (v > st.a && v < st.b0) v = -search(work, -AI_C, d - 1, -st.b0, -st.a, 1, iter, hr);
          }
        } catch (e) {
          cleanWork();            /* TLE 会带着"半成品局面"往上抛，必须洗净才能续算 */
          throw e;
        }
        var jv = JIT ? v + (Math.random() * 2 - 1) * JIT : v;
        unmake(work, u);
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
            if (e !== TLE) throw e;
            if (Date.now() >= deadline) { cb(best); return; }
            return void yieldFrame(step);
          }
          if (!passDone) {
            if (Date.now() >= deadline) { cb(best); return; }
            return void yieldFrame(step);
          }
          /* 本遍算完，渴望窗口落空则放大重搜；重搜前必先让出 */
          if (typeof score === 'number' && (st.bv <= st.a0 || st.bv >= st.b0) && st.guard < 5) {
            st.win *= 6; st.guard++;
            if (st.win > 3600) score = undefined;
            if (Date.now() >= deadline) { cb(best); return; }
            rewindow();
            return void yieldFrame(step);
          }
          /* 本层定案 */
          var same = (st.bm === best);
          /* 早停：最佳着法与上层相同、分值漂移不到 60 厘兵（约 0.6 兵），
             再加深不会改主意，收手省等待。门槛按档抬：大乘至少 5 层，
             观游/登临 4 层，避免顶档在平稳局面里与观游停在同一深度。 */
          var drift = (typeof score === 'number') ? st.bv - score : Infinity;
          best = st.bm; score = st.bv;
          if (same && d >= (level >= 5 ? 5 : 4) && Math.abs(drift) <= 60) { cb(best); return; }
          /* 局面已明显分出高下且最佳着法稳定：不再加深，省时 */
          if (same && d >= 5 && Math.abs(score) >= 600) { cb(best); return; }
          if (d >= maxD || Date.now() >= deadline) { cb(best); return; }
          d++;
          st = null;
          return void yieldFrame(step);
        }
      } catch (e) {
        cb(best);       /* 兜底：任何真异常都不许让界面永久停在"AI 思考中" */
      }
    }
    step();
  }

  function copyState(S) {
    return { bd: S.bd.slice(), cast: S.cast, ep: S.ep, half: S.half };
  }

  /* ================= 界面 ================= */
  /* 子力不足判和：只剩王与至多一个轻子（马/象）时无法将死 */
  function insufficient(bd) {
    var minors = 0, i, p;
    for (i = 0; i < SQ; i++) {
      p = bd[i];
      if (!p) continue;
      var ty = Math.abs(p);
      if (ty === K) continue;
      if (ty === P || ty === R || ty === Q) return false;
      minors++;
    }
    return minors <= 1;
  }

  /* ================================================================
     以下为小游戏改写部分
     原版棋盘是 64 个 <rect> 加一堆 SVG 棋子 <g>，靠 innerHTML 整块替换；
     这里改为「状态 + 全量 Canvas 重绘」，棋子剪影沿用原版 24×24 的 path。
     ================================================================ */

  var PAD = 20, CELL = 58;
  var VW = PAD * 2 + CELL * 8;
  var VH = VW;
  var FLIP = false;   /* 执黑时棋盘旋转 180°，己方在下、面向玩家 */

  function cellX(c) { return PAD + (FLIP ? 7 - c : c) * CELL; }
  function cellY(r) { return PAD + (FLIP ? 7 - r : r) * CELL; }
  function px(c) { return cellX(c) + CELL / 2; }
  function py(r) { return cellY(r) + CELL / 2; }

  /* 极简棋子剪影（24×24 视窗，黑子实心、白子描边），逐字取自原版 */
  var PIECE_PATH = [];
  PIECE_PATH[P] = 'M12 3.2a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM7.4 11.4h9.2l-1.1 2.6 2.3 9.2H6.2l2.3-9.2z';
  PIECE_PATH[N] = 'M12 3.4c-1.6.2-2.9 1-3.9 2.3L5.6 9.9l3.1 1.2-1.9 8.3h10.4l-1.9-8.3 3.1-1.2-2.5-4.2c-1-1.3-2.3-2.1-3.9-2.3z' +
    'M10.6 5.6c1.2-.2 2.3.3 3.1 1.2l.3-1.6c-.9-.4-1.9-.4-2.8 0z';
  PIECE_PATH[B] = 'M12 3a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zM8 9.6h8c.6 1.6 1 3.2 1 4.8 0 1.9-.6 3.6-1.8 5.1H8.8C7.6 18 7 16.3 7 14.4c0-1.6.4-3.2 1-4.8z';
  PIECE_PATH[R] = 'M6.5 4h3l.9 3h5.2l.9-3h3l-1 15.4H7.5zM9.6 10.4h4.8l-.5 4.2h-3.8z';
  PIECE_PATH[Q] = 'M4 5l3 6 2.4-7L12 11l2.6-7L17 10l3-6-1.2 13.4H5.2zM6.4 16.4h11.2l-.7 2.2H7.1z';
  PIECE_PATH[K] = 'M12 3.2v4.4M9.8 5.4h4.4M7.6 8.6h8.8l-1 3.4 2 7.4H6.6l2-7.4zM6.4 17.6h11.2l-.7 2H7.1z';

  var FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  function create(o) {
    o = o || {};
    var ctx = o.ctx || {};
    var invalidate = o.invalidate || function () {};
    var level = Rank.rankOf(ctx.level);
    OPEN = Open.create();

    ME_C = (ctx.side === 'black') ? BLACK : WHITE;
    AI_C = -ME_C;
    FLIP = (ME_C === BLACK);
    var myName = ME_C === WHITE ? '白棋' : '黑棋';

    var S = newState();
    var turn = WHITE;
    var history = [];
    var lastMove = -1;
    var selected = -1;
    var legalForSel = [];
    var over = false;
    var aiBusy = false;
    var hintMove = -1;
    var hintUntil = 0;
    var timers = [];
    var gen = 0;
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
    function hasMyMove() {
      var t = turn;
      for (var i = history.length - 1; i >= 0; i--) {
        t = -t;
        if (t === ME_C) return true;
      }
      return false;
    }
    function setThinking(on) {
      aiBusy = on;
      if (ctx.thinking) ctx.thinking(on);
      invalidate();
    }

    function updateCap() {
      var sw = 0, sb = 0, i;
      for (i = 0; i < SQ; i++) {
        var p = S.bd[i];
        if (!p) continue;
        var v = VAL[Math.abs(p)];
        if (side(p) === WHITE) sw += v; else sb += v;
      }
      capText = '子力差 ' + Math.max(0, ME_C === WHITE ? sb - sw : sw - sb);
      invalidate();
    }

    function posKey(colorToMove) {
      var s = S.bd.join(',') + '|' + S.cast + '|' + S.ep + '|' + colorToMove;
      var h = 5381;
      for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) | 0;
      return h;
    }

    function doMove(m) {
      var u = {};
      make(S, m, u);
      history.push({ u: u, m: m });
      lastMove = m;
      turn = -turn;
      selected = -1;
      legalForSel = [];
      hintMove = -1;
      updateCap();
      if (ctx.tap) ctx.tap('place');
      if (ctx.vibrate) ctx.vibrate(18);
    }
    function unmove() {
      var h = history.pop();
      if (!h) return;
      unmake(S, h.u);
      turn = -turn;
      lastMove = history.length ? history[history.length - 1].m : -1;
      selected = -1;
      legalForSel = [];
      hintMove = -1;
      updateCap();
    }

    function checkEnd() {
      var key = posKey(turn);
      repKeys.push(key);
      var same = 0;
      for (var i = 0; i < repKeys.length; i++) if (repKeys[i] === key) same++;
      if (same >= 3) { finish('和棋', '三次重复局面', 'draw'); return; }
      var moves = genLegal(S, turn);
      if (!moves.length) {
        if (inCheck(S.bd, turn)) {
          if (turn === ME_C) finish('惜败 · 王座倾覆', '你无子可动', 'lose');
          else finish('胜利 · 破阵擒王', 'AI 无子可动', 'win');
        } else {
          finish('和棋 · 势均力敌', '逼和', 'draw');
        }
        return;
      }
      if (S.half >= 100) { finish('和棋 · 势均力敌', '50 回合未吃子', 'draw'); return; }
      if (insufficient(S.bd)) { finish('和棋 · 势均力敌', '子力不足', 'draw'); return; }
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
        var p = S.bd[i];
        if (!p) continue;
        var v = VAL[Math.abs(p)] || 0;
        if (side(p) === ME_C) me += v; else ai += v;
      }
      var s = (me - ai) / 900;   /* 正数表示我方占优；一后≈900 */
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

    function aiPlay() {
      if (over) return;
      setThinking(true);
      if (ctx.status) ctx.status('AI 思考中');
      /* 落子节奏：算得快才补到 tempo，长考不再额外白等 */
      var t0 = Date.now(), minWait = Math.max(60, Rank.tempo(level));
      later(function () {
        if (over) return;
        var myGen = gen;
        function land(m) {
          if (over || myGen !== gen) return;
          if (m == null) {
            setThinking(false);
            if (ctx.status) ctx.status(inCheck(S.bd, ME_C) ? '被将军 · 速作应对' : '轮到你落子 · ' + myName);
            return;
          }
          doMove(m);
          setThinking(false);
          if (ctx.status) ctx.status(inCheck(S.bd, ME_C) ? '被将军 · 速作应对' : '轮到你落子 · ' + myName);
          checkEnd();
        }
        computeAi(level, S, function (m) {
          var left = minWait - (Date.now() - t0);
          if (left > 20) { later(function () { land(m); }, left); return; }
          land(m);
        }, function () { return over || myGen !== gen; }, history.length < 10, history);
      }, 16);
    }

    function select(sq) {
      var p = S.bd[sq];
      if (!p || side(p) !== ME_C) return;
      selected = sq;
      legalForSel = [];
      var ms = genLegal(S, ME_C);
      for (var i = 0; i < ms.length; i++) if (fOf(ms[i]) === sq) legalForSel.push(ms[i]);
      hintMove = -1;
      invalidate();
    }

    function onPick(i) {
      if (over || aiBusy || turn !== ME_C) return;
      if (selected >= 0) {
        for (var k = 0; k < legalForSel.length; k++) {
          if (tOf(legalForSel[k]) === i) {
            var m = legalForSel[k];
            hintMove = -1;
            doMove(m);
            checkEnd();
            if (!over) aiPlay();
            return;
          }
        }
      }
      if (S.bd[i] && side(S.bd[i]) === ME_C) { select(i); return; }
      selected = -1;
      legalForSel = [];
      invalidate();
      if (ctx.note) ctx.note('此处不可落子', 1300);
      if (ctx.vibrate) ctx.vibrate(10);
    }

    function undo() {
      if (over || aiBusy || !history.length) return;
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
      if (over || aiBusy || !history.length) return;
      clearTimers();
      while (history.length) {
        unmove();
        if (turn === ME_C) break;
      }
      repKeys.length = savedBase + history.length + 1;
      if (ctx.save) ctx.save();
      /* 若悔至 AI 先行之处，则由 AI 重新应手，免生僵局 */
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
          if (last) showHint();
          hintDead = true;
          invalidate();
        }, '回返');
      }
    }
    function showHint() {
      if (over || aiBusy || turn !== ME_C) return;
      if (ctx.status) ctx.status('正在筹谋');
      later(function () {
        if (over || aiBusy || turn !== ME_C) return;
        /* 复制局面再搜索，限时中断亦不伤真局 */
        var work = { bd: S.bd.slice(), cast: S.cast, ep: S.ep, half: S.half };
        var m = -1;
        /* 预算 1600ms：旧值 900ms 稍有机负载即抛 TLE，提示静默失败 */
        try { var rr = rootBest(work, ME_C, 3, newOpts(Date.now() + 1600)); m = rr.m; }
        catch (e) { m = -1; }
        if (m < 0) {
          hintMove = -1;
          if (ctx.note) ctx.note('弈境无言 · 请自斟酌');
          if (ctx.status) ctx.status(inCheck(S.bd, ME_C) ? '被将军 · 速作应对' : '轮到你落子 · ' + myName);
          return;
        }
        hintMove = m;
        hintUntil = Date.now() + 5000;
        if (ctx.status) ctx.status('弈境献计 · 请自斟酌');
        invalidate();
        later(function () {
          if (over || hintMove !== m) return;
          hintMove = -1;
          invalidate();
          if (turn === ME_C && !aiBusy && ctx.status) {
            ctx.status(inCheck(S.bd, ME_C) ? '被将军 · 速作应对' : '轮到你落子 · ' + myName);
          }
        }, 5000);
      }, 30);
    }

    function newGame() {
      clearTimers();
      OPEN = Open.create();
      S = newState();
      turn = WHITE;           /* 国际象棋白先 */
      history = [];
      lastMove = -1;
      selected = -1;
      legalForSel = [];
      hintMove = -1;
      over = false;
      undoLeft = 3;
      undoDead = false;
      hintLeft = 6;
      hintDead = false;
      savedBase = 0;
      repKeys = [posKey(turn)];
      setThinking(false);
      if (typeof ctx.newGame === 'function') ctx.newGame();
      updateCap();
      if (ctx.save) ctx.save();
      if (turn === AI_C) aiPlay();
      else if (ctx.status) ctx.status('轮到你落子 · ' + myName);
    }

    function saveState() {
      var from = Math.max(0, history.length - KEEP_SNAP);
      var h = [];
      for (var i = from; i < history.length; i++) h.push({ u: history[i].u, m: history[i].m });
      return {
        n: savedBase + history.length,
        bd: S.bd.slice(),
        cast: S.cast,
        ep: S.ep,
        half: S.half,
        turn: turn === ME_C ? 1 : 0,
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
      S = { bd: st.bd.slice(), cast: st.cast | 0, ep: typeof st.ep === 'number' ? st.ep : -1, half: st.half | 0 };
      turn = st.turn ? ME_C : AI_C;
      lastMove = typeof st.last === 'number' ? st.last : -1;
      undoLeft = typeof st.u === 'number' ? st.u : 3;
      undoDead = false;
      hintLeft = typeof st.t === 'number' ? (st.t | 0) : 6;
      hintDead = false;
      savedBase = st.hb | 0;
      history = [];
      for (var i = 0; i < (st.h || []).length; i++) history.push({ u: st.h[i].u, m: st.h[i].m });
      repKeys = (st.rk && st.rk.slice) ? st.rk.slice() : [posKey(turn)];
      selected = -1; legalForSel = []; hintMove = -1;
      setThinking(false);
      updateCap();
      if (ctx.save) ctx.save();
      if (turn === AI_C) aiPlay();
      else if (inCheck(S.bd, ME_C)) { if (ctx.status) ctx.status('被将军 · 速作应对'); }
      else if (inCheck(S.bd, AI_C)) { if (ctx.status) ctx.status('将军 · 攻势已成'); }
      else if (ctx.status) ctx.status('轮到你落子 · ' + myName);
      return true;
    }

    /* ---------------- 绘制 ---------------- */

    function drawBoard(g) {
      var LIGHT = T.chessLight, DARK = T.chessDark;

      /* 木框：左上到右下渐变 + 圆角 */
      var wg = g.createLinearGradient(0, 0, VW, VH);
      wg.addColorStop(0, T.c1);
      wg.addColorStop(1, T.c2);
      g.beginPath();
      UI.roundRectPath(g, 0, 0, VW, VH, 12);
      g.fillStyle = wg;
      g.fill();

      /* 格边吸到物理像素：相邻格共用同一条对齐后的边，既不留缝也不叠色 */
      var CL = UI.crisp(g, 1);
      var r, c;
      for (r = 0; r < 8; r++) {
        for (c = 0; c < 8; c++) {
          var cx0 = CL.x(cellX(c)), cx1 = CL.x(cellX(c) + CELL);
          var cy0 = CL.y(cellY(r)), cy1 = CL.y(cellY(r) + CELL);
          g.fillStyle = ((r + c) % 2 === 0) ? LIGHT : DARK;
          g.fillRect(Math.min(cx0, cx1), Math.min(cy0, cy1), Math.abs(cx1 - cx0), Math.abs(cy1 - cy0));
        }
      }

      /* 素白／天青：方格之上、棋子之下叠一层极淡的径向内光 */
      T.sheen(g, 0, 0, VW, VH, 12, { cy: 0.44 });
      T.boardEdge(g, 0, 0, VW, VH, 12, { hi: 'rgba(255,255,255,.35)' });

      /* 棋盘外框 */
      g.strokeStyle = T.xqLine;
      g.globalAlpha = 0.65;
      var GB = UI.crisp(g, 1.4);
      g.lineWidth = GB.lw;
      g.strokeRect(GB.x(PAD), GB.y(PAD), GB.x(PAD + CELL * 8) - GB.x(PAD), GB.y(PAD + CELL * 8) - GB.y(PAD));
      g.globalAlpha = 1;

      /* 坐标：翻转执黑视角时字母与数字随之镜像 */
      g.font = '11px ' + T.SANS;
      g.fillStyle = T.xqLine;
      g.globalAlpha = 0.72;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      for (c = 0; c < 8; c++) {
        g.fillText(FILES[FLIP ? 7 - c : c], px(c), PAD + CELL * 8 + 13);
      }
      for (r = 0; r < 8; r++) {
        g.fillText(String(FLIP ? r + 1 : 8 - r), PAD - 9, py(r) + 3.5);
      }
      g.globalAlpha = 1;
      g.textAlign = 'left';
    }

    function drawPiece(g, sq) {
      var p = S.bd[sq];
      if (!p) return;
      var ty = Math.abs(p);
      var r = (sq / 8) | 0, c = sq % 8;
      var cx = px(c), cy = py(r);
      var isW = side(p) === WHITE;
      var fill = isW ? '#F8F4E9' : '#26221F';
      var d = PIECE_PATH[ty];
      if (!d) return;

      g.save();
      g.translate(cx, cy);
      g.scale(1.95, 1.95);
      g.translate(-12, -12);
      g.shadowColor = 'rgba(74,58,32,.30)';
      g.shadowBlur = 3;
      g.shadowOffsetY = 2.2;
      if (isW) {
        SP.fillStrokePath(g, d, fill, '#26221F', 1.1);
      } else {
        SP.fillPath(g, d, fill);
      }
      g.shadowColor = 'rgba(0,0,0,0)';
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      if (isW) {
        /* 白子内描一道白边，提亮轮廓（原版 SVG 的第二层 path） */
        g.globalAlpha = 0.5;
        SP.strokePath(g, d, '#FFFFFF', 0.5);
        g.globalAlpha = 1;
      }
      g.restore();
    }

    function draw(g, r) {
      box = r;
      var S2 = Math.min(r.w / VW, r.h / VH);
      var ox = r.x + (r.w - VW * S2) * 0.5;
      var oy = r.y + (r.h - VH * S2) * 0.5;

      g.save();
      g.translate(ox, oy);
      g.scale(S2, S2);

      drawBoard(g);

      var i;

      /* 末手高亮：起止两格外框 */
      if (lastMove >= 0) {
        var lf = fOf(lastMove), lt = tOf(lastMove);
        g.fillStyle = T.accent;
        g.strokeStyle = T.accent;
        g.globalAlpha = 0.16;
        g.beginPath(); UI.roundRectPath(g, cellX(lf % 8) + 3, cellY((lf / 8) | 0) + 3, CELL - 6, CELL - 6, 6); g.fill();
        g.globalAlpha = 0.42;
        g.lineWidth = 1.6;
        g.stroke();
        g.globalAlpha = 0.24;
        g.beginPath(); UI.roundRectPath(g, cellX(lt % 8) + 3, cellY((lt / 8) | 0) + 3, CELL - 6, CELL - 6, 6); g.fill();
        g.globalAlpha = 0.66;
        g.lineWidth = 2;
        g.stroke();
        g.globalAlpha = 1;
      }

      /* 被将军的王 */
      if (inCheck(S.bd, turn)) {
        var k = kingSq(S.bd, turn);
        g.fillStyle = T.accent;
        g.globalAlpha = 0.38;
        g.beginPath();
        UI.roundRectPath(g, cellX(k % 8) + 2, cellY((k / 8) | 0) + 2, CELL - 4, CELL - 4, 7);
        g.fill();
        g.globalAlpha = 1;
      }

      /* 献计着法 */
      if (hintMove >= 0 && Date.now() < hintUntil) {
        var hf = fOf(hintMove), ht = tOf(hintMove);
        g.fillStyle = T.jade;
        g.globalAlpha = 0.26;
        g.fillRect(cellX(hf % 8) + 4, cellY((hf / 8) | 0) + 4, CELL - 8, CELL - 8);
        g.globalAlpha = 0.36;
        g.fillRect(cellX(ht % 8) + 4, cellY((ht / 8) | 0) + 4, CELL - 8, CELL - 8);
        g.globalAlpha = 1;
      }

      /* 可走点：有子画圈，空点画实心点 */
      for (i = 0; i < legalForSel.length; i++) {
        var t = tOf(legalForSel[i]);
        var tr = (t / 8) | 0, tc = t % 8;
        if (S.bd[t]) {
          g.beginPath();
          g.arc(px(tc), py(tr), CELL * 0.44, 0, Math.PI * 2);
          g.strokeStyle = T.accent;
          g.lineWidth = 3.2;
          g.globalAlpha = 0.8;
          g.stroke();
        } else {
          g.beginPath();
          g.arc(px(tc), py(tr), 8, 0, Math.PI * 2);
          g.fillStyle = T.accent;
          g.globalAlpha = 0.5;
          g.fill();
        }
        g.globalAlpha = 1;
      }

      /* 棋子 */
      for (i = 0; i < SQ; i++) {
        if (!S.bd[i]) continue;
        drawPiece(g, i);
      }

      /* 选中光环 */
      if (selected >= 0) {
        g.beginPath();
        g.arc(px(selected % 8), py((selected / 8) | 0), CELL * 0.46, 0, Math.PI * 2);
        g.strokeStyle = T.accent;
        g.lineWidth = 3;
        g.globalAlpha = 0.8;
        g.stroke();
        g.globalAlpha = 1;
      }

      g.restore();
    }

    function tap(x, y) {
      if (!box) return false;
      if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) return false;
      var S2 = Math.min(box.w / VW, box.h / VH);
      var ox = box.x + (box.w - VW * S2) * 0.5;
      var oy = box.y + (box.h - VH * S2) * 0.5;
      var vx = (x - ox) / S2;
      var vy = (y - oy) / S2;
      var c = Math.floor((vx - PAD) / CELL);
      var rw = Math.floor((vy - PAD) / CELL);
      if (c < 0 || c > 7 || rw < 0 || rw > 7) return false;
      if (FLIP) { c = 7 - c; rw = 7 - rw; }
      onPick(rw * 8 + c);
      return true;
    }

    newGame();

    return {
      id: 'chess',
      cols: 8, rows: 8,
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
    id: 'chess',
    name: '国际象棋',
    cols: 8,
    rows: 8,
    vb: { w: VW, h: VH },
    sides: [
      { id: 'white', name: '执白', desc: '白方先行 · 先手为王' },
      { id: 'black', name: '执黑', desc: '黑方后行 · 后发制人' }
    ],
    create: create
  };
})();

module.exports = Game;
