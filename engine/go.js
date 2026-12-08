/* 弈境 · 围棋（小游戏 Canvas 版）
   规则、气与提子、禁入点、劫争、MCTS、中国规则数子：与 App 版 js/go.js 逐字相同
   渲染与交互：由 SVG 整块替换改为「状态 + 全量 Canvas 重绘」
   控制流（humanMove / startAI / undo / init / enterScore / finishScore / offer / save / load）逐段照搬 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const Rank = require('./rank.js');
const Respond = require('./respond.js');
const Open = require('./open.js');

const Game = (function () {
  'use strict';

  /* 主题取色：棋盘层色值随皮肤切换，渲染时取具体值（SVG 属性里不写 var()） */
  function cv(n, f) { return (n === '--vermilion' ? T.accent : n === '--board' ? T.board : n === '--board-line' ? T.boardLine : n === '--board-line-strong' ? T.boardLineStrong : n === '--stone-rim' ? T.stoneRim : n === '--gold' ? T.gold : null) || f; }

  var EMPTY = 0, BLACK = 1, WHITE = 2;
  var KOMI = 7.5;
  var VS = 600; // SVG viewBox 边长

  function fmt(n) {
    var r = Math.round(n * 10) / 10;
    return (r % 1 === 0) ? String(r) : r.toFixed(1);
  }
  function firstOf(set) { return set.values().next().value; }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  /* 小游戏有全局 rAF；自检环境没有，退回 setTimeout 以保证时序一致 */
  var raf = (typeof requestAnimationFrame === 'function')
    ? requestAnimationFrame
    : function (fn) { return setTimeout(fn, 16); };

  /* ---------- 9 路开局书：100 条 ----------
     坐标写法为「列行」两字，如 'C7'。列 A..H,J 对应内部 x=0..8（跳过 I，共 9 列），
     行 1..9 从下往上（SGF 习惯）。内部下标 pos = y*N + x，9 路时 y = 9 - 行号：
     'E5' → x=4, y=4, pos=40；'C3' → x=2, y=6, pos=56。
     每条形如 'E5 C3 G7 ...'，首手黑、黑白交替、四至八手，从空盘起逐手合法且互不相同。
     只供 9 路使用；13/19 路仍走 openTable，搜索强度与参数一概不动。 */
  var BOOK9 = [
    /* 三三占角 · 对角星位 · 天元 */
    'C7 G3 G7 C3 E5',
    'G7 C3 G3 C7 E5',
    'G3 C7 C3 G7 E5',
    'C3 G7 C7 G3 E5',
    'G7 C3 C7 G3 E5',
    /* 三三挂角 · 飞压 */
    'C7 G3 F3 G7 C6 E3',
    'G7 C3 C4 G3 F7 C5',
    'G3 C7 D7 C3 G4 E7',
    'C3 G7 G6 C7 D3 G5',
    'G7 C3 D3 C7 G6 E3',
    /* 小目守角 · 拆边 */
    'C6 G4 D7 G7 C4 F3',
    'F7 D3 G6 G3 D7 C4',
    'G4 C6 F3 C3 G6 D7',
    'D3 F7 C4 C7 F3 G6',
    'G6 C4 F7 C7 G4 D3',
    /* 星位挂角 · 夹击 */
    'C7 D7 E7 C6 D6 G3 F3',
    'G7 G6 G5 F7 F6 C3 C4',
    'G3 F3 E3 G4 F4 C7 D7',
    'C3 C4 C5 D3 D4 G7 G6',
    'G7 F7 E7 G6 F6 C3 D3',
    /* 四四对角 · 拆边 */
    'D6 F4 C4 F6 G7 C7',
    'F6 D4 D7 F4 G3 G7',
    'F4 D6 G6 D4 C3 G3',
    'D4 F6 F3 D6 C7 C3',
    'F6 D4 G4 D6 C7 G7',
    /* 三三双角 · 边星 */
    'C3 G7 C7 F3 G3 D3',
    'C7 G3 G7 C4 C3 C6',
    'G7 C3 G3 D7 C7 F7',
    'G3 C7 C3 G6 G7 G4',
    'G3 C7 G7 D3 C3 F3',
    /* 小目挂角 · 大场 */
    'C6 D7 E6 C7 F7 C4 D6 G7',
    'F7 G6 F5 G7 G4 D7 F6 G3',
    'G4 F3 E4 G3 D3 G6 F4 C3',
    'D3 C4 D5 C3 C6 F3 D4 C7',
    'G6 F7 E6 G7 D7 G4 F6 C7',
    /* 三三与四四 · 转换 */
    'C7 G3 D6 F4 C4 F6 G7 C3',
    'G7 C3 F6 D4 D7 F4 G3 C7',
    'G3 C7 F4 D6 G6 D4 C3 G7',
    'C3 G7 D4 F6 F3 D6 C7 G3',
    'G7 C3 F6 D4 G4 D6 C7 G3',
    /* 三三拆边 · 大场 */
    'C7 G3 E7 E3',
    'G7 C3 G5 C5',
    'G3 C7 E3 E7',
    'C3 G7 C5 G5',
    'G7 C3 E7 E3',
    /* 挂角夹击 · 外势 */
    'C7 D7 D6 C6 E7 G3 F3 G7',
    'G7 G6 F6 F7 G5 C3 C4 G3',
    'G3 F3 F4 G4 E3 C7 D7 C3',
    'C3 C4 D4 D3 C5 G7 G6 C7',
    'G7 F7 F6 G6 E7 C3 D3 C7',
    /* 小目对星 · 边星 */
    'D7 G3 F4 D3 C4 F7 E5 G7',
    'G6 C3 D4 C6 D7 G4 E5 G3',
    'F3 C7 D6 F7 G6 D3 E5 C3',
    'C4 G7 F6 G4 F3 C6 E5 C7',
    'F7 C3 D4 F3 G4 D7 E5 C7',
    /* 三三挂角 · 拆边 */
    'C7 E7 E3 C3',
    'G7 G5 C5 C7',
    'G3 E3 E7 G7',
    'C3 C5 G5 G3',
    'G7 E7 E3 G3',
    /* 星位连片 · 夹击 */
    'C3 D3 E3 C6 D6 G7 F7 G3',
    'C7 C6 C5 F7 F6 G3 G4 C3',
    'G7 F7 E7 G4 F4 C3 D3 C7',
    'G3 G4 G5 D3 D4 C7 C6 G7',
    'G3 F3 E3 G6 F6 C7 D7 C3',
    /* 天元 · 四角 */
    'E5 C7 G3 C3 G7 D6 F4',
    'E5 G7 C3 C7 G3 F6 D4',
    'E5 G3 C7 G7 C3 F4 D6',
    'E5 C3 G7 G3 C7 D4 F6',
    'E5 G7 C3 G3 C7 F6 D4',
    /* 小目高挂 · 转换 */
    'C6 C7 D6 E6 G3 F3 G7 D3',
    'F7 G7 F6 F5 C3 C4 G3 C6',
    'G4 G3 F4 E4 C7 D7 C3 F7',
    'D3 C3 D4 D5 G7 G6 C7 G4',
    'G6 G7 F6 E6 C3 D3 C7 F3',
    /* 三三守角 · 边星 */
    'C7 G3 C4 G7 C6 F3',
    'G7 C3 D7 G3 F7 C4',
    'G3 C7 G6 C3 G4 D7',
    'C3 G7 F3 C7 D3 G6',
    'G7 C3 G4 C7 G6 D3',
    /* 星位守角 · 拆边 */
    'C7 G3 G6 C4 C3 F3',
    'G7 C3 F3 D7 C7 C4',
    'G3 C7 C4 G6 G7 D7',
    'C3 G7 D7 F3 G3 G6',
    'G7 C3 C6 G4 G3 D3',
    /* 小目挂角 · 拆边 */
    'D7 G3 C4 C3 C6 F4',
    'G6 C3 D7 C7 F7 D4',
    'F3 C7 G6 G7 G4 D6',
    'C4 G7 F3 G3 D3 F6',
    'F7 C3 G4 G3 G6 D4',
    /* 三三夹击 · 天元 */
    'C7 E3 C3 G3 G7 E5',
    'G7 C5 C7 C3 G3 E5',
    'G3 E7 G7 C7 C3 E5',
    'C3 G5 G3 G7 C7 E5',
    'G7 E3 G3 C3 C7 E5',
    /* 四四挂角 · 守角 */
    'D6 F4 C6 D3',
    'F6 D4 F7 C6',
    'F4 D6 G4 F7',
    'D4 F6 D3 G4',
    'F6 D4 G6 F3'
  ];

  function create(o) {
    o = o || {};
    var ctx = o.ctx || {};
    var invalidate = o.invalidate || function () {};
    var level = Rank.rankOf(ctx.level);
    var capText = '';
    var box = null;

    /* 按执子选择设定双方颜色 */
    var ME_C = (ctx.side === 'white') ? WHITE : BLACK;
    var AI_C = 3 - ME_C;
    var myName = ME_C === BLACK ? '黑棋' : '白棋';

    var N = 9;                 // 路数
    var OPEN = null;           // 本局开局手气（init 时抽取）
    var moveSeq = [];          // 实际落子顺序（停一手记 -1），供 9 路开局书前缀匹配
    var bookCache = null;      // BOOK9 解析结果（pos 数组）缓存
    var board = null;          // 一维数组：0空 1黑 2白
    var history = [];          // 快照栈（含被提子恢复所需的整盘快照）
    var gameHashes = null;     // 全同型禁着（superko）局面哈希历史
    var turn = BLACK;          // 当前应手方（围棋黑先）
    var passes = 0;            // 连续 pass 数
    var lastMove = -1;
    var mode = 'play';         // play | score | over
    var aiBusy = false;
    var aiTimer = null;
    var aiGen = 0;             // AI 调度代次：悔棋/重开/离开时递增，作废未执行的调度链
    var aiPace = null;         // { t0, wait, gen }：本手的最小落子间隔，算得快才补
    var destroyed = false;
    var hintPos = -1;          // 提示落点（不落子，仅标记）
    var hintTimer = null;
    var hintBusy = false;
    var undoLeft = 3;          // 一局悔棋不过三次
    var undoDead = false;   /* 悔棋耗尽提示后锁定 */
    var hintLeft = 6;          // 一局提示不过六次，取六爻之数
    var hintDead = false;      // 提示耗尽后锁定
    var savedBase = 0;      // 存档裁掉的早期快照数（只影响悔棋栈，不影响手数统计）
    var KEEP_SNAP = 16;     // 存档只留最近若干快照：三次悔棋至多回退 6 手，16 足够
    var capMe = 0;          // 玩家提掉的对手子数（形势判断展示用）
    var capAI = 0;          // 对手提掉的玩家子数

    var scoreGroups = null;    // 数棋模式：棋块列表 [{color,stones,dead}]
    var stoneGroupIdx = null;  // pos -> scoreGroups 下标

    var margin = 0, cell = 0;

    var wrap, styleEl, ctrlBar, sizeBar, boardBox, capEl;

    /* ---------- 基础规则 ---------- */
    function hash(b) { return b.join(''); }

    function eachNb(pos, fn) {
      var x = pos % N, y = (pos / N) | 0;
      if (x > 0) fn(pos - 1);
      if (x < N - 1) fn(pos + 1);
      if (y > 0) fn(pos - N);
      if (y < N - 1) fn(pos + N);
    }

    /*  flood fill 取一块棋：{color, stones:[], libs:Set}  */
    function groupAt(b, startPos) {
      var color = b[startPos];
      var stones = [], libs = new Set();
      var seen = new Set([startPos]);
      var stack = [startPos];
      while (stack.length) {
        var p = stack.pop();
        stones.push(p);
        eachNb(p, function (q) {
          if (b[q] === EMPTY) libs.add(q);
          else if (b[q] === color && !seen.has(q)) { seen.add(q); stack.push(q); }
        });
      }
      return { color: color, stones: stones, libs: libs };
    }

    /* 尝试落子：合法返回 {board, captured:[...]}，自杀/占点返回 null（不含禁着点哈希判断） */
    function tryMove(b, pos, color) {
      if (b[pos] !== EMPTY) return null;
      var opp = 3 - color;
      var newB = null, captured = [];
      var seenE = new Set();
      eachNb(pos, function (q) {
        if (b[q] === opp && !seenE.has(q)) {
          var g = groupAt(b, q);
          for (var i = 0; i < g.stones.length; i++) seenE.add(g.stones[i]);
          if (g.libs.size === 1 && g.libs.has(pos)) {
            if (!newB) newB = b.slice();
            for (var j = 0; j < g.stones.length; j++) { newB[g.stones[j]] = EMPTY; captured.push(g.stones[j]); }
          }
        }
      });
      var base = newB || b;
      var libs = new Set();
      eachNb(pos, function (q) { if (base[q] === EMPTY) libs.add(q); });
      var seenF = new Set();
      eachNb(pos, function (q) {
        if (base[q] === color && !seenF.has(q)) {
          var g = groupAt(base, q);
          for (var i = 0; i < g.stones.length; i++) seenF.add(g.stones[i]);
          g.libs.forEach(function (l) { if (l !== pos) libs.add(l); });
        }
      });
      if (libs.size === 0) return null; // 自杀手
      var out = newB ? newB.slice() : b.slice();
      out[pos] = color;
      return { board: out, captured: captured };
    }

    function isEyeLike(b, pos, color) {
      var eye = true;
      eachNb(pos, function (q) { if (b[q] !== color) eye = false; });
      return eye;
    }

    function nearStoneDist(b, pos) {
      var x = pos % N, y = (pos / N) | 0;
      for (var d = 1; d <= 3; d++) {
        for (var dx = -d; dx <= d; dx++) {
          for (var dy = -d; dy <= d; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
            var nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
            if (b[ny * N + nx] !== EMPTY) return d;
          }
        }
      }
      return 99;
    }

    /* 先验排序权重：角 > 边 > 中腹，靠近已有子，提子加权 */
    function priorWeight(b, pos, capN) {
      var x = pos % N, y = (pos / N) | 0;
      var de = Math.min(x, y, N - 1 - x, N - 1 - y);
      var cd = Math.min(x + y, x + (N - 1 - y), (N - 1 - x) + y, (N - 1 - x) + (N - 1 - y));
      var w = Math.max(0, 18 - cd * 2.2) + Math.max(0, 9 - de * 2);
      var nd = nearStoneDist(b, pos);
      if (nd <= 3) w += 14 - nd * 4;
      w += capN * 15;
      return w;
    }

    /* 合法着法生成：剔除自杀、全同型重复与自填真眼，按先验排序；大地盘截断 */
    function genCandidates(b, color, pathHashes) {
      var res = [];
      for (var pos = 0; pos < N * N; pos++) {
        if (b[pos] !== EMPTY) continue;
        var r = tryMove(b, pos, color);
        if (!r) continue;
        /* 不往自家真眼里填子。旧版只在启发式档排眼，MCTS 各档会自填，
           落后时尤其明显：越填越死，最后被对方提光。 */
        if (r.captured.length === 0 && isEyeLike(b, pos, color)) continue;
        var h = hash(r.board);
        if (gameHashes.has(h)) continue;
        if (pathHashes && pathHashes.indexOf(h) >= 0) continue;
        res.push({ pos: pos, w: priorWeight(b, pos, r.captured.length) });
      }
      res.sort(function (a, z) { return z.w - a.w; });
      var out = res.map(function (o) { return o.pos; });
      var capC = N === 9 ? 81 : (N === 13 ? 60 : 40);
      if (out.length > capC) out.length = capC;
      return out;
    }

    /* ---------- 模拟（playout）策略 ---------- */
    /* 只看上一手附近的叫吃：救己方单气块或提掉对方单气块，O(1) 级开销 */
    function localTactical(b, last, color, koHash) {
      if (last < 0) return -1;
      var mv = -1;
      function probe(p) {
        if (mv >= 0 || p < 0 || b[p] === EMPTY) return;
        var g = groupAt(b, p);
        if (g.libs.size !== 1) return;
        var lib = firstOf(g.libs);
        var r = tryMove(b, lib, color);
        if (!r) return;
        if (hash(r.board) === koHash) return;
        mv = lib;
      }
      probe(last);
      eachNb(last, probe);
      return mv;
    }

    function randomPlayoutMove(b, color, koHash) {
      var t, pos, r;
      for (t = 0; t < 25; t++) {
        pos = (Math.random() * N * N) | 0;
        if (b[pos] !== EMPTY) continue;
        if (isEyeLike(b, pos, color)) continue; // 不自填真眼
        r = tryMove(b, pos, color);
        if (!r) continue;
        if (hash(r.board) === koHash) continue;
        return pos;
      }
      var empt = [];
      for (pos = 0; pos < N * N; pos++) if (b[pos] === EMPTY) empt.push(pos);
      for (t = empt.length - 1; t > 0; t--) {
        var j = (Math.random() * (t + 1)) | 0;
        var tmp = empt[t]; empt[t] = empt[j]; empt[j] = tmp;
      }
      for (t = 0; t < empt.length; t++) {
        pos = empt[t];
        if (isEyeLike(b, pos, color)) continue;
        r = tryMove(b, pos, color);
        if (!r) continue;
        if (hash(r.board) === koHash) continue;
        return pos;
      }
      return -1;
    }

    /* 终局粗算：子空皆属活棋，空域只邻单方则归之，白加贴目 */
    function playoutWinner(b) {
      var bs = 0, ws = 0;
      var seen = new Set();
      for (var p = 0; p < N * N; p++) {
        if (b[p] === BLACK) { bs++; continue; }
        if (b[p] === WHITE) { ws++; continue; }
        if (seen.has(p)) continue;
        var region = [], border = 0, stack = [p];
        seen.add(p);
        while (stack.length) {
          var q = stack.pop();
          region.push(q);
          eachNb(q, function (z) {
            if (b[z] === EMPTY) { if (!seen.has(z)) { seen.add(z); stack.push(z); } }
            else border |= b[z];
          });
        }
        if (border === BLACK) bs += region.length;
        else if (border === WHITE) ws += region.length;
      }
      ws += KOMI;
      return bs > ws ? BLACK : (ws > bs ? WHITE : 0);
    }

    function playout(b, toMove) {
      var color = toMove, ps = 0;
      var prevHash = null;
      var last = -1;
      var maxM = 2 * N * N;
      for (var m = 0; m < maxM; m++) {
        var mv = -1;
        if (Math.random() < 0.85 && last >= 0) mv = localTactical(b, last, color, prevHash);
        if (mv < 0) mv = randomPlayoutMove(b, color, prevHash);
        if (mv < 0) {
          ps++;
          if (ps >= 2) break;
        } else {
          ps = 0;
          var r = tryMove(b, mv, color);
          if (!r) { ps++; if (ps >= 2) break; continue; }
          prevHash = hash(b);
          b = r.board;
          last = mv;
        }
        color = 3 - color;
      }
      return playoutWinner(b);
    }

    /* ---------- MCTS (UCT) ---------- */
    function newNode(move, toMove, parent) {
      return { move: move, toMove: toMove, parent: parent, children: [], visits: 0, wins: 0, untried: null };
    }

    function uctSelect(node) {
      var best = null, bv = -1;
      var ln = Math.log(node.visits || 1);
      for (var i = 0; i < node.children.length; i++) {
        var c = node.children[i];
        if (c.visits === 0) return c;
        var v = c.wins / c.visits + Math.SQRT2 * Math.sqrt(ln / c.visits);
        if (v > bv) { bv = v; best = c; }
      }
      return best;
    }

    function runSim(root) {
      var node = root, b = board.slice(), toMove = root.toMove, path = [];
      /* 选择 */
      while (true) {
        if (node.untried === null) node.untried = genCandidates(b, toMove, path);
        if (node.untried.length > 0 || node.children.length === 0) break;
        node = uctSelect(node);
        var r0 = tryMove(b, node.move, toMove);
        b = r0.board;
        path.push(hash(b));
        toMove = 3 - toMove;
      }
      /* 扩展 */
      if (node.untried.length > 0) {
        var mv = node.untried.shift();
        var r1 = tryMove(b, mv, toMove);
        if (r1) {
          b = r1.board;
          var child = newNode(mv, 3 - toMove, node);
          node.children.push(child);
          node = child;
          toMove = 3 - toMove;
        }
      }
      /* 模拟 + 回传（wins 记给"刚落子的一方"） */
      var winner = playout(b, toMove);
      while (node) {
        node.visits++;
        if (winner === 3 - node.toMove) node.wins++;
        node = node.parent;
      }
    }

    /* 分片搜索：每片最多占用约 12ms 主线程，片与片之间让出，界面动画与点击不被冻住。
       强度＝「目标模拟数」与「时间上限」两个闸门里先到的那个，两者都随档递增。
       旧版只写名义模拟数、靠固定时限兜底：9 路上 7000 / 15000 次在 3.5s / 4.5s 里
       分别只跑出 1720 / 1494 次（兑现率 25% / 10%），「大乘」反而略弱于「观游」。
       现在模拟数按路数折算（9 路不折、13 路 ÷3、19 路 ÷8），时间上限单列递增，
       高档跑满也好、撞闸也好，实际算力都严格比低档多。 */
    function mctsThink(done, color, capMs) {
      var c0 = color || AI_C;
      /* 五档的模拟数 / 时间闸门。入微走启发式、不进 MCTS，故 1 档两位留空。
         求索起每档模拟数与时限约翻倍（400/900、900/2000、1800/4000、3600/7500），
         div 按路数折算（9 路不折、13 路 ÷3、19 路 ÷8）。 */
      /* 实测教训：原先给大乘加「全盘战术 playout」，每次模拟都 O(N²) 扫盘，
         同 5s 里的模拟数反而比观游更少，9 路 4 局 3:1 倒挂。故各档同一套
         playout 策略，档差只落在「模拟数 / 时限」与「选点果断度」上。 */
      var SIMS = [0, 0, 400, 900, 1800, 3600];
      var CAPS = [0, 0, 900, 2000, 4000, 7500];
      var simsTarget = SIMS[level] || SIMS[2];
      var div = N === 9 ? 1 : (N === 13 ? 3 : 8);
      var sims = Math.max(60, Math.round(simsTarget / div));
      var cap = capMs || (CAPS[level] || CAPS[2]);
      var root = newNode(-1, c0, null);
      /* 根节点战术先验：把「能提三子以上」和「能救自己单气块」的着法先入树。
         500 次模拟下，提 4 子只值 4/81≈5% 的地，噪声足以把它埋掉 ——
         旧版求索在「白四子仅一气，该提」题上 0/12，就是这个原因。
         先验胜率 0.5、访问 3：只让它被优先复核，真不好会被后续模拟证伪。 */
      (function seedRoot() {
        var cs = genCandidates(board, c0, null);
        var keep = [], atariLibs = new Set(), seen = new Set();
        for (var p = 0; p < N * N; p++) {
          if (board[p] !== c0 || seen.has(p)) continue;
          var g = groupAt(board, p);
          for (var i = 0; i < g.stones.length; i++) seen.add(g.stones[i]);
          if (g.libs.size === 1) atariLibs.add(firstOf(g.libs));
        }
        for (var k = 0; k < cs.length; k++) {
          var pos = cs[k], r = tryMove(board, pos, c0);
          var strong = r && (r.captured.length >= 3 ||
            (atariLibs.has(pos) && r.captured.length === 0));
          if (!strong) { keep.push(pos); continue; }
          var ch = newNode(pos, 3 - c0, root);
          ch.visits = 3;
          ch.wins = 1.5;
          root.children.push(ch);
        }
        root.untried = keep;
      })();
      var t0 = Date.now(), i = 0, token = aiGen;
      function finish() {
        if (root.children.length === 0) { done({ move: -1, winrate: 0 }); return; }
        var best = root.children[0], k;
        for (k = 1; k < root.children.length; k++) {
          if (root.children[k].visits > best.visits) best = root.children[k];
        }
        /* 访问数相近的前几支随机取一，免于同一局面总落同一点。
           档越高越不靠这份随机：入微/求索留变化，观游几乎只认首选，大乘直接取首选。 */
        var near = level >= 5 ? 1 : (level === 4 ? 0.97 : (level === 3 ? 0.9 : 0.85));
        var top = [];
        if (best.visits > 0) {
          for (k = 0; k < root.children.length; k++) {
            if (root.children[k].visits >= best.visits * near) top.push(root.children[k]);
          }
        }
        var ch = top.length ? top[(Math.random() * top.length) | 0] : best;
        done({ move: ch.move, winrate: ch.visits ? ch.wins / ch.visits : 0, visits: ch.visits });
      }
      function slice() {
        if (destroyed || token !== aiGen) return;
        var ok = true;
        /* 兜底：模拟途中抛任何异常都必须照常收官并回调 done。
           围棋是全工程唯一没有 try/catch 的棋种，一旦异常逸出，
           AI 永不落子、界面永久停在"AI 思考中"。 */
        try {
          var sliceEnd = Date.now() + 12;
          while (i < sims) {
            runSim(root);
            i++;
            if ((i & 3) === 0 && Date.now() > sliceEnd) break;
          }
        } catch (e) { ok = false; }
        if (!ok || Date.now() - t0 > cap) i = sims;   /* 出错即用已算结果收官 */
        /* 让出一帧再续算：setTimeout(slice, 0) 会让宏任务永不落空，
           触摸事件与渲染帧排不上号，长考期整屏无响应。模拟次数是定值，
           多等一帧只拉长总时长（约 0.2→0.4s），不损失棋力。 */
        if (i < sims) { aiTimer = setTimeout(slice, 16); return; }
        aiTimer = null;
        try { finish(); } catch (e2) { /* 连 done 都兜不住时也不能让界面卡死 */ }
      }
      slice();
    }

    /* ---------- L1 入微：启发式新手 ---------- */
    function nearCornerStar(pos) {
      var x = pos % N, y = (pos / N) | 0;
      var s = N === 9 ? 2 : 3, t = N - 1 - s;
      var pts = [[s, s], [s, t], [t, s], [t, t]];
      for (var i = 0; i < 4; i++) {
        if (Math.abs(x - pts[i][0]) + Math.abs(y - pts[i][1]) <= 2) return true;
      }
      return false;
    }

    function heuristicMove(color) {
      color = color || AI_C;
      var seen = new Set(), ownAtariLibs = new Set();
      for (var p = 0; p < N * N; p++) {
        if (board[p] === EMPTY || seen.has(p)) continue;
        var g = groupAt(board, p);
        for (var i = 0; i < g.stones.length; i++) seen.add(g.stones[i]);
        if (g.color === color && g.libs.size === 1) ownAtariLibs.add(firstOf(g.libs));
      }
      var all = [], caps = [], saves = [], corners = [], plain = [];
      for (var pos = 0; pos < N * N; pos++) {
        if (board[pos] !== EMPTY) continue;
        var r = tryMove(board, pos, color);
        if (!r) continue;
        if (gameHashes.has(hash(r.board))) continue;
        if (isEyeLike(board, pos, color) && r.captured.length === 0) continue;
        all.push(pos);
        if (r.captured.length > 0) caps.push({ pos: pos, n: r.captured.length });
        else if (ownAtariLibs.has(pos)) saves.push(pos);
        else if (nearCornerStar(pos)) corners.push(pos);
        else plain.push(pos);
      }
      if (all.length === 0) return -1;
      if (Math.random() < 0.2) return pick(all);
      if (caps.length) { caps.sort(function (a, z) { return z.n - a.n; }); return caps[0].pos; }
      if (saves.length) return pick(saves);
      if (corners.length) return pick(corners);
      return plain.length ? pick(plain) : pick(all);
    }

    /* ---------- 对局流程 ---------- */
    function snapshot() {
      return {
        board: board.slice(),
        turn: turn,
        passes: passes,
        lastMove: lastMove,
        hashes: new Set(gameHashes),
        capMe: capMe,
        capAI: capAI
      };
    }
    function restore(s) {
      board = s.board;
      turn = s.turn;
      passes = s.passes;
      lastMove = s.lastMove;
      gameHashes = s.hashes;
      capMe = s.capMe || 0;
      capAI = s.capAI || 0;
    }

    function humanMove(pos) {
      var r = tryMove(board, pos, ME_C);
      if (!r) { ctx.note('此处不可落子', 1300); ctx.vibrate(10); return; }
      var h = hash(r.board);
      if (gameHashes.has(h)) { ctx.note('打劫未消 · 此处禁着', 1300); ctx.vibrate(10); return; } // 禁着点 / 打劫
      history.push(snapshot());
      board = r.board;
      moveSeq.push(pos);
      capMe += r.captured.length;
      gameHashes.add(h);
      lastMove = pos;
      passes = 0;
      turn = AI_C;
      clearHint();
      updateCap();
      render();
      ctx.tap('place');
      ctx.vibrate(18);
      startAI();
    }

    function playerPass() {
      if (mode !== 'play' || turn !== ME_C || aiBusy) return;
      history.push(snapshot());
      moveSeq.push(-1);          /* 停一手打断手序，后续不再查书 */
      passes++;
      lastMove = -1;
      if (passes >= 2) { enterScore(); return; }
      turn = AI_C;
      clearHint();
      updateCap();
      render();
      ctx.save();
      startAI();
    }

    function startAI() {
      clearHint();
      aiBusy = true;
      ctx.thinking(true);
      ctx.status('AI 思考中');
      renderCtrl();
      var gen = ++aiGen, fired = false;
      /* 落子节奏：低档位留出呼吸时间，高档位加快但仍晚于玩家一手 */
      var wait = Rank.tempo(level);
      aiPace = { t0: Date.now(), wait: wait, gen: gen };
      function go() {
        if (fired || destroyed || gen !== aiGen) return;
        fired = true;
        aiTimer = null;
        if (mode !== 'play') { endAI(); return; }
        aiMove();
      }
      /* 先确保玩家刚落下的棋子已绘制上屏，再开始分片搜索；等待时长取新梯度，不再叠加 420 下限 */
      aiTimer = setTimeout(go, Math.max(32, wait));      /* 兜底：页面被节流时 rAF 不触发 */
      raf(function () {
        if (fired || destroyed || gen !== aiGen) return;
        raf(function () {
          if (fired || destroyed || gen !== aiGen) return;
          clearTimeout(aiTimer);
          aiTimer = setTimeout(go, 32);            /* 只留一帧，节奏统一由 applyAiMove 补足 */
        });
      });    }

    /* 100 套开局落点：星位、三三、小目、边星与中腹，按路数缩放；
       21 个基础点各自再取八邻，去重后 13/19 路凑满 100 个互不相同的点，
       9 路去重后正好是内圈 7×7 的全部 49 点。
       旧表把 21 点重复三遍再截 50，抽到的号只有 21 种落点。 */
    function openTable() {
      var s = N === 9 ? 2 : 3, t = N - 1 - s, mid = (N - 1) >> 1;
      var base = [
        [s, s], [s, t], [t, s], [t, t],
        [s, mid], [mid, s], [t, mid], [mid, t],
        [mid, mid],
        [s + 1, s + 1], [s + 1, t - 1], [t - 1, s + 1], [t - 1, t - 1],
        [s + 2, s], [s, s + 2], [t - 2, s], [s, t - 2],
        [t - 2, t], [t, t - 2], [s + 2, t], [t, s + 2]
      ];
      var OFF = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1],
                 [1, 1], [-1, -1], [1, -1], [-1, 1]];
      var out = [], seen = {}, k, i;
      for (k = 0; k < OFF.length && out.length < 100; k++) {
        for (i = 0; i < base.length && out.length < 100; i++) {
          var x = base[i][0] + OFF[k][0], y = base[i][1] + OFF[k][1];
          if (x < 1 || y < 1 || x > N - 2 || y > N - 2) continue;   /* 留一路，不贴边 */
          var key = x + ',' + y;
          if (seen[key]) continue;
          seen[key] = 1;
          out.push([x, y]);
        }
      }
      return out;
    }
    function boardEmpty() {
      for (var i = 0; i < N * N; i++) if (board[i] !== EMPTY) return false;
      return true;
    }
    /* 空枰首手：按本局手气取一套开局落点；棋风为「实地/厚势」时按离中宫的远近加权
       —— 实地偏角、厚势偏中腹，幅度只到 ±0.5，仍在开局常形之内。 */
    function openPoint() {
      if (!OPEN) return -1;
      var tbl = openTable(), pt, st = OPEN.style;
      if (st === 3 || st === 4) {
        var c = (N - 1) / 2;
        pt = OPEN.pickWeighted(tbl, function (p) {
          var d = (Math.abs(p[0] - c) + Math.abs(p[1] - c)) / (N - 1);
          return st === 3 ? 1 + 0.5 * d : 1 + 0.5 * (1 - d);
        });
      } else {
        pt = tbl[(OPEN.seed - 1) % tbl.length];
      }
      if (!pt) return -1;
      var x = pt[0], y = pt[1];
      if (x < 0 || y < 0 || x >= N || y >= N) return -1;
      var pos = y * N + x;
      if (board[pos] !== EMPTY) return -1;
      var r = tryMove(board, pos, AI_C);
      if (!r || gameHashes.has(hash(r.board))) return -1;
      return pos;
    }

    /* 解析书线：'C7' → x=2, y=2，pos = y*9+x（书只用于 9 路，故按 9 换算） */
    function bookParse() {
      if (bookCache) return bookCache;
      var cols = 'ABCDEFGHJ', out = [];
      for (var i = 0; i < BOOK9.length; i++) {
        var toks = BOOK9[i].split(/\s+/), line = [], ok = true;
        for (var j = 0; j < toks.length; j++) {
          var tk = toks[j], x = cols.indexOf(tk.charAt(0)), r = +tk.slice(1);
          if (x < 0 || x > 8 || !(r >= 1 && r <= 9)) { ok = false; break; }
          line.push((9 - r) * 9 + x);
        }
        if (ok && line.length) out.push(line);
      }
      bookCache = out;
      return out;
    }

    /* 9 路开局书查表：按实际手序做前缀匹配，命中多条按本局 OPEN.seed 取一条，
       返回书中的下一手；不合、越界或任何异常一律返回 -1，由原逻辑接管。
       仅 9 路、仅前 8 手、仅 AI 应手时启用；13/19 路与存档续弈不查。 */
    function bookMove() {
      if (N !== 9 || !OPEN || mode !== 'play' || turn !== AI_C) return -1;
      if (moveSeq.length >= 8) return -1;                 /* 只在前 8 手内生效 */
      if (moveSeq.length !== totalMoves()) return -1;     /* 手序不全（存档续弈/悔棋）不猜 */
      var m = moveSeq.length;
      /* 书线首手黑、黑白交替：轮到 AI 时的应手颜色必须与手数奇偶一致 */
      if ((m % 2 === 0) !== (AI_C === BLACK)) return -1;
      var lines = bookParse();
      if (!lines.length) return -1;
      var cands = [], i, k;
      for (i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (line.length <= m) continue;
        var b = new Array(N * N).fill(EMPTY), ok = true;
        for (k = 0; k < m; k++) {
          if (moveSeq[k] !== line[k]) { ok = false; break; }
          var rr = tryMove(b, line[k], k % 2 === 0 ? BLACK : WHITE);
          if (!rr) { ok = false; break; }
          b = rr.board;
        }
        if (!ok) continue;
        if (hash(b) !== hash(board)) continue;            /* 盘面须与书线前 m 手完全一致 */
        cands.push(i);
      }
      if (!cands.length) return -1;
      var sd = OPEN.seed > 0 ? OPEN.seed : 1;
      var idx = cands[(sd - 1) % cands.length];
      var next = lines[idx][m];
      if (typeof next !== 'number' || next < 0 || next >= N * N) return -1;
      var res = tryMove(board, next, AI_C);
      if (!res || gameHashes.has(hash(res.board))) return -1;
      return next;
    }

    /* 能提三子以上、且提后自身气数 ≥ 2 的着法。MCTS 的 playout 是近似随机的，
       4 颗子只值 4/81≈5% 的地，噪声足以把它埋掉 —— 旧版求索/登临在
       「白四子仅一气，该提」的题上是 0/12。这类收益是确定的，搜索前先拿走。 */
    function bigCapture() {
      var cs = genCandidates(board, AI_C, null), best = -1, bestN = 2;
      for (var i = 0; i < cs.length; i++) {
        var r = tryMove(board, cs[i], AI_C);
        if (!r || r.captured.length < 3) continue;
        var g = groupAt(r.board, cs[i]);
        if (g.libs.size < 2) continue;          /* 提完即被反提，不做 */
        if (r.captured.length > bestN) { bestN = r.captured.length; best = cs[i]; }
      }
      return best;
    }

    function aiMove() {
      /* 9 路开局书：先按手序前缀匹配，命中即照谱应手；任何异常无声回落到原逻辑。
         首手（空盘）也走这条路径：空手序会匹配全部书线，由 OPEN.seed 选一条。 */
      var bm = -1;
      try { bm = bookMove(); } catch (e) { bm = -1; }
      if (bm >= 0) { applyAiMove(bm); return; }
      /* 开局首手：50 套落点随机一套，免于千局同形 */
      if (boardEmpty()) {
        var op = openPoint();
        if (op >= 0) { applyAiMove(op); return; }
      }
      if (totalMoves() > N * N * 1.5) { aiPass(); return; }  // 手数过多，判定无好棋
      if (level === 1) {
        var mv = heuristicMove(AI_C);
        if (mv < 0) { aiPass(); return; }
        applyAiMove(mv);
        return;
      }
      /* 求索及以上：大块可提就先提（留一成随机，免得每局一模一样的吃法） */
      var big = -1;
      try { big = bigCapture(); } catch (e) { big = -1; }
      if (big >= 0 && Math.random() < 0.88) { applyAiMove(big); return; }
      var token = aiGen;
      mctsThink(function (res) {
        if (destroyed || token !== aiGen || mode !== 'play') return;
        /* 旧版「胜率 < 0.15 即停一手」是每手独立判的：一旦落后就每手都判停，
           对手一路提子，实战出现过 0 : 88.5 的盘面，等于摆烂。
           现在只在「算不出着法」或「几乎没访问到任何分支」时停 —— 落后也照下，
           输了是棋力问题，不是规则问题。 */
        if (res.move < 0) { aiPass(); return; }
        applyAiMove(res.move);
      });
    }

    function aiPass() {
      history.push(snapshot());
      moveSeq.push(-1);          /* 停一手打断手序，后续不再查书 */
      passes++;
      lastMove = -1;
      turn = ME_C;
      render();
      endAI();
      ctx.save();
      if (passes >= 2) { enterScore(); return; }
      ctx.status('AI 停一手 · 轮到你落子');
    }

    function applyAiMove(mv) {
      /* 补足式节奏：搜索若已超过最小间隔就立刻落子，没算够才补差额。
         延迟期间若悔棋/重开/离开，按代次作废这一手。 */
      if (aiPace) {
        var left = aiPace.wait - (Date.now() - aiPace.t0);
        if (left > 20) {
          var myGen = aiPace.gen;
          setTimeout(function () {
            if (destroyed || myGen !== aiGen || mode !== 'play') return;
            applyAiMove(mv);
          }, left);
          return;
        }
      }
      var r = tryMove(board, mv, AI_C);
      if (!r) { aiPass(); return; }
      history.push(snapshot());
      board = r.board;
      moveSeq.push(mv);
      capAI += r.captured.length;
      gameHashes.add(hash(board));
      lastMove = mv;
      passes = 0;
      turn = ME_C;
      updateCap();
      render(true);
      ctx.tap('place');
      ctx.vibrate(18);
      endAI();
      ctx.status('轮到你落子 · ' + myName);
    }

    /* AI 交还手数：此刻才收起思考指示 */
    function endAI() {
      aiBusy = false;
      ctx.thinking(false);
      renderCtrl();
    }

    /* 是否存有可悔的我方着法（执白未落子时只有 AI 的起手快照） */
    function hasMySnap() {
      for (var i = history.length - 1; i >= 0; i--) {
        if (history[i].turn === ME_C) return true;
      }
      return false;
    }

    function undo() {
      if (mode !== 'play' || !hasMySnap()) return;
      if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
      aiGen++;
      if (aiBusy) { aiBusy = false; ctx.thinking(false); }
      while (history.length) {
        var s = history.pop();
        var wasMine = s.turn === ME_C;
        restore(s);
        if (wasMine) break;
      }
      if (moveSeq.length > history.length) moveSeq.length = history.length;
      clearHint();
      updateCap();
      render();
      renderCtrl();
      ctx.save();
      /* 悔至 AI 应手处则由其续行，免生僵局 */
      if (turn === AI_C) startAI();
      else ctx.status('轮到你落子 · ' + myName);
    }

    /* ---------- 数棋流程 ---------- */
    function touchesOnly(b, pos, color) {
      var found = false, ok = true;
      eachNb(pos, function (q) {
        if (b[q] !== EMPTY) {
          found = true;
          if (b[q] !== color) ok = false;
        }
      });
      return found && ok;
    }

    function computeScoreGroups() {
      scoreGroups = [];
      stoneGroupIdx = new Array(N * N).fill(-1);
      var seen = new Set();
      for (var p = 0; p < N * N; p++) {
        if (board[p] === EMPTY || seen.has(p)) continue;
        var g = groupAt(board, p);
        for (var i = 0; i < g.stones.length; i++) seen.add(g.stones[i]);
        var dead = false;
        if (g.libs.size > 0) {
          dead = true;
          var it = g.libs.values();
          for (var s = it.next(); !s.done; s = it.next()) {
            if (!touchesOnly(board, s.value, 3 - g.color)) { dead = false; break; }
          }
        }
        var idx = scoreGroups.length;
        scoreGroups.push({ color: g.color, stones: g.stones, dead: dead });
        for (var k = 0; k < g.stones.length; k++) stoneGroupIdx[g.stones[k]] = idx;
      }
    }

    function enterScore() {
      mode = 'score';
      turn = 0;
      clearHint();
      computeScoreGroups();
      renderCtrl();
      render();
      ctx.status('对局已终 · 点棋块标死子后「完成数棋」');
      /* 连续两次停一手即终局：明确告知已下完，进入数棋 */
      if (ctx.note) ctx.note('双方连续停一手 · 对局已终，进入数棋', 2500);
      /* 已下完但胜负未定：先完成数子，期间不许离场、不许发起礼数 */
      if (ctx.lockLeave) ctx.lockLeave(true, '正在数棋 · 请先点「完成数棋」定胜负。');
      if (ctx.lockOffer) ctx.lockOffer(true);
    }

    function toggleDead(pos) {
      if (!stoneGroupIdx) return;
      var idx = stoneGroupIdx[pos];
      if (idx < 0) return;
      scoreGroups[idx].dead = !scoreGroups[idx].dead;
      render();
    }

    function finishScore() {
      var eff = board.slice();
      for (var i = 0; i < scoreGroups.length; i++) {
        if (scoreGroups[i].dead) {
          for (var j = 0; j < scoreGroups[i].stones.length; j++) eff[scoreGroups[i].stones[j]] = EMPTY;
        }
      }
      var bs = 0, ws = 0, bterr = 0, wterr = 0;
      var seen = new Set();
      for (var p = 0; p < N * N; p++) {
        if (eff[p] === BLACK) { bs++; continue; }
        if (eff[p] === WHITE) { ws++; continue; }
        if (seen.has(p)) continue;
        var region = [], border = 0, stack = [p];
        seen.add(p);
        while (stack.length) {
          var q = stack.pop();
          region.push(q);
          eachNb(q, function (z) {
            if (eff[z] === EMPTY) { if (!seen.has(z)) { seen.add(z); stack.push(z); } }
            else border |= eff[z];
          });
        }
        if (border === BLACK) bterr += region.length;
        else if (border === WHITE) wterr += region.length;
      }
      var blackScore = bs + bterr;
      var whiteScore = ws + wterr + KOMI;
      var diff = Math.round((blackScore - whiteScore) * 10) / 10;
      var myDiff = ME_C === BLACK ? diff : -diff;
      var title, result;
      if (Math.abs(diff) < 1e-9) { title = '和棋 · 势均力敌'; result = 'draw'; }
      else if (myDiff > 0) { title = '胜利 · 领先 ' + fmt(myDiff) + ' 子'; result = 'win'; }
      else { title = '惜败 · 落后 ' + fmt(-myDiff) + ' 子'; result = 'lose'; }
      var sub = '黑 ' + fmt(blackScore) + ' · 白 ' + fmt(whiteScore) + '（含贴目' + KOMI + '）';
      mode = 'over';
      if (ctx.lockLeave) ctx.lockLeave(false);
      if (ctx.lockOffer) ctx.lockOffer(false);
      renderCtrl();
      render();
      ctx.status(title);
      ctx.gameOver(title, sub, result);
      if (result === 'win') { ctx.tap('win'); ctx.vibrate([34, 46, 34]); }
      else if (result === 'lose') { ctx.tap('lose'); ctx.vibrate(70); }
      else { ctx.tap('lose'); ctx.vibrate(40); }
    }

    /* ---------- 形势判断（中盘估目） ---------- */
    /* 空域只邻单方、且至少两子围合才算其地：开局孤子围不住整片空，
       邻双方视为未定型，皆不计，避免开局估算失真。此为估算，
       供玩家在长局中随时了解进退；终局胜负仍以「完成数棋」的数子为准。 */
    function estimateTerritory() {
      var bs = 0, ws = 0, bterr = 0, wterr = 0;
      var seen = new Set();
      for (var p = 0; p < N * N; p++) {
        if (board[p] === BLACK) { bs++; continue; }
        if (board[p] === WHITE) { ws++; continue; }
        if (seen.has(p)) continue;
        var region = [], stack = [p];
        var bAdj = new Set(), wAdj = new Set();
        seen.add(p);
        while (stack.length) {
          var q = stack.pop();
          region.push(q);
          eachNb(q, function (z) {
            if (board[z] === EMPTY) { if (!seen.has(z)) { seen.add(z); stack.push(z); } }
            else if (board[z] === BLACK) bAdj.add(z);
            else wAdj.add(z);
          });
        }
        if (wAdj.size === 0 && bAdj.size >= 2) bterr += region.length;
        else if (bAdj.size === 0 && wAdj.size >= 2) wterr += region.length;
      }
      return { black: bs + bterr, white: ws + wterr + KOMI };
    }

    function showAnalysis() {
      if (mode === 'score') return;   /* 数棋中点「形势」会与数子浮层打架，其余（含终局）皆可 */
      var n = totalMoves();
      var t = estimateTerritory();
      var myScore = ME_C === BLACK ? t.black : t.white;
      var aiScore = ME_C === BLACK ? t.white : t.black;
      var diff = Math.round((myScore - aiScore) * 10) / 10;
      var a = Math.abs(diff);
      /* 结论三态：你领先（玉绿）/ 对手领先（朱红）/ 均势（副墨） */
      var whoTxt, tagTxt, tone;
      if (a < 1) { whoTxt = '均 势'; tagTxt = '难分轩轾'; tone = 'even'; }
      else {
        whoTxt = diff > 0 ? '你 领 先' : '对 手 领 先';
        tagTxt = a >= 15 ? '大 优' : (a >= 5 ? '占 优' : '略 优');
        tone = diff > 0 ? 'me' : 'ai';
      }
      /* 目差条：你 vs 对手的目数占比 */
      var total = myScore + aiScore;
      var mePct = total > 0 ? (myScore / total * 100) : 50;
      var meCls, aiCls;   /* 目差条：领先方红、落后方绿（好=朱红、差=玉绿） */
      if (a < 1) { meCls = 'even'; aiCls = 'even'; }
      else if (diff > 0) { meCls = 'red'; aiCls = 'green'; }
      else { meCls = 'green'; aiCls = 'red'; }
      /* 专用形势卡由壳画（同 APK 的 ga-card）；壳没有这个口子时退回文本浮层 */
      if (ctx.analysis) {
        ctx.analysis({
          n: n,
          side: ME_C === BLACK ? '黑' : '白',
          who: whoTxt,
          tag: tagTxt,
          tone: tone,
          diff: a < 1 ? 0 : a,
          my: fmt(myScore),
          ai: fmt(aiScore),
          mePct: mePct,
          meCls: meCls,
          aiCls: aiCls,
          capMe: capMe,
          capAI: capAI,
          komi: KOMI
        });
        return;
      }
      if (ctx.confirm) {
        ctx.confirm('形 势 判 断',
          (diff > 0 ? '你领先 ' : (diff < 0 ? '对手领先 ' : '均势')) +
          (a < 1 ? '' : fmt(a) + ' 目 · ') + tagTxt.replace(/ /g, '') +
          '\n第 ' + n + ' 手 · 你执' + (ME_C === BLACK ? '黑' : '白') +
          '\n你 ' + fmt(myScore) + ' 目 / 对手 ' + fmt(aiScore) + ' 目' +
          '\n提子 · 你 ' + capMe + ' 子 / 对手 ' + capAI + ' 子' +
          '\n含贴目 ' + KOMI + ' 目 · 终局以数子为准',
          '知道了', null, null);
      }
    }

    /* ---------- 渲染 ---------- */
    function starPoints() {
      if (N === 9) return [[2, 2], [2, 6], [6, 2], [6, 6], [4, 4]];
      if (N === 13) return [[3, 3], [3, 9], [9, 3], [9, 9], [6, 6]];
      return [[3, 3], [3, 9], [3, 15], [9, 3], [9, 9], [9, 15], [15, 3], [15, 9], [15, 15]];
    }

    function px(i) { return margin + i * cell; }

    /* 渲染：原版每帧重建整张 SVG 并写 innerHTML，这里只置状态、由 draw() 统一落笔 */
    function render(popLast) {
      if (popLast) invalidate();
      invalidate();
    }

    /* 信息条与按钮栏：Canvas 版由壳绘制，这里只维护文案 */
    function updateCap() {
      capText = '第 ' + totalMoves() + ' 手';
      invalidate();
    }

    function renderCtrl() { invalidate(); }

    /* ---------- 提示：借 AI 之眼为玩家献策，仅标记落点，不落子 ---------- */
    function clearHint() {
      hintBusy = false;
      if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; }
      hintPos = -1;
    }

    function hint() {
      if (mode !== 'play' || turn !== ME_C || aiBusy || hintBusy || hintDead) return;
      if (hintLeft > 1) { hintLeft--; showHint(); return; }
      ctx.confirm('亢龙有悔', '六爻演尽天下机 · 亢龙有悔悟此回', '继续', function () {
        var last = hintLeft > 0;
        hintLeft = 0;
        hintDead = true;
        renderCtrl();
        if (last) showHint();
      }, '回返');
    }

    function showHint() {
      if (mode !== 'play' || turn !== ME_C || aiBusy || hintBusy) return;
      clearHint();
      hintBusy = true;
      ctx.status('正在筹谋');
      renderCtrl();
      var token = aiGen;
      function done(res) {
        if (destroyed || token !== aiGen || mode !== 'play') { hintBusy = false; renderCtrl(); return; }
        hintBusy = false;
        var mv = res && res.move;
        if (mv == null || mv < 0 || mv >= N * N || board[mv] !== EMPTY) {
          renderCtrl();
          ctx.note('弈境无言 · 请自斟酌');
          ctx.status('轮到你落子 · ' + myName);
          return;
        }
        hintPos = mv;
        hintTimer = setTimeout(function () {
          hintTimer = null;
          hintPos = -1;
          if (destroyed) return;
          render();
          renderCtrl();
          if (mode === 'play' && turn === ME_C && !aiBusy) ctx.status('轮到你落子 · ' + myName);
        }, 5000);
        render();
        renderCtrl();
        ctx.status('弈境献计 · 请自斟酌');
      }
      if (level === 1) {
        setTimeout(function () {
          if (destroyed || token !== aiGen || mode !== 'play') { hintBusy = false; renderCtrl(); return; }
          done({ move: heuristicMove(ME_C) });
        }, 30);
      } else {
        mctsThink(done, ME_C, 900);   // 献策时限 0.9 秒，与象棋/国象的提示节奏相近
      }
    }

    /* ---------- 事件 ---------- */
    /* 点到棋盘：pos 为格号；数棋模式下用于标记死子 */
    function tapBoard(pos) {
      if (destroyed || mode === 'over') return false;
      if (mode === 'score') { toggleDead(pos); return true; }
      if (mode !== 'play' || turn !== ME_C || aiBusy) return false;
      if (board[pos] !== EMPTY) {
        ctx.note('此处已有棋子', 1300);
        ctx.vibrate(10);
        return true;
      }
      humanMove(pos);
      return true;
    }


    /* 改换路数会弃掉当前棋局，已有着手时需确认 */
    function switchSize(size) {
      if (size === N) return;
      if (!history.length) { init(size); return; }
      ctx.confirm('改易楸枰', '欲易楸枰之尺寸 · 先收旧局之残棋', '换局',
        function () { init(size); }, '取消');
    }

    /* ---------- 礼数：认输 / 求和 / 招降 ---------- */
    function strength() {
      var b = 0, w = 0;
      for (var i = 0; i < N * N; i++) {
        if (board[i] === BLACK) b++;
        else if (board[i] === WHITE) w++;
      }
      var me = ME_C === BLACK ? b : w;
      var ai = ME_C === BLACK ? w : b;
      var diff = me - ai + (ME_C === WHITE ? KOMI : -KOMI);
      return Math.max(-1, Math.min(1, diff / (N * N * 0.22)));
    }
    function endOffer(title, sub, result, why) {
      mode = 'over';
      if (ctx.lockLeave) ctx.lockLeave(false);
      if (ctx.lockOffer) ctx.lockOffer(false);
      aiGen++;
      if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
      aiBusy = false;
      ctx.thinking(false);
      clearHint();
      renderCtrl();
      render();
      ctx.status(title);
      ctx.gameOver(title, sub, result, why);
      if (result === 'win') { ctx.tap('win'); ctx.vibrate([34, 46, 34]); }
      else if (result === 'lose') { ctx.tap('lose'); ctx.vibrate(70); }
      else { ctx.tap('lose'); ctx.vibrate(40); }
    }
    function offer(kind) {
      if (mode !== 'play') return 'na';
      var n = totalMoves();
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
      if (mode !== 'play') return;
      var n = totalMoves();
      if (kind === 'resign') endOffer('胜利 · 对手认负', '共 ' + n + ' 手 · 对手认输', 'win', '对手认输');
      else if (kind === 'draw') endOffer('和棋 · 对手求和', '共 ' + n + ' 手 · 应允和议', 'draw', '对手求和');
      else endOffer('认输 · 对手招降', '共 ' + n + ' 手 · 应下招降', 'lose', '对手招降');
    }

    /* ---------- 生命周期 ---------- */
    function buildDOM() {
      /* Canvas 版无 DOM：棋盘与按钮都由壳绘制，保留此调用点以免改动 init 流程 */
    }


    function init(size) {
      if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
      aiGen++;
      aiBusy = false;
      ctx.thinking(false);
      OPEN = Open.create();   /* 新局另抽一套开局 */
      N = size;
      board = new Array(N * N).fill(EMPTY);
      history = [];
      moveSeq = [];             /* 新局手序清空，9 路开局书从头匹配 */
      gameHashes = new Set([hash(board)]);
      turn = BLACK;             /* 围棋黑先 */
      passes = 0;
      lastMove = -1;
      mode = 'play';
      scoreGroups = null;
      stoneGroupIdx = null;
      undoLeft = 3;
      undoDead = false;
      hintLeft = 6;
      hintDead = false;
      savedBase = 0;
      capMe = 0;
      capAI = 0;
      clearHint();
      if (typeof ctx.newGame === 'function') ctx.newGame();   /* 策略余次与用时归零 */
      updateCap();
      renderCtrl();
      render();
      ctx.save();
      if (turn === AI_C) { ctx.status('AI 思考中'); startAI(); }   /* 玩家执白，AI 先行 */
      else ctx.status('轮到你落子 · ' + myName);
    }

    /* ---------- 外部存档（壳层调用） ---------- */
    function totalMoves() { return savedBase + history.length; }
    function saveState() {
      if (mode !== 'play') return null;   /* 数棋 / 终局不覆盖此前存档 */
      var from = Math.max(0, history.length - KEEP_SNAP);
      var hs = [];
      for (var i = from; i < history.length; i++) {
        var s = history[i];
        hs.push(s.board.join('') + '|' + s.turn + '|' + s.passes + '|' + s.lastMove + '|' + (s.capMe || 0) + '|' + (s.capAI || 0));
      }
      /* 劫史整份落档（全同型禁着要绝对完整），不受悔棋快照裁剪影响 */
      var kh = [];
      gameHashes.forEach(function (h) { kh.push(h); });
      return {
        n: totalMoves(),
        N: N,
        b: board.join(''),
        t: turn,
        p: passes,
        l: lastMove,
        u: undoLeft,
        ht: hintLeft,
        hs: hs,
        hb: savedBase + from,          /* 被裁掉的旧快照数，续弈后手数不乱 */
        cm: capMe,
        ca: capAI,
        kh: kh
      };
    }
    function loadState(st) {
      if (!st || typeof st.b !== 'string') return false;
      var size = st.N || 9;
      if (st.b.length !== size * size) return false;
      if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
      aiGen++;
      aiBusy = false;
      ctx.thinking(false);
      N = size;
      board = st.b.split('').map(Number);
      moveSeq = [];             /* 存档不带手序，续弈不再查 9 路开局书 */
      turn = st.t;
      passes = st.p || 0;
      lastMove = typeof st.l === 'number' ? st.l : -1;
      undoLeft = typeof st.u === 'number' ? st.u : 3;
      undoDead = false;          /* 续弈后「落子无悔」提示可再触发 */
      hintLeft = typeof st.ht === 'number' ? (st.ht | 0) : 6;
      hintDead = false;          /* 续弈后「亢龙有悔」提示可再触发 */
      savedBase = st.hb | 0;
      capMe = st.cm | 0;
      capAI = st.ca | 0;
      mode = 'play';
      scoreGroups = null;
      stoneGroupIdx = null;

      /* 先解析保留的快照，再与整份劫史对齐：
         被裁掉的旧局面归入 base，逐手推进，悔棋回退时劫史也能精确回滚 */
      var hsIn = st.hs || [];
      var parsed = [];
      for (var i = 0; i < hsIn.length; i++) {
        var parts = hsIn[i].split('|');
        var pb = parts[0].split('').map(Number);
        if (pb.length !== N * N) continue;
        parsed.push({ board: pb, turn: +parts[1], passes: +parts[2], lastMove: +parts[3], capMe: +(parts[4] || 0), capAI: +(parts[5] || 0) });
      }
      var emptyH = hash(new Array(N * N).fill(EMPTY));
      var curH = hash(board);
      var keptHashes = new Set();
      for (var q = 0; q < parsed.length; q++) keptHashes.add(hash(parsed[q].board));
      var base = new Set();
      if (st.kh && st.kh.length) {
        for (var k = 0; k < st.kh.length; k++) {
          var hh = st.kh[k];
          if (typeof hh !== 'string') continue;
          if (!keptHashes.has(hh) && hh !== curH) base.add(hh);
        }
      }
      base.add(emptyH);
      history = [];
      var running = new Set(base);
      for (var j = 0; j < parsed.length; j++) {
        var pj = parsed[j];
        running.add(hash(pj.board));
        history.push({
          board: pj.board,
          turn: pj.turn,
          passes: pj.passes,
          lastMove: pj.lastMove,
          capMe: pj.capMe,
          capAI: pj.capAI,
          hashes: new Set(running)
        });
      }
      gameHashes = new Set(running);
      if (st.kh && st.kh.length) {
        for (var m = 0; m < st.kh.length; m++) if (typeof st.kh[m] === 'string') gameHashes.add(st.kh[m]);
      }
      gameHashes.add(curH);      /* 当前局面也要在劫史中 */
      gameHashes.add(emptyH);
      clearHint();
      renderCtrl();
      render();
      ctx.save();
      if (turn === AI_C) { ctx.status('AI 思考中'); startAI(); }
      else ctx.status('轮到你落子 · ' + myName);
      return true;
    }

    function destroy() {
      destroyed = true;
      if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
      if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; }
      aiGen++;
      /* 思考中被拆页面也要复位壳层：五棋对 destroy 的契约保持一致 */
      if (aiBusy) { aiBusy = false; ctx.thinking(false); }
    }

    /* ---------------- 绘制 ---------------- */

    function draw(g, r) {
      box = r;
      margin = VS / (N + 1);
      cell = (VS - 2 * margin) / (N - 1);
      var stoneR = cell * 0.462;
      var starR = Math.max(2.5, cell * 0.085);
      var markR = Math.max(3, cell * 0.2);
      var lw = Math.max(1, cell * 0.028);

      var deadFlag = new Array(N * N).fill(false);
      if (mode === 'score' && scoreGroups) {
        for (var gi = 0; gi < scoreGroups.length; gi++) {
          if (scoreGroups[gi].dead) {
            for (var gj = 0; gj < scoreGroups[gi].stones.length; gj++) deadFlag[scoreGroups[gi].stones[gj]] = true;
          }
        }
      }

      var S2 = Math.min(r.w / VS, r.h / VS);
      var ox = r.x + (r.w - VS * S2) * 0.5;
      var oy = r.y + (r.h - VS * S2) * 0.5;

      g.save();
      g.translate(ox, oy);
      g.scale(S2, S2);

      /* 盘面 */
      g.beginPath();
      UI.roundRectPath(g, 0, 0, VS, VS, 15);
      g.fillStyle = T.board;
      g.fill();

      /* 素白／天青：底色之上叠一层极淡的径向内光 */
      if (T.id === 'subai' || T.id === 'tianqing') {
        var sh = g.createRadialGradient(VS * 0.5, VS * 0.44, 0, VS * 0.5, VS * 0.5, VS * 0.76);
        if (T.id === 'subai') {
          sh.addColorStop(0, 'rgba(255,255,255,.12)');
          sh.addColorStop(0.55, 'rgba(255,255,255,.04)');
          sh.addColorStop(1, 'rgba(255,255,255,.03)');
        } else {
          sh.addColorStop(0, 'rgba(255,255,255,.06)');
          sh.addColorStop(0.55, 'rgba(255,255,255,.02)');
          sh.addColorStop(1, 'rgba(28,60,76,.06)');
        }
        g.fillStyle = sh;
        g.fillRect(0, 0, VS, VS);
      }

      /* 格线：坐标与线宽吸到物理像素，免得高 DPR 下细线发虚 */
      g.strokeStyle = T.boardLine;
      var GL = UI.crisp(g, lw);
      g.lineWidth = GL.lw;
      for (var i = 0; i < N; i++) {
        g.beginPath(); g.moveTo(px(0), GL.y(px(i))); g.lineTo(px(N - 1), GL.y(px(i))); g.stroke();
        g.beginPath(); g.moveTo(GL.x(px(i)), px(0)); g.lineTo(GL.x(px(i)), px(N - 1)); g.stroke();
      }

      /* 星位 */
      var sp = starPoints();
      g.fillStyle = T.boardLineStrong;
      for (var k = 0; k < sp.length; k++) {
        g.beginPath();
        g.arc(px(sp[k][0]), px(sp[k][1]), starR, 0, Math.PI * 2);
        g.fill();
      }

      /* 棋子 */
      for (var pos = 0; pos < N * N; pos++) {
        var v = board[pos];
        if (v === EMPTY) continue;
        var cx = px(pos % N), cy = px((pos / N) | 0);
        var isW = v === WHITE;
        var op = deadFlag[pos] ? 0.55 : 1;

        g.globalAlpha = op;
        /* 投影：略下沉、偏暖 */
        g.beginPath();
        g.arc(cx, cy + cell * 0.05, stoneR, 0, Math.PI * 2);
        g.fillStyle = 'rgba(40,25,10,.18)';
        g.fill();

        var gr = g.createRadialGradient(cx - stoneR * 0.3, cy - stoneR * 0.4, stoneR * 0.08, cx, cy, stoneR * 1.05);
        if (isW) {
          gr.addColorStop(0, '#ffffff');
          gr.addColorStop(1, '#d8d8d8');
        } else {
          gr.addColorStop(0, '#666666');
          gr.addColorStop(1, '#050505');
        }
        g.beginPath();
        g.arc(cx, cy, stoneR, 0, Math.PI * 2);
        g.fillStyle = gr;
        g.fill();
        if (isW) {
          g.strokeStyle = 'rgba(0,0,0,.15)';
          g.lineWidth = lw;
          g.stroke();
        } else if (T.stoneRim) {
          g.strokeStyle = T.stoneRim;
          g.lineWidth = T.stoneRimW || 0.6;
          g.stroke();
        }

        /* 末手红点 */
        if (pos === lastMove && mode === 'play') {
          g.beginPath();
          g.arc(cx, cy, markR, 0, Math.PI * 2);
          g.fillStyle = T.accent;
          g.fill();
        }

        /* 数棋：已判死的子打叉 */
        if (deadFlag[pos]) {
          var dd = stoneR * 0.55;
          g.strokeStyle = T.accent;
          g.globalAlpha = 0.6;
          g.lineWidth = Math.max(1.5, cell * 0.08);
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(cx - dd, cy - dd); g.lineTo(cx + dd, cy + dd);
          g.moveTo(cx + dd, cy - dd); g.lineTo(cx - dd, cy + dd);
          g.stroke();
        }
        g.globalAlpha = 1;
      }

      /* 献计：虚线圈 + 中心点 */
      if (hintPos >= 0 && hintPos < N * N && board[hintPos] === EMPTY && mode === 'play') {
        var hx = px(hintPos % N), hy = px((hintPos / N) | 0);
        g.strokeStyle = T.accent;
        g.lineWidth = 2.4;
        g.setLineDash([5, 4]);
        g.beginPath();
        g.arc(hx, hy, stoneR, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        g.beginPath();
        g.arc(hx, hy, Math.max(2.5, markR * 0.75), 0, Math.PI * 2);
        g.fillStyle = T.accent;
        g.fill();
      }

      g.restore();
    }

    /* 点到棋盘：把屏幕坐标换成格号，吸附半径半个格距 */
    function tapAt(x, y) {
      if (!box) return false;
      if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) return false;
      var S2 = Math.min(box.w / VS, box.h / VS);
      var ox = box.x + (box.w - VS * S2) * 0.5;
      var oy = box.y + (box.h - VS * S2) * 0.5;
      var vx = (x - ox) / S2, vy = (y - oy) / S2;
      var cx = Math.round((vx - margin) / cell);
      var cy = Math.round((vy - margin) / cell);
      if (cx < 0 || cy < 0 || cx >= N || cy >= N) return false;
      if (Math.abs(vx - px(cx)) > cell * 0.45 || Math.abs(vy - px(cy)) > cell * 0.45) return false;
      return tapBoard(cy * N + cx);
    }

    function actions() {
      if (mode === 'score') return [{ id: 'done', label: '完成数棋', on: true }];
      const frozen = mode !== 'play';
      return [
        { id: 'undo', label: '悔棋', on: !frozen && !aiBusy && !undoDead && (undoLeft > 0) && hasMySnap() },
        { id: 'hint', label: '提示', on: !frozen && !aiBusy && !hintBusy && !hintDead && turn === ME_C },
        { id: 'pass', label: '停一手', on: !frozen && !aiBusy },
        { id: 'analysis', label: '形势', on: true },
        { id: 're', label: '重开', on: true }
      ];
    }

    /* 棋盘上方的路数胶囊：App 版是独立的 .ctrl-bar.seg，不随底部控制条 */
    function segments() {
      if (mode === 'score') return [];
      return [
        { id: 's9', label: '9 路', on: N === 9 },
        { id: 's13', label: '13 路', on: N === 13 },
        { id: 's19', label: '19 路', on: N === 19 }
      ];
    }

    function act(id) {
      if (id === 's9') { switchSize(9); return; }
      if (id === 's13') { switchSize(13); return; }
      if (id === 's19') { switchSize(19); return; }
      if (id === 're') {
        ctx.confirm('另开新局', mode === 'over' ? '胜负已定枰已静 · 再开一局论高下' : '一局未终先敛子 · 此番重来可认真',
          '重开', function () { init(N); }, '取消');
        return;
      }
      if (id === 'pass') { if (mode === 'play' && !aiBusy) playerPass(); return; }
      if (id === 'hint') { hint(); return; }
      if (id === 'analysis') { showAnalysis(); return; }
      if (id === 'done') {
        ctx.confirm('收枰点目', '数尽枰中黑白子 · 局终方定胜负名', '数棋', finishScore, '取消');
        return;
      }
      if (id === 'undo') {
        if (mode !== 'play') return;
        if (undoLeft <= 0) {
          ctx.confirm('落子无悔', '悔棋三度已尽 · 自此落子无悔', '确认',
            function () { undoDead = true; renderCtrl(); }, null);
          return;
        }
        if (!history.length || !hasMySnap()) {
          ctx.note('尚无可悔之着', 1300);
          ctx.vibrate(10);
          return;
        }
        ctx.confirm('落子慎悔', '一着失手犹可悔 · 三番过后莫回头', '悔棋',
          function () { undoLeft--; undo(); }, '取消');
      }
    }

    /* 顶栏「礼数」：路数、形势、重开都已有各自的入口，此处只留投子与谈和 */
    function moreMenu() {
      return [
        { text: '认输', fn: function () { if (offer('resign') === 'rejected') ctx.note('对手不受降'); } },
        { text: '求和', fn: function () { if (offer('draw') === 'rejected') ctx.note('对手不谈和'); } }
      ];
    }

    init(13);   /* 与原版一致：默认 13 路开局 */

    return {
      id: 'go',
      cols: 13, rows: 13,
      vb: { w: VS, h: VS },
      draw: draw,
      tap: tapAt,
      hud: function () { return capText; },
      actions: actions,
      act: act,
      moreMenu: moreMenu,
      segments: segments,
      canUndo: function () { return mode === 'play' && !aiBusy && !undoDead && undoLeft > 0 && hasMySnap(); },
      canHint: function () { return mode === 'play' && !aiBusy && !hintBusy && !hintDead && turn === ME_C; },
      undo: function () { act('undo'); },
      hint: hint,
      restart: function () { init(N); },
      snapshot: saveState,
      restore: loadState,
      offer: offer,
      endByAiOffer: endByAiOffer,
      strength: strength,
      moves: function () { return totalMoves(); },
      destroy: destroy
    };
  }

  return {
    id: 'go',
    name: '围棋',
    cols: 13,
    rows: 13,
    vb: { w: VS, h: VS },
    sides: [
      { id: 'black', name: '执黑', desc: '黑棋先行 · 抢占先机' },
      { id: 'white', name: '执白', desc: '白棋后行 · 贴目相补' }
    ],
    create: create
  };
})();

module.exports = Game;