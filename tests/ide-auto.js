/* IDE 真机环境探针：连开发者工具（服务端口 38737 / 自动化端口 9420），在真实 wx 运行时里验存储约束。
   只写 __qa_ 前缀的临时 key，跑完清理，不碰游戏数据。
   前提：微信开发者工具已打开本工程，且「设置 → 安全设置 → 服务端口」为开。

   实测结论（2026-11-19）：小游戏（compileType: game）没有页面栈，
   automator 的 evaluate / callWxMethod 均以 "timeout waiting for automator response" 失败，
   本项目暂不可用 IDE 自动化；保留此脚本作探针，等工具支持后可直接复跑。 */
const automator = require('miniprogram-automator');

const WS = process.env.WS || 'ws://127.0.0.1:9420';
let pass = 0, fail = 0;
function ok(c, msg, extra) {
  if (c) { pass++; console.log('  PASS  ' + msg + (extra === undefined ? '' : '  ' + extra)); }
  else { fail++; console.log('> FAIL  ' + msg + (extra === undefined ? '' : '  ' + extra)); }
}

(async function () {
  let mp;
  try {
    mp = await automator.connect({ wsEndpoint: WS });
  } catch (e) {
    console.log('> FAIL  连不上开发者工具（' + WS + '）：' + e.message);
    console.log('  请确认工具已打开本工程，且服务端口已开启');
    process.exit(1);
  }
  ok(!!mp, '已连上开发者工具');

  const info = await mp.evaluate(() => {
    const i = wx.getStorageInfoSync();
    return { limit: i.limitSize, cur: i.currentSize, keys: (i.keys || []).length };
  });
  ok(info && info.limit > 0, '真实环境能读到 limitSize', JSON.stringify(info));
  ok(info.limit >= 10240, '容量上限不少于 10MB（KB 计）', info.limit);

  const over1m = await mp.evaluate(() => {
    try { wx.setStorageSync('__qa_big', 'x'.repeat(1024 * 1024 + 100)); return 'ok'; }
    catch (e) { return 'throw'; }
  });
  ok(over1m === 'throw', '单 key 超 1MB 被微信拒绝', over1m);

  const fill = await mp.evaluate(() => {
    let n = 0;
    try {
      for (let i = 0; i < 80; i++) { wx.setStorageSync('__qa_' + i, 'y'.repeat(200 * 1024)); n++; }
    } catch (e) {}
    const i = wx.getStorageInfoSync();
    return { wrote: n, cur: i.currentSize, limit: i.limitSize };
  });
  ok(fill.wrote < 80, '写满后被拒，不是无限写', JSON.stringify(fill));
  ok(fill.cur <= fill.limit, 'currentSize 不超过 limitSize', fill.cur + '/' + fill.limit);

  const after = await mp.evaluate(() => {
    try {
      wx.setStorageSync('__qa_after', 'z'.repeat(300 * 1024));
      return 'ok';
    } catch (e) { return 'throw'; }
  });
  ok(after === 'throw', '写满后新写入仍被拒', after);

  const clean = await mp.evaluate(() => {
    const i = wx.getStorageInfoSync();
    let n = 0;
    (i.keys || []).forEach(k => {
      if (k.indexOf('__qa_') === 0) { try { wx.removeStorageSync(k); n++; } catch (e) {} }
    });
    return n;
  });
  ok(clean > 0, '探针 key 已清理', clean);

  const left = await mp.evaluate(() => {
    const i = wx.getStorageInfoSync();
    return (i.keys || []).filter(k => k.indexOf('__qa_') === 0).length;
  });
  ok(left === 0, '清理后没有残留', left);

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
