/* 分片让出校验
   起因：真机大乘档长考期整屏无响应 5.4 秒。两条根因——
     1) 每片算完用 setTimeout(step, 0) 自我排队，宏任务队列永不落空，
        触摸事件与渲染帧排不上号，长考期间点哪儿都没反应；
     2) ab 每 2048 节点才校一次时钟，单片可连跑 269ms 才回头看表。
   本脚本把两条都锁住：让出间隔必须 >= 16ms，单片阻塞必须 < 200ms。 */
const path = require('path');
const fs = require('fs');
const E = require(path.resolve(__dirname, '../engine/gomoku-core.js'));
const N = E.N;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

/* 与 check-gomoku-levels 同一套 SPARSE 局面：十二颗孤立子，已过开局段且无战术早退，
   能把大乘档逼到跑满预算的分层搜索 */
const SPARSE = [[0, 0], [0, 3], [3, 0], [3, 3], [6, 0], [6, 3],
  [9, 0], [9, 3], [12, 0], [12, 3], [0, 12], [12, 9]];

const b = new Array(N * N).fill(0);
SPARSE.forEach(function (p, i) { b[p[1] * N + p[0]] = (i % 2 === 0) ? E.BLACK : E.WHITE; });
E.setSides(E.BLACK, E.WHITE);

/* 拦截 setTimeout，只记参数，不改行为 */
const delays = [];
const origST = global.setTimeout;
global.setTimeout = function (fn, ms) {
  delays.push(ms === undefined ? 0 : ms);
  return origST.call(this, fn, ms);
};

let maxGap = 0, last = Date.now(), beats = 0;
const hb = setInterval(function () {
  const now = Date.now();
  if (now - last > maxGap) maxGap = now - last;
  last = now;
  beats++;
}, 4);

const t0 = Date.now();
E.aiDeep(5, b.slice(), null, function (mv) {
  const ms = Date.now() - t0;
  clearInterval(hb);
  global.setTimeout = origST;

  ok(!!mv && mv.x >= 0 && mv.x < N && mv.y >= 0 && mv.y < N, '大乘档出着合法',
    mv ? (mv.x + ',' + mv.y) : 'null');
  ok(ms >= 4500, '确实跑满了分层搜索', ms + 'ms');
  ok(delays.length >= 10, '确实按片让出，而非一次算完', delays.length + ' 片');

  const small = delays.filter(function (d) { return d < 16; });
  ok(small.length === 0, '每次让出都不少于 16ms（不饿死渲染与触摸）',
    small.length ? ('有 ' + small.length + ' 次 ' + small.join('/')) : '全部 ' + delays[0] + 'ms');

  ok(maxGap < 200, '单片连续阻塞控制在 200ms 以内', maxGap + 'ms');

  /* ---- 静态扫描：五个引擎都不许再用 0ms 让出 ----
     运行时验证只能覆盖五子棋这一条路径，其余四棋要驱动完整对局才采得到分片，
     成本高且仍可能漏掉某条分支。0ms 让出是死代码级错误，直接扫源码更彻底：
     谁把 16 改回 0，这里立刻红。注释行跳过，避免说明文字误伤。 */
  const FILES = ['gomoku-core.js', 'chess.js', 'xiangqi.js', 'reversi.js', 'go.js'];
  const BAD = /setTimeout\s*\(\s*[A-Za-z_$][\w$]*\s*,\s*0\s*\)/;
  const GOOD = /yieldFrame\s*\(|setTimeout\s*\(\s*[A-Za-z_$][\w$]*\s*,\s*16\s*\)/;
  const dir = path.resolve(__dirname, '../engine');

  const hits = [];
  const missing = [];
  FILES.forEach(function (f) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    if (!GOOD.test(src)) missing.push(f);
    /* 先整体剥掉块注释与整行行注释再扫：本工程的多行注释中间行不以 * 开头，
       逐行判断会把说明文字当代码。行尾注释留着无妨，它们跟在真代码后面。 */
    const code = src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^[ \t]*\/\/.*$/gm, '');
    if (BAD.test(code)) hits.push(f);
  });

  ok(hits.length === 0, '五个引擎均无 0ms 让出（会饿死触摸与渲染）',
    hits.length ? hits.join('  ') : '全部走一帧');
  ok(missing.length === 0, '五个引擎都接上了 >=16ms 的让出',
    missing.length ? ('缺 ' + missing.join(' ')) : FILES.length + ' 个齐全');

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}, function () { return true; });

/* 兜底：20 秒还没回调视为卡死 */
origST(function () {
  console.log('FAIL  搜索未在 20 秒内回调');
  console.log('\n结果: ' + pass + ' 通过, ' + (fail + 1) + ' 失败');
  process.exit(1);
}, 20000);
