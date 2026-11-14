#!/usr/bin/env node
/* 弈境 · 开发者工具命令行助手
 *
 * 前提：微信开发者工具已经打开（服务端口开着，且已登录）。
 * 用法：
 *   node tools/dev.js status     看 IDE 是否在跑、CLI 能否连上、是否登录
 *   node tools/dev.js open       把本项目开到 IDE 里（不用手点导入）
 *   node tools/dev.js build      编译 + 出真机预览二维码 + 报包体积（兼作编译门禁）
 *   node tools/dev.js log [n]    最近日志里的错误行，默认 20 条
 *   node tools/dev.js quit       关闭 IDE
 *
 * 换机器时改 CLI_PATH 或设环境变量 YJ_IDE_CLI。
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CLI_PATH = process.env.YJ_IDE_CLI ||
  'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat';
const PROJ = path.resolve(__dirname, '..');
const OUT_DIR = path.join(PROJ, '_preview');
const QR = path.join(OUT_DIR, 'qr.png');
const INFO = path.join(OUT_DIR, 'qr-info.json');
const LOG_ROOT = path.join(os.homedir(), 'AppData', 'Local', '微信开发者工具', 'User Data');

function call(args) {
  return new Promise(function (resolve) {
    const line = '"' + CLI_PATH + '" ' + args + ' --lang zh';
    const p = spawn(line, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '';
    p.stdout.on('data', d => { buf += d.toString('utf8'); });
    p.stderr.on('data', d => { buf += d.toString('utf8'); });
    p.on('exit', code => resolve({ code: code, out: buf }));
    p.on('error', e => resolve({ code: -1, out: e.message }));
  });
}

/* CLI 输出里判定失败只看这几种关键词，退出码不可靠（cli.bat 常返回 0） */
function failed(r) {
  return /service port disabled|服务端口已关闭|not login|未登录|error|失败/i.test(r.out) &&
         !/[√✔]/.test(r.out);
}

function need() {
  console.log('✗ 连不上开发者工具。请先双击打开微信开发者工具，并确认「设置 → 安全设置 → 服务端口」是开的。');
  process.exit(2);
}

async function status() {
  const r = await call('islogin');
  if (/service port disabled|服务端口已关闭/.test(r.out)) need();
  const logged = /"login"\s*:\s*true/.test(r.out);
  const port = (r.out.match(/127\.0\.0\.1:(\d+)/) || [])[1] || '?';
  console.log('IDE 服务端口  ' + port);
  console.log('登录状态      ' + (logged ? '已登录（可出预览码、可上传）' : '未登录（只能用 open，不能 preview/upload）'));
  return logged;
}

async function open() {
  const r = await call('open --project "' + PROJ + '"');
  if (/service port disabled/.test(r.out)) need();
  if (r.code === 0) console.log('✓ 项目已在开发者工具中打开：' + PROJ);
  else { console.log('✗ 打开失败（退出码 ' + r.code + '）'); console.log(r.out.slice(-500)); process.exit(1); }
}

async function build() {
  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });
  if (fs.existsSync(QR)) fs.unlinkSync(QR);
  if (fs.existsSync(INFO)) fs.unlinkSync(INFO);

  const r = await call('preview --project "' + PROJ + '" --qr-format image' +
    ' --qr-output "' + QR + '" --info-output "' + INFO + '"');
  if (/service port disabled/.test(r.out)) need();

  if (r.code !== 0 || !fs.existsSync(QR)) {
    console.log('✗ 编译/预览失败（退出码 ' + r.code + '）');
    const bad = r.out.split(/\r?\n/).filter(l => /error|错误|failed|失败/i.test(l)).slice(0, 15);
    (bad.length ? bad : [r.out.slice(-800)]).forEach(l => console.log('  ' + l.trim()));
    process.exit(1);
  }

  console.log('✓ 编译通过');
  if (fs.existsSync(INFO)) {
    try {
      const info = JSON.parse(fs.readFileSync(INFO, 'utf8'));
      const total = info.size && info.size.total;
      if (total) {
        const mb = (total / 1048576).toFixed(2);
        const pct = (total / 4194304 * 100).toFixed(0);
        console.log('  包体积 ' + total + ' 字节（' + mb + ' MB，占主包 4 MB 的 ' + pct + '%）');
      }
    } catch (e) { /* info 坏了不影响主结论 */ }
  }
  console.log('✓ 真机预览码 ' + QR);
}

function latestLog() {
  if (!fs.existsSync(LOG_ROOT)) return null;
  let newest = null;
  for (const hash of fs.readdirSync(LOG_ROOT)) {
    const dir = path.join(LOG_ROOT, hash, 'WeappLog', 'logs');
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.log')) continue;
      const full = path.join(dir, f);
      const st = fs.statSync(full);
      if (!st.size) continue;
      if (!newest || st.mtimeMs > newest.mtime) newest = { file: full, mtime: st.mtimeMs, size: st.size };
    }
  }
  return newest;
}

function log(n) {
  const f = latestLog();
  if (!f) { console.log('没找到 IDE 日志'); return; }
  const lines = fs.readFileSync(f.file, 'utf8').split(/\r?\n/);
  /* 只认带时间戳的正式日志行；对象 dump 之类多行噪声一律丢掉 */
  const NOISE = /BackendInitEnv\] HELLO|MessagePortMain|Crashpad|DEP0040|_owner:|_store:|_deliveryQueue:|_disposed|_toDispose/;
  const hits = lines.filter(function (l) {
    if (!/^\[\d{4}-\d{2}-\d{2} /.test(l)) return false;
    if (NOISE.test(l)) return false;
    return /\[ERROR\]|SyntaxError|Cannot find module|编译失败|invalid file/i.test(l);
  });
  console.log('日志 ' + path.basename(f.file) + '（' + Math.round(f.size / 1024) + ' KB，共 ' + lines.length + ' 行）');
  if (!hits.length) { console.log('  没有错误行'); return; }
  hits.slice(-(n || 20)).forEach(function (l) {
    /* 丢掉长路径，只留时间、来源与正文 */
    const m = l.match(/^\[([^\]]+)\].*?\]\[(\w+)\].*?\]\s*(.*)$/);
    console.log('  ' + (m ? m[1].slice(11, 19) + ' [' + m[2] + '] ' + m[3] : l).slice(0, 190));
  });
}

(async function () {
  const cmd = process.argv[2] || 'status';
  if (!fs.existsSync(CLI_PATH)) {
    console.log('✗ 找不到开发者工具 CLI：' + CLI_PATH + '\n  用环境变量 YJ_IDE_CLI 指到 cli.bat 的实际位置。');
    process.exit(2);
  }
  if (cmd === 'status') await status();
  else if (cmd === 'open') await open();
  else if (cmd === 'build') await build();
  else if (cmd === 'log') log(parseInt(process.argv[3], 10) || 20);
  else if (cmd === 'quit') { const r = await call('quit'); console.log(r.code === 0 ? '✓ 已关闭' : '✗ 关闭失败'); }
  else console.log('用法：node tools/dev.js [status|open|build|log|quit]');
})().catch(e => { console.log('✗ ' + e.message); process.exit(3); });
