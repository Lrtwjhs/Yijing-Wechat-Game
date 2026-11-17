/* 真机自检模块的离屏校验
   自检本身要能在真机上跑，先得保证它不会自己把自己跑崩：
   局面造得对、八手能收尾、计时确实在记、报告能画出来。
   这里只验管道与结构，真实帧率当然只能真机给。 */
const path = require('path');
const HZ = require('./harness.js');

const { wx } = HZ.makeWx();
/* harness 的 vibrateShort 是空函数，不会回执；这里补上回调，才能验到计数链路 */
wx.vibrateShort = function (o) { if (o && o.success) o.success(); };
global.wx = wx;
if (typeof global.requestAnimationFrame !== 'function') {
  global.requestAnimationFrame = function (fn) {
    return setTimeout(function () { fn(Date.now()); }, 16);
  };
}

const SC = require(path.join(HZ.ROOT, 'core/selfcheck.js'));
const E = require(path.join(HZ.ROOT, 'engine/gomoku-core.js'));
const N = E.N;

const { ok, eq, title, done } = HZ;

(async function () {
  title('局面');
  const b = SC.makeBoard();
  eq(b.length, N * N, '棋盘是一整块 N×N');
  const stones = b.filter(v => v !== 0).length;
  eq(stones, SC.SPARSE.length, '落子数与局面表一致');
  ok(b[0 * N + 0] === E.BLACK, '首子为黑');
  ok(b[3 * N + 0] === E.WHITE, '次子为白');

  title('跑一轮（1 手）');
  const scr = HZ.screen();
  const S0 = SC._S;
  S0.t0 = 0;
  const h = SC.run({ ctx: scr.g, win: { W: HZ.W, H: HZ.H, DPR: HZ.DPR }, plies: 1 });
  ok(!!h, 'run 返回句柄');

  /* 等它自己走完：aiDeep 是分片异步的，最多给它 12 秒 */
  const t0 = Date.now();
  while (!SC._S.done && Date.now() - t0 < 12000) {
    await new Promise(r => setTimeout(r, 100));
  }
  const S = SC._S;

  ok(S.done, '一轮能自己收尾', '耗时 ' + (Date.now() - t0) + 'ms');
  eq(S.ply, 1, '只走一手');
  ok(S.moveMs.length === 1 && S.moveMs[0] > 0, '记下了这一手的耗时', S.moveMs.join(','));
  ok(S.stones === SC.SPARSE.length + 1, '子数加一', S.stones);
  eq(S.err, '', '没有报错');
  ok(S.beat.n > 0, '心跳在走', S.beat.n + ' 拍');
  ok(S.beat.max >= 0, '记下了最大心跳间隔', S.beat.max + 'ms');
  ok(S.raf.ok && S.raf.n > 0, 'rAF 计时在跑', S.raf.n + ' 帧');
  eq(S.snd.n, 1, '落一手试一次音效');
  ok(S.vib.ok + S.vib.no === 1, '震动也试了一次', '成 ' + S.vib.ok + ' / 败 ' + S.vib.no);

  title('报告能画出来');
  let threw = '';
  try { h.draw(); } catch (e) { threw = String((e && e.message) || e); }
  eq(threw, '', 'draw 不抛错');

  /* 报告不是黑屏：取一列像素，应当有明显亮于背景的点（文字） */
  const d = scr.g.getImageData(0, 0, Math.round(HZ.W * HZ.DPR), Math.round(HZ.H * HZ.DPR)).data;
  let lit = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 120) lit++;
  ok(lit > 500, '屏上确实有字（亮点计数）', lit);

  h.stop();
  done();
})();
