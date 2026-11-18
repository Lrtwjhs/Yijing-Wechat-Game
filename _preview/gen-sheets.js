/* 从定版设计稿直接生成「弹窗页」——
   ① 抽出 棋局存档设计稿-20261118.html 里的 <style>（一行不改）
   ② 复用 ⑥ 存档弹窗的 DOM 结构与类名（.readsheet / .rtabs / .rrow / .mpager / .mclose）
   ③ 只换文案与「删除」胶囊的红/灰，给出 存档 / 存储已满-甲/乙/丙 四个可渲染页面
   设计图不再由 canvas 手绘，直接由这份 CSS 渲染截图。 */
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'docs', '预览归档', '棋局存档设计稿-20261118.html');
const OUT = path.join(__dirname, '_auto');

const html = fs.readFileSync(SRC, 'utf8');
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1];
if (!css) throw new Error('没抽到 <style>');
fs.mkdirSync(OUT, { recursive: true });

function row(name, meta, pill, cls) {
  return '        <div class="rrow' + (cls ? ' ' + cls : '') + '">\n' +
    '          <div class="rb"><div class="gname">' + name + '</div><div class="meta">' + meta + '</div></div>\n' +
    '          <div class="pill ' + pill + '">' + (pill === 'danger' ? '删除' : '读档') + '</div>\n' +
    '        </div>';
}

function sheet(cfg) {
  const rows = cfg.rows.map(function (r) { return row(r[0], r[1], cfg.pill, cfg.rowCls); }).join('\n');
  const h = 477 - (5 - cfg.rows.length) * 57;   /* 对齐代码：5 行 = 477，其余按 57 递减 */
  return '' +
'<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n<style>\n' + css + '\n</style>\n' +
'<style>\n' +
'  html,body{margin:0;background:var(--paper);}\n' +
'  body{width:375px;height:812px;position:relative;overflow:hidden;}\n' +
'  .readsheet{top:0 !important;height:' + h + 'px !important;}\n' +
(cfg.rowCls ? '' : '  .rrow:before{background:' + cfg.bar + ';}\n') +
'</style>\n</head>\n<body>\n' +
'  <div class="readsheet">\n' +
'    <h3>' + cfg.title + '</h3>\n' +
'    <div class="sub">' + cfg.sub + '</div>\n' +
'    <div class="rtabs"><span class="rtab on">' + cfg.tabs[0] + '</span><span class="rtab">' + cfg.tabs[1] + '</span></div>\n' +
rows + '\n' +
'    <div class="mpager"><span class="ar off"></span><span class="txt">' + cfg.page + '</span><span class="ar next"></span></div>\n' +
'    <div class="mclose" style="' + (cfg.closeStyle || '') + '">' + cfg.close + '</div>\n' +
'  </div>\n</body>\n</html>\n';
}

const P = '<b>1 / 2</b>';
const SAVE_ROWS = [
  ['五子棋', '执黑 · 23 手 · 登临境 · 2026-11-19 21:07'],
  ['围 棋', '执白 · 88 手 · 观游境 · 2026-11-18 19:42'],
  ['国际象棋', '执白 · 41 手 · 求索境 · 2026-11-17 15:26'],
  ['中国象棋', '执红 · 36 手 · 大乘境 · 2026-11-16 10:03'],
  ['五子棋', '执白 · 57 手 · 入微境 · 2026-11-15 22:48']
];
const FULL_ROWS = [
  ['五子棋', '执黑 · 23 手 · 登临境 · 2026-11-19 21:07'],
  ['围 棋', '执白 · 88 手 · 观游境 · 2026-11-18 19:42'],
  ['国际象棋', '执白 · 41 手 · 求索境 · 2026-11-17 15:26'],
  ['中国象棋', '执红 · 36 手 · 大乘境 · 2026-11-16 10:03'],
  ['五子棋', '执白 · 57 手 · 入微境 · 2026-11-15 22:48']
];
const DONE_ROWS = FULL_ROWS.map(function (r, i) {
  return [r[0], ['胜', '负', '胜', '和', '负'][i] + ' · ' + r[1]];
});
const JADE_CLOSE = 'color:var(--jade);border-color:var(--jade-line);letter-spacing:3px;';

const FILES = {
  'sheet-save.html': {
    title: '存 档', sub: '选 一 局 续 弈', tabs: ['自 动', '手 动'],
    pill: 'jade', bar: '#E8B54B', page: '共 6 局 · 第 ' + P + ' 页',
    close: '取 消', rows: SAVE_ROWS
  },
  'sheet-full-a.html': {
    title: '存 储 已 满', sub: '删 几 局 旧 档 · 腾 出 位 置', tabs: ['自 动', '手 动'],
    pill: 'danger', bar: '#E8B54B', page: '共 8 局 · 第 ' + P + ' 页',
    close: '放 弃 存 储', closeStyle: JADE_CLOSE, rows: FULL_ROWS
  },
  'sheet-full-b.html': {
    title: '存 储 已 满', sub: '删 几 局 旧 谱 · 腾 出 位 置', tabs: ['最 近', '存 谱'],
    pill: 'danger', bar: '#E98F7A', page: '共 11 局 · 第 ' + P + ' 页',
    close: '放 弃 存 储', closeStyle: JADE_CLOSE, rows: DONE_ROWS
  },
  'sheet-full-c.html': {
    title: '存 储 已 满', sub: '删 几 局 旧 档 · 腾 出 位 置', tabs: ['自 动', '手 动'],
    pill: 'danger', bar: '#E8B54B', page: '共 7 局 · 第 ' + P + ' 页',
    close: '放 弃 存 储', rows: FULL_ROWS.slice(0, 4)
  }
};

for (const name in FILES) {
  fs.writeFileSync(path.join(OUT, name), sheet(FILES[name]));
  console.log(name);
}
