/* Author: 一苇杭之 · Copyright ©2026 Lrtwjhs */
/* 弈境 · 五子棋模块 —— 纯前端、零外部资源 */
(function () {
  'use strict';

  /* 主题取色：棋盘层色值随皮肤切换，渲染时取具体值（SVG 属性里不写 var()） */
  function cv(n, f) { return (typeof window !== 'undefined' && window.YJ_CSS) ? window.YJ_CSS(n, f) : f; }

  var N = 15;
  var CELL = 36, PAD = 22, SIZE = PAD * 2 + CELL * (N - 1);
  var EMPTY = 0, BLACK = 1, WHITE = 2;
  var DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
  var FIVE = 10000000, LV4 = 1000000, R4 = 100000, LV3 = 50000,
      S3 = 5000, LV2 = 1000, S2 = 100, LV1 = 10;
  var WIN = 50000000;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var TIMEUP = { TIMEUP: true };

  function inB(x, y) { return x >= 0 && x < N && y >= 0 && y < N; }
  function idx(x, y) { return y * N + x; }
  function other(c) { return c === BLACK ? WHITE : BLACK; }
  /* 执子：AI_C 为 AI 颜色，ME_C 为玩家颜色（start() 内按 ctx.side 赋值） */
  var AI_C = WHITE, ME_C = BLACK;
  /* 本局开局手气（100 套之一），由 start() 从 YJ_OPEN 取 */
  var OPEN = null;

  /* 空枰首手兜底：100 套开局，取中宫外延 5 格见方的 100 个点，互不重复。
     旧表 50 套里只有 17 个不同落点（中宫重复十次、近邻各四次），
     抽签等于没抽。种子号即下标，100 号对 100 点，一点一案。
     现在首手优先照开局库（连珠诸局皆起于天元），此表只在无书可查时启用。 */
  var OPEN_FIRST = (function () {
    var t = [], dx, dy;
    for (dy = -4; dy <= 5; dy++) for (dx = -4; dx <= 5; dx++) t.push([7 + dx, 7 + dy]);
    return t;
  })();

  /* ================= 开局库 ================= */
  /* 坐标记法：列 A~O 自左向右（A 记 0 … O 记 14，即内部 x）；行 1~15 自上而下
     （1 记 0 … 15 记 14，即内部 y）。故 'H8' → x = 7、y = 7（列字母序号、行号减一）。
     每条形如 '首着 次着 …' 的字符串，黑先白后交替：第 1、3、5、7 手归黑，第 2、4、6、8 手归白。
     按连珠常用开局名目整理（花月、浦月、云月 …… 共 26 种），每种 3~4 条变着；
     同一线内各着互不重复，全书 100 条、每条 8 手，查书时按「当前着法串」做前缀匹配。 */
  var BOOK_LINES = [
    /* 一 · 花月 */
    'H8 I9 H9 I8 G9 I10 F9 K8',
    'H8 G10 H9 F11 G9 F10 J9 E12',
    'H8 I8 H9 H10 G9 J10 I10 H11',
    'H8 F9 H9 J9 G9 I9 G8 G10',
    /* 二 · 浦月 */
    'H8 I9 H10 I8 G9 I10 F9 K8',
    'H8 F11 H10 G10 G9 I10 H11 J9',
    'H8 I8 H10 H11 G9 I10 J10 K11',
    'H8 G11 H10 I10 G9 H9 J9 H11',
    /* 三 · 云月 */
    'H8 I9 I8 G10 G9 H9 F9 J9',
    'H8 I7 I8 H9 G9 J9 G10 K10',
    'H8 G9 I8 I10 H9 H11 F10 J10',
    'H8 G10 I8 H10 G9 H9 F11 I10',
    /* 四 · 溪月 */
    'H8 G10 I9 H10 G9 I8 F11 K9',
    'H8 I8 I9 J9 G9 H9 G10 K9',
    'H8 G11 I9 I10 G9 H10 F10 J10',
    'H8 I10 I9 J10 G9 H10 J9 H11',
    /* 五 · 寒星 */
    'H8 I9 H9 I8 G10 I10 F9 J10',
    'H8 G9 H9 J9 G10 I10 I8 K10',
    'H8 I10 H9 H10 G10 G9 I8 F10',
    'H8 G9 H9 H10 G10 I9 G11 J10',
    /* 六 · 疏星 */
    'H8 I9 H9 I8 G11 I10 F9 J10',
    'H8 G9 H9 J9 G11 J10 I8 H11',
    'H8 I8 H9 H10 G11 G9 I9 J11',
    'H8 F7 H9 G9 G11 G10 F8 I8',
    /* 七 · 金星 */
    'H8 I9 G8 I8 G10 I10 F9 J10',
    'H8 G9 G8 H9 G10 I10 I8 K10',
    'H8 I10 G8 H10 G10 G9 I8 F10',
    'H8 F9 G8 G9 G10 H10 F11 J9',
    /* 八 · 银月 */
    'H8 I9 G8 I8 H10 I10 F9 J10',
    'H8 G9 G8 H9 H10 I10 I8 K10',
    'H8 I10 G8 G9 H10 G10 I8 F10',
    'H8 I9 G8 I10 H10 G10 F9 J11',
    /* 九 · 明星 */
    'H8 G9 H10 G10 I9 I10 F9 F11',
    'H8 G8 H10 I8 I9 J9 G10 K10',
    'H8 I10 H10 H9 I9 J9 I8 K11',
    'H8 F9 H10 G9 I9 J10 F10 H11',
    /* 十 · 长星 */
    'H8 G9 H10 G10 I8 H9 F9 F11',
    'H8 I9 H10 I10 I8 J8 F9 K9',
    'H8 G8 H10 H9 I8 G9 F10 J8',
    'H8 F9 H10 I10 I8 H9 F10 G10',
    /* 十一 · 岚月 */
    'H8 G9 I9 H9 H11 H10 I8 J10',
    'H8 I8 I9 J9 H11 I10 H10 K10',
    'H8 G10 I9 H10 H11 G11 I10 J11',
    'H8 F11 I9 G10 H11 H10 F10 J10',
    /* 十二 · 山月 */
    'H8 G9 I9 H9 G11 I10 G10 J10',
    'H8 I8 I9 J9 G11 J11 H10 K10',
    'H8 G10 I9 H10 G11 H9 I10 J10',
    'H8 G10 I9 I10 G11 J10 H9 K11',
    /* 十三 · 新月 */
    'H8 G9 I10 G10 J8 I8 H10 J9',
    'H8 I9 I10 H10 J8 I8 G10 J9',
    'H8 G10 I10 H9 J8 J9 I11 K9',
    /* 十四 · 残月 */
    'H8 G9 I10 G10 J9 J10 H10 I9',
    'H8 I9 I10 H10 J9 I8 G10 K10',
    'H8 G10 I10 J10 J9 J8 I9 K11',
    'H8 I8 I10 H9 J9 J8 G10 I11',
    /* 十五 · 雨月 */
    'H8 G9 I10 G10 J10 J11 H10 J9',
    'H8 I9 I10 H10 J10 H9 G10 K11',
    'H8 G10 I10 G11 J10 J9 I11 K9',
    'H8 I8 I10 H9 J10 J9 G11 K10',
    /* 十六 · 丘月 */
    'H8 I8 J10 I9 I10 J9 G10 K10',
    'H8 H10 J10 J11 I10 H9 G10 G9',
    'H8 G10 J10 K10 I10 J9 G11 H9',
    'H8 I9 J10 K9 I10 K10 G10 J11',
    /* 十七 · 松月 */
    'H8 I8 J10 H9 H10 I10 G9 I9',
    'H8 I10 J10 I9 H10 G10 K10 K11',
    'H8 G9 J10 K11 H10 H9 F10 G11',
    'H8 G10 J10 H9 H10 G8 G11 I11',
    /* 十八 · 水月 */
    'H8 H9 J10 H10 I9 I10 G9 G11',
    'H8 I8 J10 I10 I9 J9 G10 K11',
    'H8 G10 J10 K10 I9 I10 H9 G9',
    'H8 H9 J10 I10 I9 J9 I8 K11',
    /* 十九 · 流星 */
    'H8 I9 J10 I10 J9 I8 G10 K10',
    'H8 G9 J10 H10 J9 I10 H9 K11',
    'H8 I8 J10 H9 J9 J8 G9 K10',
    'H8 G10 J10 H10 J9 K10 K9 I9',
    /* 二十 · 游星 */
    'H8 I8 J9 J10 I10 I9 G9 K10',
    'H8 G9 J9 K9 I10 H10 H9 I9',
    'H8 H10 J9 K10 I10 I9 G10 J10',
    'H8 G10 J9 H9 I10 F10 F11 I11',
    /* 二十一 · 峡月 */
    'H8 I8 J9 I9 J10 K10 G9 K9',
    'H8 G10 J9 H10 J10 I10 H9 K11',
    'H8 I10 J9 K10 J10 I9 G10 K9',
    'H8 G9 J9 H9 J10 I10 F10 J11',
    /* 二十二 · 土月 */
    'H8 G9 J9 H9 I9 I8 G10 K10',
    'H8 I10 J9 K10 I9 J10 G10 K9',
    'H8 H10 J9 K9 I9 H9 G10 G11',
    /* 二十三 · 白莲 */
    'H8 I8 J9 I9 H9 I10 G9 K10',
    'H8 G10 J9 K10 H9 I10 J10 K9',
    'H8 G9 J9 I9 H9 H10 F10 G11',
    'H8 I10 J9 H10 H9 G9 F11 I8',
    /* 二十四 · 明月 */
    'H8 I8 J9 I9 K9 J10 G10 K10',
    'H8 G10 J9 H10 K9 I10 I9 K11',
    'H8 G9 J9 H9 K9 J10 F10 K10',
    /* 二十五 · 彗星 */
    'H8 G9 J8 H9 I9 G10 I10 K9',
    'H8 I10 J8 K10 I9 J10 H10 K9',
    'H8 G10 J8 H10 I9 I10 H9 K11',
    /* 二十六 · 恒星 */
    'H8 G9 J8 H9 K9 I10 K10 I9',
    'H8 I8 J8 J9 K9 J10 L9 K10',
    'H8 G10 J8 I9 K9 H10 L8 K11',
    'H8 I10 J8 J9 K9 K10 I11 L9',
  ];

  /* 书线解析：'H8' → [7,7]。解析一次即缓存；越界、重子、少于四手的条目直接弃用 */
  var BOOK = (function () {
    var out = [], i, j, k, parts, line, s, x, y, bad;
    for (i = 0; i < BOOK_LINES.length; i++) {
      parts = BOOK_LINES[i].split(' ');
      line = []; bad = false;
      for (j = 0; j < parts.length; j++) {
        s = parts[j];
        x = s.length > 1 ? s.charCodeAt(0) - 65 : -1;    /* 列：A=0 … O=14 */
        y = s.length > 1 ? parseInt(s.slice(1), 10) - 1 : -1;   /* 行：1=0 … 15=14 */
        if (!inB(x, y)) { bad = true; break; }
        for (k = 0; k < line.length; k++) {
          if (line[k][0] === x && line[k][1] === y) { bad = true; break; }
        }
        if (bad) break;
        line.push([x, y]);
      }
      if (!bad && line.length >= 4) out.push(line);
    }
    return out;
  })();

  /* 取着法串：从落子历史取前 OPEN_PLIES 手，转成 [[x,y], …] 供查书 */
  function bookSeq(history) {
    var out = [], i, n = history.length;
    if (n > OPEN_PLIES) n = OPEN_PLIES;
    for (i = 0; i < n; i++) out.push([history[i].x, history[i].y]);
    return out;
  }

  /* 查书：当前着法串与书线逐手比对，前缀相合者入选；取其中最长的一谱
     （同长的一组再按 OPEN.seed 择一），其「下一手」即书着。
     首手由本局手气随机定、不照书，故先按「首手相对天元的位移」把书线整体平移再接谱，
     这样任意首手都能接同一套谱；平移后越界的线、非空点的书着一律不用。
     全都落不下则返回 null，交回原有变着/搜索，绝不在书里硬走。 */
  function bookNext(b, seq) {
    if (!OPEN || !BOOK.length || !seq || !seq.length) return null;
    var n = seq.length, hits = [], i, j, k, line, p, set, len, pick;
    var dx = seq[0][0] - 7, dy = seq[0][1] - 7;       /* 首手相对天元的位移 */
    for (i = 0; i < BOOK.length; i++) {
      line = BOOK[i];
      if (n >= line.length) continue;                 /* 已走满整条，无下一手 */
      for (j = 0; j < n; j++) {
        if (seq[j][0] !== line[j][0] + dx || seq[j][1] !== line[j][1] + dy) break;
      }
      if (j >= n) hits.push(line);
    }
    if (!hits.length) return null;
    hits.sort(function (a, c) { return c.length - a.length; });
    i = 0;
    while (i < hits.length) {
      len = hits[i].length; set = [];
      for (k = i; k < hits.length && hits[k].length === len; k++) {
        p = hits[k][n];
        if (!p) continue;
        p = [p[0] + dx, p[1] + dy];                /* 按首手位移平移回真实盘面 */
        if (inB(p[0], p[1]) && b[idx(p[0], p[1])] === EMPTY) set.push(p);
      }
      if (set.length) {
        pick = set[((OPEN.seed || 1) - 1) % set.length];
        return { x: pick[0], y: pick[1], atk: 0, def: 0, ord: 0 };
      }
      i = k;                                          /* 这组长度的谱都落不下，看下一组 */
    }
    return null;
  }

  function stonesOn(b) {
    var n = 0;
    for (var i = 0; i < N * N; i++) if (b[i]) n++;
    return n;
  }
  /* 开局变着窗口：双方合计前 10 手内才做；若已有成四之着（己方活四、对方冲四），
     这一手是必杀或必应，不能拿去抽签，直接交回搜索。 */
  var OPEN_PLIES = 10;
  function openingQuiet(cands) {
    for (var i = 0; i < cands.length; i++) {
      if (cands[i].atk >= LV4 || cands[i].def >= R4) return false;
    }
    return true;
  }
  /* 变着幅度：低两档取与最优相差 38% 以内的着法，高档收窄到 20%——档差仍落在
     搜索与评估上，不为变着让路。 */
  function variantRatio(lv) { return lv >= 4 ? 0.8 : 0.62; }

  /* 棋风偏重：只在已筛过的等价集里把「攻/守」的比例挪一点，权重 ±0.4
     （观游/大乘 ±0.2），落点不会因此离开等价区。 */
  function styleW(lv) {
    var k = lv >= 4 ? 0.2 : 0.4;
    var st = OPEN ? OPEN.style : 0;
    return function (c) {
      if (st !== 1 && st !== 2) return 1;
      var a = c.atk, d = c.def * 0.8, sum = a + d;
      var lean = sum > 0 ? (a - d) / sum : 0;   /* >0 偏攻，<0 偏守 */
      return st === 1 ? 1 + k * lean : 1 - k * lean;
    };
  }
  /* 开局变着：取与最高分相差不远的候选随机一支（ratio 为相对下限） */
  function openVariant(cands, scoreOf, ratio, wOf) {
    if (!OPEN || !cands.length) return null;
    var best = -Infinity, i, v;
    for (i = 0; i < cands.length; i++) {
      v = scoreOf(cands[i]);
      if (v > best) best = v;
    }
    if (best <= 0) return OPEN.pickWeighted(cands, wOf);
    var ok = [];
    for (i = 0; i < cands.length; i++) {
      v = scoreOf(cands[i]);
      if (v >= best * ratio) ok.push(cands[i]);
    }
    return OPEN.pickWeighted(ok.length ? ok : cands, wOf);
  }

  /* ================= 棋型评估 ================= */

  function shapeScore(run, open) {
    if (run >= 5) return FIVE;
    if (run === 4) return open === 2 ? LV4 : (open === 1 ? R4 : 0);
    if (run === 3) return open === 2 ? LV3 : (open === 1 ? S3 : 0);
    if (run === 2) return open === 2 ? LV2 : (open === 1 ? S2 : 0);
    return open === 2 ? LV1 : 0;
  }

  /* 单方向 9 格窗口评估（v[4] 为假想落子点，1=己 0=空 -1=敌/边）。
     用所有含中心且无敌子的 5 连窗口识别棋型：
     两个不同成五点 = 活四；唯一成五点 = 冲四（含跳四）。 */
  function dirScore(v) {
    var five = false, best3 = 0, best2 = 0, best1 = 0;
    var fourCells = [];
    for (var s = 0; s <= 4; s++) {
      var n = 0, blocked = false;
      var ones = [], empt = [];
      for (var i = s; i < s + 5; i++) {
        var t = v[i];
        if (t === -1) { blocked = true; break; }
        if (t === 1) { n++; ones.push(i); } else { empt.push(i); }
      }
      if (blocked) continue;
      if (n === 5) { five = true; break; }
      if (n === 4) {
        if (fourCells.indexOf(empt[0]) === -1) fourCells.push(empt[0]);
        continue;
      }
      if (n === 3) {
        var mn = ones[0], mx = ones[2], sc;
        if (mx - mn === 2) {
          var open = 0;
          if (mn - 1 >= 0 && v[mn - 1] === 0) open++;
          if (mx + 1 <= 8 && v[mx + 1] === 0) open++;
          sc = open === 2 ? LV3 : (open === 1 ? S3 : 0);
        } else sc = S3;
        if (sc > best3) best3 = sc;
        continue;
      }
      if (n === 2) {
        var a = ones[0], c = ones[1], sc2;
        if (c - a === 1) {
          var op2 = 0;
          if (a - 1 >= 0 && v[a - 1] === 0) op2++;
          if (c + 1 <= 8 && v[c + 1] === 0) op2++;
          sc2 = op2 === 2 ? LV2 : (op2 === 1 ? S2 : 0);
        } else sc2 = S2;
        if (sc2 > best2) best2 = sc2;
        continue;
      }
      if (n === 1 && v[3] === 0 && v[5] === 0 && best1 < LV1) best1 = LV1;
    }
    if (five) return FIVE;
    if (fourCells.length >= 2) return LV4;
    if (fourCells.length === 1) return R4;
    return best3 + best2 + best1;
  }

  /* 评估在 (x,y) 落 color 子后的棋型总分；四方向叠加，双三/四三组合天然体现 */
  function evalPoint(b, x, y, color) {
    var total = 0;
    for (var d = 0; d < 4; d++) {
      var dx = DIRS[d][0], dy = DIRS[d][1];
      var v = new Array(9);
      for (var k = -4; k <= 4; k++) {
        if (k === 0) { v[4] = 1; continue; }
        var cx = x + dx * k, cy = y + dy * k;
        if (!inB(cx, cy)) v[k + 4] = -1;
        else {
          var cell = b[idx(cx, cy)];
          v[k + 4] = cell === EMPTY ? 0 : (cell === color ? 1 : -1);
        }
      }
      total += dirScore(v);
    }
    return total;
  }

  /* 全盘棋型和：从链首扫描，含跳链（跳四等价冲四威胁） */
  function evalBoard(b, color) {
    var total = 0;
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      if (b[idx(x, y)] !== color) continue;
      for (var d = 0; d < 4; d++) {
        var dx = DIRS[d][0], dy = DIRS[d][1];
        var px = x - dx, py = y - dy;
        if (inB(px, py) && b[idx(px, py)] === color) continue;
        var open = (inB(px, py) && b[idx(px, py)] === EMPTY) ? 1 : 0;
        var run = 1, i = 1, cx = x, cy = y;
        while (true) {
          cx = x + dx * i; cy = y + dy * i;
          if (inB(cx, cy) && b[idx(cx, cy)] === color) { run++; i++; } else break;
        }
        var gap = false, extra = 0;
        if (inB(cx, cy) && b[idx(cx, cy)] === EMPTY) {
          var sx = cx + dx, sy = cy + dy;
          if (inB(sx, sy) && b[idx(sx, sy)] === color) {
            gap = true;
            while (inB(sx, sy) && b[idx(sx, sy)] === color) { extra++; sx += dx; sy += dy; }
            if (inB(sx, sy) && b[idx(sx, sy)] === EMPTY) open++;
          } else open++;
        }
        if (!gap) { total += shapeScore(run, open); }
        else {
          var virt = run + extra;
          if (virt >= 4) total += R4;
          else if (virt === 3) total += S3;
          else if (virt === 2) total += S2;
        }
      }
    }
    return total;
  }

  /* 候选点：已有棋子 2 格内的空位，按攻防启发降序 */
  function genCandidates(b, color, limit) {
    var any = false, seen = new Uint8Array(N * N), list = [];
    var i, x, y, dx, dy;
    for (i = 0; i < N * N; i++) {
      if (b[i] === EMPTY) continue;
      any = true;
      var bx = i % N, by = (i / N) | 0;
      for (dy = -2; dy <= 2; dy++) for (dx = -2; dx <= 2; dx++) {
        x = bx + dx; y = by + dy;
        if (!inB(x, y)) continue;
        var p = idx(x, y);
        if (b[p] !== EMPTY || seen[p]) continue;
        seen[p] = 1;
        var atk = evalPoint(b, x, y, color);
        var def = evalPoint(b, x, y, other(color));
        list.push({ x: x, y: y, atk: atk, def: def, ord: atk + def * 0.9 });
      }
    }
    if (!any) return [{ x: 7, y: 7, atk: 0, def: 0, ord: 0 }];
    /* 必应手：自己能成五、或对手一步成五，只剩这些点可走 */
    var forced = [];
    for (i = 0; i < list.length; i++) {
      if (list[i].atk >= FIVE || list[i].def >= FIVE) forced.push(list[i]);
    }
    if (forced.length) {
      forced.sort(function (a, z) { return (z.atk - a.atk) || (z.def - a.def); });
      return limit && forced.length > limit ? forced.slice(0, limit) : forced;
    }
    list.sort(function (a, b2) { return b2.ord - a.ord; });
    return limit && list.length > limit ? list.slice(0, limit) : list;
  }

  /* ================= 威胁搜索（VCF：连续冲四） ================= */
  /* 找 color 一步成五的落点 */
  function fivePoints(b, color) {
    var out = [];
    for (var pos = 0; pos < N * N; pos++) {
      if (b[pos] !== EMPTY) continue;
      if (evalPoint(b, pos % N, (pos / N) | 0, color) >= FIVE) out.push(pos);
    }
    return out;
  }

  /* VCT：活三 + 冲四连续威胁。冲四是硬威胁（对手只能堵唯一成五点），
     活三是软威胁（对手要堵住「成四点」，否则下一步活四必胜）。
     观游/大乘借此制造「活三→冲四→活三→成五」的组合杀，登临只有冲四杀。
     复杂度用 depth + cap + width 三闸控制，绝不拖垮主线程。 */
  function vctSearch(b, color, depth, deadline, budget) {
    var cap = budget.cap, width = budget.width;
    if (depth <= 0 || budget.n++ > cap || Date.now() > deadline) return null;
    var wins = fivePoints(b, color);
    if (wins.length) return { x: wins[0] % N, y: (wins[0] / N) | 0 };
    var opp = other(color);
    if (fivePoints(b, opp).length) return null;      /* 对手先成五，此线不成立 */
    /* 对手若已有冲四（下一步即逼我们堵子），软威胁会被反击打断，判胜不成立。
       旧写法缺这一道，普通活三常被误报成必胜，AI 于是整局只顾自己冲三、不看防守。 */
    var oppR4 = false;
    for (var po = 0; po < N * N && !oppR4; po++) {
      if (b[po] !== EMPTY) continue;
      if (evalPoint(b, po % N, (po / N) | 0, opp) >= R4) oppR4 = true;
    }
    var cands = [];
    for (var pos = 0; pos < N * N; pos++) {
      if (b[pos] !== EMPTY) continue;
      var x = pos % N, y = (pos / N) | 0;
      var atk = evalPoint(b, x, y, color);
      if (atk >= R4) cands.push({ x: x, y: y, atk: atk });          /* 冲四 */
      else if (atk >= LV3) cands.push({ x: x, y: y, atk: atk });    /* 活三 */
    }
    cands.sort(function (a, z) { return z.atk - a.atk; });
    var tried = 0;
    for (var i = 0; i < cands.length && tried < width; i++) {
      var c = cands[i];
      b[idx(c.x, c.y)] = color;
      var fp = fivePoints(b, color);
      var ofp = fivePoints(b, opp);
      var ok = false;
      if (ofp.length === 0) {
        if (fp.length >= 2) ok = true;               /* 双四/活四，封不住 */
        else if (fp.length === 1) {
          var bp = fp[0];                            /* 冲四：对手堵唯一成五点 */
          b[bp] = opp;
          if (vctSearch(b, color, depth - 1, deadline, budget)) ok = true;
          b[bp] = EMPTY;
        } else if (!oppR4) {
          /* 活三软威胁：找对手的「成四点」（堵了它就活四不成）。对手自有冲四时不成立 */
          var fours = [];
          for (var p2 = 0; p2 < N * N; p2++) {
            if (b[p2] !== EMPTY) continue;
            if (evalPoint(b, p2 % N, (p2 / N) | 0, color) >= LV4) fours.push(p2);
          }
          if (fours.length >= 2) ok = true;          /* 两个成四点，对手堵不全 */
          else if (fours.length === 1) {
            var f4 = fours[0];
            b[f4] = opp;
            if (vctSearch(b, color, depth - 1, deadline, budget)) ok = true;
            b[f4] = EMPTY;
          }
        }
      }
      b[idx(c.x, c.y)] = EMPTY;
      tried++;
      if (ok) return { x: c.x, y: c.y };
    }
    return null;
  }

  /* 只走连续冲四：每手都逼对手堵唯一成五点，直到双四/活四成杀 */
  function vcfSearch(b, color, depth, deadline, budget) {
    var cap = budget.cap || 600, width = budget.width || 8;
    if (depth <= 0 || budget.n++ > cap || Date.now() > deadline) return null;
    var wins = fivePoints(b, color);
    if (wins.length) return { x: wins[0] % N, y: (wins[0] / N) | 0 };
    var opp = other(color);
    var oppWins = fivePoints(b, opp);
    if (oppWins.length) return null;          /* 对手先成五，此线不成立 */
    var cands = [];
    for (var pos = 0; pos < N * N; pos++) {
      if (b[pos] !== EMPTY) continue;
      var x = pos % N, y = (pos / N) | 0;
      var atk = evalPoint(b, x, y, color);
      if (atk >= R4) cands.push({ x: x, y: y, atk: atk });
    }
    cands.sort(function (a, z) { return z.atk - a.atk; });
    var tried = 0;
    for (var i = 0; i < cands.length && tried < width; i++) {
      var c = cands[i];
      b[idx(c.x, c.y)] = color;
      var fp = fivePoints(b, color);
      var ofp = fivePoints(b, opp);
      var ok = false;
      if (ofp.length === 0) {
        if (fp.length >= 2) ok = true;                  /* 双四 / 活四，无法同时封堵 */
        else if (fp.length === 1) {
          var bp = fp[0];
          b[bp] = opp;                                  /* 对手被逼堵唯一成五点 */
          if (vcfSearch(b, color, depth - 1, deadline, budget)) ok = true;
          b[bp] = EMPTY;
        }
      }
      b[idx(c.x, c.y)] = EMPTY;
      tried++;
      if (ok) return { x: c.x, y: c.y };
    }
    return null;
  }

  /* ================= Zobrist / 置换表 ================= */
  var zob = null, hLo = 0, hHi = 0;
  function initZob() {
    if (zob) return;
    zob = new Array(N * N * 2);
    var s = 987654321;
    function rnd() {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    }
    for (var i = 0; i < zob.length; i++) zob[i] = [rnd(), rnd()];
  }
  function hashInit(b) {
    hLo = 0; hHi = 0;
    for (var i = 0; i < N * N; i++) {
      if (b[i] !== EMPTY) {
        var z = zob[i * 2 + (b[i] - 1)];
        hLo ^= z[0]; hHi ^= z[1];
      }
    }
  }
  function doMove(b, m, color) {
    b[idx(m.x, m.y)] = color;
    var z = zob[idx(m.x, m.y) * 2 + (color - 1)];
    hLo ^= z[0]; hHi ^= z[1];
  }
  function undoMove(b, m, color) {
    var z = zob[idx(m.x, m.y) * 2 + (color - 1)];
    hLo ^= z[0]; hHi ^= z[1];
    b[idx(m.x, m.y)] = EMPTY;
  }

  /* ================= 搜索 ================= */
  function leafEval(b, side) {
    return evalBoard(b, side) - evalBoard(b, other(side)) * 1.08 + 14;
  }

  function orderBoost(list, st, ply, ttBest) {
    var i, j, m;
    if (ttBest) {
      for (i = 0; i < list.length; i++) {
        if (list[i].x === ttBest.x && list[i].y === ttBest.y) {
          m = list.splice(i, 1)[0]; list.unshift(m); break;
        }
      }
    }
    var ks = st.killers[ply];
    if (ks) {
      for (var k = ks.length - 1; k >= 0; k--) {
        for (j = 1; j < list.length; j++) {
          if (list[j].x === ks[k].x && list[j].y === ks[k].y) {
            m = list.splice(j, 1)[0]; list.splice(1, 0, m); break;
          }
        }
      }
    }
  }

  function ab(b, side, depth, alpha, beta, ply, st, deadline, nodes) {
    /* 每 256 个节点校一次时钟（原为 2048）。2048 的粒度下单次 ab 可连跑 269ms
       才回头看表，分片形同虚设；256 把实测单片阻塞压到 109ms，Date.now 开销可忽略。 */
    if (((++nodes[0]) & 255) === 0 && (Date.now() > deadline || nodes[0] > st.nodeLimit)) throw TIMEUP;
    var key = null, ttBest = null;
    if (st.tt) {
      key = hLo + ',' + hHi;
      var ttEnt = st.tt.get(key);
      if (ttEnt && ttEnt.depth >= depth) {
        if (ttEnt.flag === 0) return ttEnt.val;
        if (ttEnt.flag === 1) { if (ttEnt.val > alpha) alpha = ttEnt.val; }
        else if (ttEnt.val < beta) beta = ttEnt.val;
        if (alpha >= beta) return ttEnt.val;
        ttBest = ttEnt.best;
      } else if (ttEnt) ttBest = ttEnt.best;
    }
    if (depth === 0) return leafEval(b, side);
    var cands = genCandidates(b, side, 10);
    orderBoost(cands, st, ply, ttBest);
    var alpha0 = alpha, best = null, bestVal = -Infinity;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      doMove(b, c, side);
      var v;
      if (c.atk >= FIVE) v = WIN - ply;
      else v = -ab(b, other(side), depth - 1, -beta, -alpha, ply + 1, st, deadline, nodes);
      undoMove(b, c, side);
      if (v > bestVal) { bestVal = v; best = c; }
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        var ks = st.killers[ply] || (st.killers[ply] = []);
        var dup = false;
        for (var q = 0; q < ks.length; q++) {
          if (ks[q].x === c.x && ks[q].y === c.y) { dup = true; break; }
        }
        if (!dup) { ks.unshift({ x: c.x, y: c.y }); if (ks.length > 2) ks.pop(); }
        break;
      }
    }
    if (st.tt && best) {
      var flag = bestVal <= alpha0 ? 2 : (bestVal >= beta ? 1 : 0);
      st.tt.set(key, { depth: depth, val: bestVal, flag: flag, best: { x: best.x, y: best.y } });
    }
    return bestVal;
  }

  /* ================= 五档 AI ================= */

  /* 1 级 · 入微（入门陪练）：看得见「自己连五」，对手成四只应一半，其余随手。
     刻意不设防活三 —— 这是陪练档该有的样子：会还手，但给得出机会。
     堵四率 50%（旧版 42%）、随机池 18：之前 85% / 12 明显强于其他棋种的入微，
     玩家体感「不像陪练」；抓自己的五仍保留 92%，免得出现「能赢不赢」的怪相。 */
  function aiL1(b) {
    var cands = genCandidates(b, AI_C);
    if (!cands.length) return null;
    var wins = [], blocks = [], i;
    for (i = 0; i < cands.length; i++) {
      if (cands[i].atk >= FIVE) wins.push(cands[i]);
      else if (cands[i].def >= R4) blocks.push(cands[i]);   /* 对手在此成四/成五，须应 */
    }
    if (wins.length && Math.random() < 0.92) return wins[(Math.random() * wins.length) | 0];
    if (blocks.length && Math.random() < 0.5) return blocks[(Math.random() * blocks.length) | 0];
    /* 其余在邻近候选里随手取，偏弱但不至于飞到棋盘角落 */
    var top = cands.slice(0, Math.min(18, cands.length));
    return top[(Math.random() * top.length) | 0];
  }

  /* L2 求索：单层启发式 攻击分 + 防守分×0.8，能堵活三/冲四 */
  function aiL2(b) {
    var cands = genCandidates(b, AI_C);
    if (!cands.length) return null;
    var best = cands[0], bs = -Infinity;
    for (var i = 0; i < cands.length; i++) {
      var s = cands[i].atk + cands[i].def * 0.8;
      if (s > bs) { bs = s; best = cands[i]; }
    }
    return best;
  }

  /* L3 登临：2 层搜索（我落子→对手最佳应对），候选前 12，必败剪枝 */
  function aiL3(b) {
    var cands = genCandidates(b, AI_C, 12);
    if (!cands.length) return null;
    var i, c;
    for (i = 0; i < cands.length; i++) if (cands[i].atk >= FIVE) return cands[i];
    for (i = 0; i < cands.length; i++) if (cands[i].atk >= 2 * R4) return cands[i];
    var best = null, bv = -Infinity;
    for (i = 0; i < cands.length; i++) {
      c = cands[i];
      b[idx(c.x, c.y)] = AI_C;
      var oc = genCandidates(b, ME_C, 8);
      var oppFive = false, ob = 0;
      for (var j = 0; j < oc.length; j++) {
        if (oc[j].atk >= FIVE) { oppFive = true; break; }
        var s = oc[j].atk + oc[j].def * 0.8;
        if (s > ob) ob = s;
      }
      b[idx(c.x, c.y)] = EMPTY;
      if (oppFive) continue; /* 送对手连五的自杀着直接剪掉 */
      var v = c.atk + c.def * 0.85 - ob * 0.9;
      if (v > bv) { bv = v; best = c; }
    }
    return best || cands[0];
  }

  /* 空枰首手：按本局手气取点，不照书先行（开局库以天元为本，第 2 手起再按位移接谱），
     这样每局首手也不同 */
  function openFirst(b) {
    var c = OPEN_FIRST[(OPEN ? OPEN.seed : 1) - 1] || [7, 7];
    return { x: c[0], y: c[1], atk: 0, def: 0, ord: 0 };
  }

  function aiMove(lv, b, strict, seq) {   /* 1~3 档与「提示」共用，耗时短 */
    var n = stonesOn(b);
    if (n === 0) return openFirst(b);
    var mv = lv === 1 ? aiL1(b) : (lv === 2 ? aiL2(b) : aiL3(b));
    /* 开局前几手：手顺与开局库相合即照书落子；无书可查再做近似等价变着。
       「提示」不受手气影响，也不查书。 */
    if (!strict && lv >= 2 && n <= OPEN_PLIES) {
      var oc = genCandidates(b, AI_C, 12);
      if (openingQuiet(oc)) {
        var bk = bookNext(b, seq);
        if (bk) return bk;
        var alt = openVariant(oc,
          function (c) { return c.atk + c.def * 0.8; }, variantRatio(lv), styleW(lv));
        if (alt) mv = alt;
      }
    }
    return mv;
  }

  /* 让出一帧再续算。
     旧写法 setTimeout(step, 0) 每片算完就把下一片排进队列，宏任务永不落空，
     触摸事件与渲染帧排不上号 —— 真机大乘档长考期间整屏无响应（实测 5.4s）。
     给足一帧（16ms），事件循环才有机会派发输入、刷一次画面。 */
  function yieldFrame(fn) { setTimeout(fn, 16); }

  /* ================= 三档以上：分层搜索 =================
     与 App 版 aiSearchAsync 同构，一处不改：先 VCF 定杀，再看 VCT（仅部分档），
     然后逐层加深，每片算到 SLICE_MS 就让出主线程，超时取上一层的最好着。
     观游/大乘另有「送杀核验」——自己算得再深，也不如先确认这手会不会被对手冲死。

     与 App 的差异只在接口：App 里 destroyed / over 是闭包变量，这里由壳层传 alive 回调判断。

     aiDeep(lv, b, seq, onDone, alive)
       lv      3~5 档
       b       盘面副本
       seq     手顺 [[x,y], …]，查开局库用；无谱可查时传 null
       onDone  收 {x,y} 或 null
       alive   返回 false 表示此局已废（重开 / 悔棋 / 终局），搜索就地放弃 */
  function aiDeep(lv, b, seq, onDone, alive) {
    var dead = function () { return alive ? !alive() : false; };

    /* 开局前几手：按本局手气做近似等价变着，免于千局一路 */
    var nOpen = stonesOn(b);
    if (nOpen === 0) { onDone(openFirst(b)); return; }
    if (nOpen <= OPEN_PLIES && lv >= 3) {
      var oc = genCandidates(b, AI_C, 12), alt = null, oi;
      for (oi = 0; oi < oc.length; oi++) {
        if (oc[oi].atk >= FIVE || oc[oi].def >= FIVE) { alt = oc[oi]; break; }
      }
      if (!alt && openingQuiet(oc)) {
        alt = bookNext(b, seq);                       /* 先查开局库 */
        if (!alt) {
          alt = openVariant(oc, function (c) { return c.atk + c.def * 0.8; }, variantRatio(lv), styleW(lv));
        }
      }
      if (alt) { onDone(alt); return; }
    }
    if (lv <= 2) {
      var m = null;
      try { m = aiMove(lv, b, false, seq); } catch (e) { m = null; }
      if (!m) { try { m = aiL2(b); } catch (e2) { m = null; } }
      onDone(m);
      return;
    }

    /* 三档各有独立的预算、深度上限、候选宽度与威胁搜索预算。
       实测（12 局相邻对弈，无禁手、黑白各执先六局）：
         求索 vs 登临 2:7（成型）；登临 vs 观游 7:5 —— 观游反而略弱。
         元凶是 VCT：vctSearch 会把普通活三误报成必胜，AI 整局只顾自己冲三、
         不看防守（大乘带 VCT 时 2:10 惨败）。故观游同步去掉 VCT，
         只留更深的 VCF（d12）；大乘保留 d16 VCF + 送杀核验。
         「观游 vs 大乘」此前 4:8 未能复现（第二遍 6:6），两档需重新拉开距离。 */
    var CFG = {
      3: { total: 1400, maxD: 6, startD: 4, node: 120000,
           plan: { 4: 14, 6: 10 },
           vcf: { d: 5, ms: 100, cap: 600, w: 6 }, vct: null },
      4: { total: 2400, maxD: 8, startD: 4, node: 200000,
           plan: { 4: 16, 6: 14, 8: 10 },
           vcf: { d: 12, ms: 300, cap: 3000, w: 14 }, vct: null },
      5: { total: 6000, maxD: 10, startD: 4, node: 420000,
           plan: { 4: 16, 6: 14, 8: 10, 10: 8 },
           vcf: { d: 16, ms: 360, cap: 4000, w: 16 }, vct: null,
           guard: { d: 10, ms: 500, ms2: 60, cap: 900, w: 8, top: 10 } }
    }[lv];
    if (!CFG) CFG = { total: 1400, maxD: 6, startD: 4, node: 120000,
      plan: { 4: 14, 6: 10 }, vcf: { d: 5, ms: 100, cap: 600, w: 6 }, vct: null };

    /* 先找连续冲四的强制胜（VCF），几十毫秒就能定杀；登临起都要算 */
    var vcf = null;
    try {
      vcf = vcfSearch(b, AI_C, CFG.vcf.d, Date.now() + CFG.vcf.ms,
        { n: 0, cap: CFG.vcf.cap, width: CFG.vcf.w });
    } catch (e) { vcf = null; }
    if (vcf) { onDone(vcf); return; }
    /* 观游/大乘再找活三连续威胁（VCT）——这是它们相对登临的质变能力 */
    if (CFG.vct) {
      var vct = null;
      try {
        vct = vctSearch(b, AI_C, CFG.vct.d, Date.now() + CFG.vct.ms,
          { n: 0, cap: CFG.vct.cap, width: CFG.vct.w });
      } catch (e) { vct = null; }
      if (vct) { onDone(vct); return; }
    }

    var pre = genCandidates(b, AI_C, 15);
    var i;
    for (i = 0; i < pre.length; i++) if (pre[i].atk >= FIVE) { onDone(pre[i]); return; }
    for (i = 0; i < pre.length; i++) if (pre[i].def >= FIVE) { onDone(pre[i]); return; }
    for (i = 0; i < pre.length; i++) if (pre[i].atk >= LV4) { onDone(pre[i]); return; }
    for (i = 0; i < pre.length; i++) if (pre[i].atk >= 2 * LV3) { onDone(pre[i]); return; }
    /* 大乘专属「送杀核验」：若某着法之后对手存在连续冲四的必胜（VCF），
       这一手就是把胜利拱手让人。实测大乘执后手时最常输在这种地方 ——
       自己算得再深，也不如先确认「这手之后会不会被对手一路冲四冲死」。
       故对前 top 个候选各做一次对手 VCF 核验，命中的记重罚（2e6，
       高于活四 1e6、低于连五 1e7），让搜索在还有别的着法时不踩这条线。 */
    var unsafe = null;
    if (CFG.guard) {
      /* 送杀核验分片：按「累计计算时间」计预算，不按墙钟 ——
         让出主线程不会减少核验候选数，结果与同步版逐位一致；
         每片约 16ms，真机上不再出现 170ms+ 的冻结。 */
      initZob();              /* doMove/undoMove 会动 Zobrist 表，须先建表 */
      unsafe = {};
      var gd = CFG.guard;
      var gpick = [];
      for (i = 0; i < pre.length && i < gd.top; i++) {
        if (pre[i].atk >= FIVE) break;            /* 自己就成五，不必核验 */
        gpick.push(pre[i]);
      }
      var gi = 0, gspent = 0;
      var guardStep = function () {
        if (dead()) return;
        var sw = Date.now();
        while (gi < gpick.length && gspent < gd.ms) {
          var gc = gpick[gi++];
          var t0 = Date.now();
          doMove(b, gc, AI_C);
          var lose = null;
          try {
            lose = vcfSearch(b, ME_C, gd.d, t0 + gd.ms2,
              { n: 0, cap: gd.cap, width: gd.w });
          } catch (e3) { lose = null; }
          undoMove(b, gc, AI_C);
          if (lose) unsafe[idx(gc.x, gc.y)] = 1;
          gspent += Date.now() - t0;
          if (Date.now() - sw >= 16) { yieldFrame(guardStep); return; }
        }
        beginSearch();
      };
      guardStep();
    } else {
      beginSearch();
    }

    function beginSearch() {
    initZob();
    /* 层内分片：旧写法同步算完一整层（单片冻结 500~650ms），
       现改为每片算到 SLICE_MS 就主动让出主线程，一层跨多片算完，深度不变。 */
    var SLICE_MS = 16;
    var deadline = Date.now() + CFG.total;
    var nodeCount = [0], tt = new Map(), lastGood = null;
    var plan = CFG.plan;
    var maxD = CFG.maxD, depth = CFG.startD;

    var rootBd = b.slice();      /* 原局面：超时/异常后靠它把工作盘洗净 */
    var work = b.slice();        /* 跨片复用的工作盘 */
    function cleanWork() { for (var q = 0; q < work.length; q++) work[q] = rootBd[q]; hashInit(work); }
    var cands = null, ci = 0, alpha = -Infinity, bestC = null, bestV = -Infinity, foundWin = false;
    /* 早停：着法两遍不变且分值无本质变化即收手。门槛按档抬（大乘 8 层、其余 6 层），
       免得顶档在平稳局面里与观游停在同一深度。 */
    var prevC = null, prevV = -Infinity, stopD = (lv >= 5 ? 8 : 6);

    /* 开一层：生成本层候选（与原 searchRoot 同口径） */
    function openLayer() {
      cleanWork();
      cands = genCandidates(work, AI_C, plan[depth] || 8);
      ci = 0; alpha = -Infinity; bestC = null; bestV = -Infinity; foundWin = false;
      return cands.length > 0;
    }
    /* 跑一片：返回 true 表示本层候选全部算完 */
    function runSlice(st, sliceDl, nodeCount) {
      var sliceEnd = Date.now() + SLICE_MS;
      while (ci < cands.length) {
        var c = cands[ci], v;
        if (c.atk >= FIVE) { bestC = c; foundWin = true; return true; }   /* 有杀即走 */
        doMove(work, c, AI_C);
        try { v = -ab(work, ME_C, depth - 1, -Infinity, -alpha, 1, st, sliceDl, nodeCount); }
        catch (e) { cleanWork(); throw e; }   /* TLE 会带"半成品局面"往上抛，须整盘洗净 */
        undoMove(work, c, AI_C);
        if (unsafe && unsafe[idx(c.x, c.y)]) v -= 2000000;   /* 送杀：重的像活四，轻的像连五 */
        if (v > bestV) { bestV = v; bestC = c; }
        if (v > alpha) alpha = v;
        ci++;
        if (Date.now() > sliceEnd) return false;
      }
      return true;
    }
    function finish() {
      onDone(lastGood || bestC || pre[0] || null);
    }

    function step() {
      if (dead()) return;
      try {
        for (;;) {
          if (!cands && !openLayer()) { finish(); return; }
          var st = {
            tt: tt, killers: {}, timedOut: false,
            nodeLimit: nodeCount[0] + CFG.node
          };
          var sliceDl = Math.min(deadline, Date.now() + SLICE_MS);
          var passDone;
          try {
            passDone = runSlice(st, sliceDl, nodeCount);
          } catch (e) {
            if (!(e && e.TIMEUP)) throw e;   /* 真异常交给外层兜底 */
            passDone = false;                /* 超时按"本片到期"处理，下一片接着算 */
          }
          if (foundWin) { onDone(bestC); return; }              /* 找到连五，不必再深算 */
          if (!passDone) {
            if (Date.now() > deadline - 30) { finish(); return; }
            return void yieldFrame(step);
          }
          /* 本层算完：同一着法连坐两遍、分值没有本质变化（未到活四），即认定已定案 */
          if (bestC) {
            if (prevC && prevC.x === bestC.x && prevC.y === bestC.y && depth >= stopD &&
              Math.abs(bestV) < LV4 && Math.abs(bestV - prevV) <= LV3) { onDone(bestC); return; }
            prevC = bestC; prevV = bestV;
            lastGood = bestC;
          }
          if (Date.now() > deadline - 30 || depth >= maxD) { finish(); return; }
          depth += 2;   /* 只走偶数层：奇数层停在「自己走完」，评估会高估进攻 */
          cands = null;                                     /* 下一层重建候选 */
          return void yieldFrame(step);
        }
      } catch (e) {
        finish();   /* 兜底：任何真异常都不许让界面永久停在"AI 思考中" */
      }
    }
    step();
    }
  }

  /* ================= UI ================= */


  module.exports = {
    N: N, EMPTY: EMPTY, BLACK: BLACK, WHITE: WHITE,
    aiMove: aiMove, aiL1: aiL1, aiL2: aiL2, aiL3: aiL3,
    aiDeep: aiDeep, bookSeq: bookSeq,
    evalBoard: evalBoard, evalPoint: evalPoint, fivePoints: fivePoints,
    genCandidates: genCandidates, inB: inB, idx: idx, other: other,
    stonesOn: stonesOn, openFirst: openFirst,
    setSides: function (me, ai) { ME_C = me; AI_C = ai; },
    setOpen: function (o) { OPEN = o; }
  };
})();
