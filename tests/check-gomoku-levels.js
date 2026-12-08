/* 五子棋高档校验：三档以上真的走分层搜索，档差落在深度与预算上，不是改个数字
   一、core 导出与空盘 / 开局 / 中盘三条路径
   二、预算与深度按档递增（登临 ~0.5s、大乘跑满 6s）
   三、alive 放弃：悔棋 / 重开时搜索就地收手，不再回调
   四、源码断言：maxLevel 为 5、aiTurn 走 aiDeep、悔棋调侃接上 */
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const E = require(path.join(ROOT, 'engine/gomoku-core.js'));
const Open = require(path.join(ROOT, 'engine/open.js'));
const N = E.N;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

E.setSides(E.BLACK, E.WHITE);
E.setOpen(Open.create());

function blank() { return new Array(N * N).fill(0); }

/* 十二手孤悬局面：同线最近距离隔一格，无活三无冲四，必进分层搜索 */
const SPARSE = [[0, 0], [0, 3], [3, 0], [3, 3], [6, 0], [6, 3],
  [9, 0], [9, 3], [12, 0], [12, 3], [0, 12], [12, 9]];

function sparseBoard() {
  const b = blank();
  SPARSE.forEach(function (p, i) { b[p[1] * N + p[0]] = (i % 2 === 0) ? E.BLACK : E.WHITE; });
  return b;
}

/* 跑一次分层搜索，返回 { mv, ms, calls }；aliveMs 到点后置假，测「就地收手」 */
function think(lv, b, aliveMs) {
  return new Promise(function (resolve) {
    const t = Date.now();
    let calls = 0;
    let alive = true;
    if (aliveMs) {
      setTimeout(function () { alive = false; }, aliveMs);
      /* 放弃后不该再有回调：等一个宽限期就收，不必等满 20 秒 */
      setTimeout(function () {
        clearTimeout(guard);
        resolve({ mv: null, ms: Date.now() - t, calls: calls, timeout: false, gaveUp: true });
      }, aliveMs + 800);
    }
    const guard = setTimeout(function () {
      resolve({ mv: null, ms: Date.now() - t, calls: calls, timeout: true });
    }, 20000);
    E.aiDeep(lv, b, null, function (mv) {
      calls++;
      clearTimeout(guard);
      resolve({ mv: mv, ms: Date.now() - t, calls: calls, timeout: false });
    }, aliveMs ? function () { return alive; } : null);
  });
}

function legal(mv, b) {
  return !!mv && mv.x >= 0 && mv.x < N && mv.y >= 0 && mv.y < N && b[mv.y * N + mv.x] === 0;
}

(async function () {
  /* ---- 一、导出与 API ---- */
  ok(typeof E.aiDeep === 'function', 'core 导出 aiDeep');
  ok(typeof E.bookSeq === 'function', 'core 导出 bookSeq');
  ok(E.bookSeq([{ x: 3, y: 4 }, { x: 5, y: 6 }]).join('|') === '3,4|5,6',
    'bookSeq 把 {x,y} 转成 [x,y]（开局库查谱要这个格式）',
    JSON.stringify(E.bookSeq([{ x: 3, y: 4 }, { x: 5, y: 6 }])));

  /* 空盘：直接给本局手气的首手，不进搜索 */
  const empty = blank();
  const fresh = await think(5, empty.slice(), 0);
  const first = E.openFirst(empty);
  ok(fresh.calls === 1, '空盘只回调一次');
  ok(fresh.mv && fresh.mv.x === first.x && fresh.mv.y === first.y, '空盘落本局手气首手',
    fresh.mv ? (fresh.mv.x + ',' + fresh.mv.y) : 'null');
  ok(fresh.ms < 200, '空盘不走搜索，秒回', fresh.ms + 'ms');

  /* 开局十手内：走近似等价变着，同样秒回 */
  const early = blank();
  [[7, 7], [7, 8], [8, 6], [6, 8]].forEach(function (p, i) {
    early[p[1] * N + p[0]] = (i % 2 === 0) ? E.BLACK : E.WHITE;
  });
  const openMove = await think(4, early.slice(), 0);
  ok(legal(openMove.mv, early), '开局段落点合法', openMove.mv ? (openMove.mv.x + ',' + openMove.mv.y) : 'null');
  ok(openMove.ms < 300, '开局段走变着，不进搜索', openMove.ms + 'ms');

  /* ---- 二、中盘：三档都出着，且预算按档递增 ---- */
  const base = sparseBoard();
  const r3 = await think(3, base.slice(), 0);
  ok(legal(r3.mv, base), '登临出着合法', r3.mv ? (r3.mv.x + ',' + r3.mv.y) : 'null');
  ok(r3.ms > 100, '登临确实进了搜索', r3.ms + 'ms');
  ok(r3.ms < 3000, '登临在预算内收手', r3.ms + 'ms');

  const r4 = await think(4, base.slice(), 0);
  ok(legal(r4.mv, base), '观游出着合法', r4.mv ? (r4.mv.x + ',' + r4.mv.y) : 'null');
  ok(r4.ms > 100, '观游确实进了搜索', r4.ms + 'ms');
  ok(r4.ms < 4000, '观游在预算内收手', r4.ms + 'ms');

  const r5 = await think(5, base.slice(), 0);
  ok(legal(r5.mv, base), '大乘出着合法', r5.mv ? (r5.mv.x + ',' + r5.mv.y) : 'null');
  ok(r5.ms > 1500, '大乘用足了更长的预算（档差落在搜索上）', r5.ms + 'ms');
  ok(r5.ms < 9000, '大乘不超预算', r5.ms + 'ms');
  console.log('      三档用时：登临 ' + r3.ms + 'ms / 观游 ' + r4.ms + 'ms / 大乘 ' + r5.ms + 'ms');

  /* ---- 三、入参不被污染 ---- */
  const dirty = sparseBoard();
  const before = dirty.join('');
  const rIn = await think(3, dirty, 0);
  ok(legal(rIn.mv, dirty), '入参副本上出着合法');
  ok(dirty.join('') === before, '调用后盘面原样归还（搜完即洗盘）');

  /* ---- 四、alive 放弃：中途悔棋不再回调 ---- */
  const ab = await think(5, sparseBoard(), 120);
  ok(ab.calls === 0, 'alive 置假后不再回调', 'calls=' + ab.calls);
  ok(ab.ms < 3000, '放弃在下一片内生效，不必等满预算', ab.ms + 'ms');

  /* ---- 五、源码断言：接线真的接上了 ---- */
  const view = fs.readFileSync(path.join(ROOT, 'engine/gomoku.js'), 'utf8');
  const core = fs.readFileSync(path.join(ROOT, 'engine/gomoku-core.js'), 'utf8');
  const play = fs.readFileSync(path.join(ROOT, 'screens/play.js'), 'utf8');
  ok(/const maxLevel = 5;/.test(view), '对局档位上限为五档');
  ok(/E\.aiDeep\(/.test(view), 'aiTurn 走分层搜索');
  ok(/function seqPath\(\)/.test(view), '手顺转坐标数组（开局库查谱用）');
  ok(/E\.aiMove\(level, board, false, path\)/.test(view), '低两档仍走静态启发，且喂坐标数组');
  ok(/aiDeep: aiDeep/.test(core), 'core 把 aiDeep 挂上导出');
  ok(/Persona\.taunt\('undo'\)/.test(play), '悔棋调侃接上');
  ok(/blocks\.length && Math\.random\(\) < 0\.5/.test(core), '入微堵四率回到陪练档（50%）');
  ok(/Math\.min\(18, cands\.length\)/.test(core), '入微随机池放宽到 18，弱于其余棋种的 1 档定位');
  ok(/self\.freshGame = true;/.test(play) && /self\.lastSaveMoves = -1;/.test(play),
    '新局复位悔棋基线，首档不误判');

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
