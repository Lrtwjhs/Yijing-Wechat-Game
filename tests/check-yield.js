/* 分片让出校验
   起因：真机大乘档长考期整屏无响应 5.4 秒。两条根因——
     1) 每片算完用 setTimeout(step, 0) 自我排队，宏任务队列永不落空，
        触摸事件与渲染帧排不上号，长考期间点哪儿都没反应；
     2) ab 每 2048 节点才校一次时钟，单片可连跑 269ms 才回头看表。
   本脚本把两条都锁住：让出间隔必须 >= 16ms，单片阻塞必须 < 200ms。 */
const path = require('path');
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

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}, function () { return true; });

/* 兜底：20 秒还没回调视为卡死 */
origST(function () {
  console.log('FAIL  搜索未在 20 秒内回调');
  console.log('\n结果: ' + pass + ' 通过, ' + (fail + 1) + ' 失败');
  process.exit(1);
}, 20000);
