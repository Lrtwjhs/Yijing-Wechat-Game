/* 诊断：大乘档单次同步块有多长（真机自检报 206ms）
   做法与真机自检一致：8ms 心跳盯着主线程，aiDeep 期间心跳最长空档 = 一次同步块。
   离屏绝对数比真机快，看的是「长块出在哪一段」与各段占比。 */
const path = require('path');
const E = require(path.join(__dirname, '..', 'engine/gomoku-core.js'));
const N = E.N;

const SPARSE = [[0, 0], [0, 3], [3, 0], [3, 3], [6, 0], [6, 3],
  [9, 0], [9, 3], [12, 0], [12, 3], [0, 12], [12, 9]];

function boardOf(list) {
  const b = new Array(N * N).fill(0);
  list.forEach(function (p, i) { b[p[1] * N + p[0]] = (i % 2 === 0) ? E.BLACK : E.WHITE; });
  return b;
}

function run(name, stones, lv) {
  return new Promise(function (resolve) {
    const b = boardOf(stones);
    let last = Date.now(), max = 0, t0 = Date.now(), firstBlock = 0, ticks = 0;
    const timer = setInterval(function () {
      const n = Date.now();
      const gap = n - last;
      last = n;
      ticks++;
      if (gap > max) max = gap;
    }, 8);

    E.setSides(E.WHITE, E.BLACK);
    E.aiDeep(lv, b, null, function (mv) {
      const total = Date.now() - t0;
      clearInterval(timer);
      if (!firstBlock) firstBlock = max;
      console.log(name.padEnd(16) + ' 总 ' + String(total).padStart(5) + 'ms  最长同步块 ' +
        String(max).padStart(4) + 'ms  心跳 ' + ticks + ' 次  着法 ' + (mv ? mv.x + ',' + mv.y : 'null'));
      resolve(max);
    }, function () { return true; });
  });
}

(async function () {
  console.log('离屏基线（真机约为这里的 4~6 倍）\n');
  await run('空盘', [], 5);
  await run('大乘 稀疏12子', SPARSE, 5);
  await run('大乘 稀疏12子 第2次', SPARSE, 5);
  await run('观游 稀疏12子', SPARSE, 4);
  await run('登临 稀疏12子', SPARSE, 3);

  /* 单独量 VCF 与候选生成：大乘 VCF 预算 360ms 是同步跑的，
     若它一段就把心跳按住，就是真机 206ms 的来源 */
  const t = Date.now();
  E.setSides(E.WHITE, E.BLACK);
  run('前三档对比完', SPARSE, 5).then(function () {
    console.log('\n说明：同步块 >100ms 的档位，需要把该段也改成按片让出');
    process.exit(0);
  });
})();
