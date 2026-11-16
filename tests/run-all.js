/* 一把跑完全部校验：逐个起子进程，汇总通过数，有失败即非零退出。
   用法：npm test（或 node tests/run-all.js）；单个脚本也可直接 node tests/check-xxx.js */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const here = __dirname;
const list = fs.readdirSync(here)
  .filter(f => /^(smoke|check)[\w-]*\.js$/.test(f))
  .sort();

let total = 0, failed = 0;
const rows = [];

for (const f of list) {
  const r = spawnSync(process.execPath, [f], { cwd: here, encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  const m = /结果: (\d+) 通过, (\d+) 失败/.exec(out);
  const pass = m ? +m[1] : 0;
  const fail = m ? +m[2] : -1;
  total += pass;
  if (fail !== 0) failed++;
  rows.push([f.replace(/\.js$/, ''), m ? pass : '—', m ? fail : '运行出错']);
  if (!m) {
    console.log('\n### ' + f + ' 未能跑完：\n' + out.split('\n').slice(-12).join('\n'));
  }
}

const w = Math.max(...rows.map(r => r[0].length));
for (const [name, p, f] of rows) {
  console.log(name.padEnd(w) + '  ' + String(p).padStart(4) + ' 通过' + (f === 0 ? '' : '  ' + f + ' 失败'));
}
console.log('\n共 ' + list.length + ' 个脚本，' + total + ' 项通过，' + (failed ? failed + ' 个脚本有失败' : '零失败'));
process.exit(failed ? 1 : 0);
