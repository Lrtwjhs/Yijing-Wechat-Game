#!/usr/bin/env node
/* 弈境 · 真机操作助手
 *
 * 屏幕上的一切操作都走这里，不假手于人。坐标一律用「逻辑像素」给，
 * 内部按屏幕密度换算——小游戏的画布坐标就是逻辑像素，两者对得上。
 *
 * 用法：
 *   node tools/device.js info                     设备尺寸、密度、缩放比
 *   node tools/device.js tap <lx> <ly>            点一下（逻辑坐标）
 *   node tools/device.js swipe <x1> <y1> <x2> <y2> [ms]
 *   node tools/device.js key <CODE>               按键，如 BACK / HOME
 *   node tools/device.js ui [filter]              抓界面树，列 text/desc/bounds（逻辑坐标）
 *   node tools/device.js px <lx> <ly> [r]         采样一点的颜色（可给半径算均色）
 *   node tools/device.js shot <name>              截屏存 tests/out/device/<name>.png（不进对话）
 *   node tools/device.js wait <text> [timeoutMs]  等某段文字出现
 *   node tools/device.js lock                     看当前前台应用
 */
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const OUT = path.join(__dirname, '..', 'tests', 'out', 'device');

function adb(args, opts) {
  const o = Object.assign({ encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 }, opts || {});
  return execFileSync('adb', args, o);
}
function sh(cmd) {
  return adb(['shell', cmd]).toString('utf8');
}

function hex(c) {
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/* 物理/逻辑 = density/160，Mi 10 是 440/160 = 2.75 */
let SCALE = null;
function scale() {
  if (SCALE) return SCALE;
  const d = /Physical density: (\d+)/.exec(sh('wm density'));
  SCALE = d ? parseInt(d[1], 10) / 160 : 1;
  return SCALE;
}

function currentApp() {
  const m = /mCurrentFocus=Window\{[^ ]+ [^ ]+ ([^}]+)\}/.exec(sh('dumpsys window | grep mCurrentFocus'));
  return m ? m[1] : '(未知)';
}

function dumpUi() {
  sh('uiautomator dump /sdcard/yj_ui.xml 2>/dev/null || uiautomator dump');
  const xml = sh('cat /sdcard/yj_ui.xml');
  const out = [];
  const re = /<node\b([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(xml))) {
    const a = m[1];
    const text = (/\btext="([^"]*)"/.exec(a) || [])[1] || '';
    const desc = (/\bcontent-desc="([^"]*)"/.exec(a) || [])[1] || '';
    const bounds = (/\bbounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(a) || []);
    const cls = (/\bclass="([^"]*)"/.exec(a) || [])[1] || '';
    const click = /\bclickable="true"/.test(a);
    if (!bounds.length) continue;
    if (!text && !desc && !click) continue;
    const s = scale();
    out.push({
      text: text, desc: desc, cls: cls.replace(/^android\.widget\./, ''),
      click: click,
      x: Math.round(+bounds[1] / s), y: Math.round(+bounds[2] / s),
      w: Math.round((+bounds[3] - bounds[1]) / s), h: Math.round((+bounds[4] - bounds[2]) / s)
    });
  }
  return out;
}

function screenshot() {
  return adb(['exec-out', 'screencap', '-p']);
}

function pixel(buf, lx, ly, r) {
  const { loadImage, createCanvas } = require(path.join(__dirname, '..', 'tests', 'node_modules', '@napi-rs', 'canvas'));
  return loadImage(buf).then(function (img) {
    const cv = createCanvas(img.width, img.height);
    const g = cv.getContext('2d');
    g.drawImage(img, 0, 0);
    const s = scale();
    const cx = Math.round(lx * s), cy = Math.round(ly * s);
    const rad = r || 0;
    const d = g.getImageData(cx - rad, cy - rad, rad * 2 + 1, rad * 2 + 1).data;
    let rr = 0, gg = 0, bb = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { rr += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; }
    rr = Math.round(rr / n); gg = Math.round(gg / n); bb = Math.round(bb / n);
    return { hex: '#' + [rr, gg, bb].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase(), r: rr, g: gg, b: bb, img: img };
  });
}

const cmd = process.argv[2];
const a = process.argv.slice(3);

(async function () {
  switch (cmd) {
    case 'info': {
      const s = scale();
      const raw = sh('wm size');
      const all = raw.match(/(\d+)x(\d+)/g) || [];
      const last = (all[all.length - 1] || '0x0').split('x');
      console.log('物理 ' + last[0] + 'x' + last[1] + '，密度 ' + Math.round(s * 160) + '，缩放 ' + s);
      console.log('逻辑 ' + Math.round(+last[0] / s) + 'x' + Math.round(+last[1] / s));
      console.log('前台 ' + currentApp());
      break;
    }
    case 'tap':
      sh('input tap ' + Math.round(+a[0] * scale()) + ' ' + Math.round(+a[1] * scale()));
      break;
    case 'swipe':
      sh('input swipe ' + [+a[0], +a[1], +a[2], +a[3]].map(v => Math.round(v * scale())).join(' ')
        + ' ' + (a[4] || 300));
      break;
    case 'key':
      sh('input keyevent ' + a[0]);
      break;
    case 'ui': {
      const list = dumpUi().filter(n => !a[0] || (n.text + n.desc).indexOf(a[0]) >= 0 || n.cls.indexOf(a[0]) >= 0);
      list.forEach(n => {
        console.log((n.click ? '[可点] ' : '       ') + (n.text ? '「' + n.text + '」' : '') + (n.desc ? '(' + n.desc + ')' : '')
          + '  ' + n.cls + '  @' + n.x + ',' + n.y + '  ' + n.w + 'x' + n.h);
      });
      if (!list.length) console.log('（没有匹配节点）');
      break;
    }
    case 'px': {
      const p = await pixel(screenshot(), +a[0], +a[1], a[2] ? +a[2] : 0);
      console.log('(' + a[0] + ',' + a[1] + ') ' + p.hex + '  rgb(' + p.r + ',' + p.g + ',' + p.b + ')');
      break;
    }
    /* 沿一条线逐点采样，颜色跳出阈值就报「边界」。用来量胶囊、卡片、分割线的实际位置：
       全程只截一次图，比反复调 px 快得多。 */
    case 'scan': {
      const { loadImage, createCanvas } = require(path.join(__dirname, '..', 'tests', 'node_modules', '@napi-rs', 'canvas'));
      const img = await loadImage(screenshot());
      const cv = createCanvas(img.width, img.height);
      const g = cv.getContext('2d');
      g.drawImage(img, 0, 0);
      const s = scale();
      const x1 = +a[0], y1 = +a[1], x2 = +a[2], y2 = +a[3];
      const tol = a[4] ? +a[4] : 12;
      const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) || 1;
      let prev = null;
      const marks = [];
      for (let i = 0; i <= n; i++) {
        const lx = x1 + (x2 - x1) * i / n;
        const ly = y1 + (y2 - y1) * i / n;
        const d = g.getImageData(Math.round(lx * s), Math.round(ly * s), 1, 1).data;
        const c = [d[0], d[1], d[2]];
        if (prev && (Math.abs(c[0] - prev[0]) + Math.abs(c[1] - prev[1]) + Math.abs(c[2] - prev[2]) > tol)) {
          marks.push({ at: lx.toFixed(1) + ',' + ly.toFixed(1), from: hex(prev), to: hex(c) });
        }
        prev = c;
      }
      marks.forEach(m => console.log('  变化 @' + m.at + '  ' + m.from + ' → ' + m.to));
      if (!marks.length) console.log('  全程无变化（容差 ' + tol + '）');
      break;
    }
    /* 点一下，然后连拍直到指定区域真的变了，报出耗时。
       用来量「AI 长考时界面还灵不灵」：先取基准帧再点，所以测到的是
       点击之后的第一次重绘，而不是点击前就有的动画。
       区域默认整屏去掉状态栏（时钟每分钟跳一次，会把静止画面判成在动）。 */
    case 'rtap': {
      const { loadImage, createCanvas } = require(path.join(__dirname, '..', 'tests', 'node_modules', '@napi-rs', 'canvas'));
      const x = +a[0], y = +a[1], ms = a[2] ? +a[2] : 12000;
      const s = scale();
      const full = a.length < 7;
      const reg = full ? [0, 0, 0, 0] : [+a[3], +a[4], +a[5], +a[6]];
      async function sig() {
        const img = await loadImage(screenshot());
        const cv = createCanvas(img.width, img.height);
        const g = cv.getContext('2d');
        g.drawImage(img, 0, 0);
        const r = full
          ? [0, Math.round(40 * s), img.width, img.height]
          : [Math.round(reg[0] * s), Math.round(reg[1] * s),
             Math.round((reg[2] - reg[0]) * s), Math.round((reg[3] - reg[1]) * s)];
        const d = g.getImageData(r[0], r[1], Math.max(1, r[2]), Math.max(1, r[3])).data;
        let h = 2166136261;
        for (let i = 0; i < d.length; i += 4 * 7) { h ^= d[i]; h = (h * 16777619) >>> 0; }
        return h;
      }
      const base = await sig();
      const t0 = Date.now();
      sh('input tap ' + Math.round(x * s) + ' ' + Math.round(y * s));
      let n = 0;
      while (Date.now() - t0 < ms) {
        n++;
        const h = await sig();
        const t = Date.now() - t0;
        if (h !== base) { console.log('点击后第 ' + n + ' 帧变化，响应 ' + t + 'ms'); return; }
      }
      console.log('超时 ' + ms + 'ms 画面无变化（采样 ' + n + ' 帧）');
      process.exitCode = 2;
      break;
    }
    /* 只盯着一块区域看它什么时候变，不点击。用来量「AI 想多久」——
       与 rtap 配对：先量出思考窗口多长，再在窗口内点一下看界面还灵不灵。 */
    case 'watch': {
      const { loadImage, createCanvas } = require(path.join(__dirname, '..', 'tests', 'node_modules', '@napi-rs', 'canvas'));
      const s = scale();
      const reg = [+a[0], +a[1], +a[2], +a[3]];
      const ms = a[4] ? +a[4] : 12000;
      async function wh() {
        const img = await loadImage(screenshot());
        const cv = createCanvas(img.width, img.height);
        const g = cv.getContext('2d');
        g.drawImage(img, 0, 0);
        const d = g.getImageData(Math.round(reg[0] * s), Math.round(reg[1] * s),
          Math.round((reg[2] - reg[0]) * s), Math.round((reg[3] - reg[1]) * s)).data;
        let h = 2166136261;
        for (let i = 0; i < d.length; i += 4 * 5) { h ^= d[i]; h = (h * 16777619) >>> 0; }
        return h;
      }
      const t0 = Date.now();
      const base = await wh();
      let n = 0;
      while (Date.now() - t0 < ms) {
        n++;
        if (await wh() !== base) { console.log('区域在 ' + (Date.now() - t0) + 'ms 后有变化（采样 ' + n + ' 帧）'); return; }
      }
      console.log('超时 ' + ms + 'ms 无变化');
      process.exitCode = 2;
      break;
    }
    case 'shot': {
      fs.mkdirSync(OUT, { recursive: true });
      const f = path.join(OUT, (a[0] || 'shot') + '.png');
      fs.writeFileSync(f, screenshot());
      console.log(f);
      break;
    }
    case 'wait': {
      const needle = a[0], ms = a[1] ? +a[1] : 15000;
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const hit = dumpUi().some(n => (n.text + n.desc).indexOf(needle) >= 0);
        if (hit) { console.log('出现「' + needle + '」用时 ' + (Date.now() - t0) + 'ms'); return; }
        await new Promise(r => setTimeout(r, 250));
      }
      console.log('超时未见「' + needle + '」（' + ms + 'ms）');
      process.exitCode = 1;
      break;
    }
    case 'lock':
      console.log(currentApp());
      break;
    default:
      console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]);
  }
})().catch(function (e) { console.error(e.message); process.exit(1); });
