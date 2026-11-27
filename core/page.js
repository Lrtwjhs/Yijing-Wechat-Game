/* 弈境 · 列表页公共件
   用户页 / 难度页 / 执子页共用：页头、分节符、卡片行、右向尖角、棋子牌、页脚落款。
   数值全部取自 App 版 index.html 的 .ghead / .usec / .lrow / .srow / .home-foot / .side-foot。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const S = require('../core/svgpath.js');
const XQ = require('../core/xq-side.js');
const Persona = require('../engine/persona.js');

const APP_VER = '3.3.1 Beta';
const VER_LINE = 'Version ' + APP_VER + ' ©2026 Lrtwjhs';

/* 作者印（一苇杭之）：48 坐标系线稿，只有描边 */
const SEAL_PATHS = [
  { d: 'M24 3v42M3 24h42', w: 1.2, a: 0.5 },
  { d: 'M26.2 12.9c4-.8 12.6-.8 16.6 0', w: 1.2, a: 1 },
  { d: 'M27.6 29.6h14.4M31 27v5M38.6 27v5M28.4 33.8h12.2M31.2 35.8h6.6v3.7h-6.6zM28.8 41.6h11.4M34.6 33.4v9.2c0 1.1 2.2 1.3 2.5-.1', w: 1.2, a: 1 },
  { d: 'M9.2 4.6v15.2M9.2 9.2C7.9 7.2 6.4 5.9 4.7 5.3M9.2 9.2c1.3-2 2.8-3.3 4.5-3.9M9.2 15.2c-1.4 2.3-3.1 4.1-5 5.2M9.2 15.2c1.4 2.3 3.1 4.1 5 5.2M18.4 4.6v1.9M14.6 7.4h6.6M16.6 8.4c-.8 3.6-2.2 7-4 10M20.2 8.4v6.8c0 1.8 1 2.7 2.6 2.5', w: 1.2, a: 1 },
  { d: 'M4.6 42.2c3.6-.7 11-.7 14.6 0M11.9 42v-7.4M11.9 34.6c-1.2-2-2.9-3.5-4.7-4.2M11.9 34.6c1.2-2 2.9-3.5 4.7-4.2', w: 1.2, a: 1 }
];

/* 国象王剪影：App 版 .st.cw / .st.cb 的 24×24 path */
const KING_PATH = 'M12 2v3.2M10.5 3.3h3M9.9 13.9 8.3 8.2l2.6 1.6L12 6.2l1.1 3.6 2.6-1.6-1.6 5.7z' +
  'M8.4 18.7c0-2.1.6-3.5 1.5-4.8h4.2c.9 1.3 1.5 2.7 1.5 4.8z' +
  'M7.35 18.7h9.3a1.25 1.25 0 0 1 0 2.5h-9.3a1.25 1.25 0 0 1 0-2.5z';

/* 档位汉印：一至五，逐字取自 App 版 LEVEL_SEAL */
const LEVEL_SEAL = [
  'M4.2 12.4C9.2 11.2 14.8 12 19.8 12.6',
  'M7.4 7.4C10.2 6.8 13.8 6.8 16.6 7.4M4.2 16.9C9.2 15.9 14.8 16.3 19.8 17',
  'M8 4.8C10.4 4.3 13.6 4.3 16 4.8M6.6 12C9.6 11.2 14.4 11.3 17.4 12M4.2 19.1C9.2 18.1 14.8 18.5 19.8 19.2',
  { d: 'M5.6 4.6h12.8v14.8H5.6zM9.7 8.2v5.4c0 1.8-1 2.9-2.4 3.5M14.3 8.2v5.4c0 1.8 1 2.9 2.4 3.5', w: 1.45 },
  'M6.6 4.6C10 3.9 14 3.9 17.4 4.6M4.2 19.6C9.2 18.5 14.8 18.9 19.8 19.7M7.6 6.2C10.4 9.4 13.2 12.8 15.9 16.2M16.2 6.2C13.4 9.4 10.6 12.8 8 16.2'
];

/* 页头右侧图标：24 坐标系，画布内缩到 21px
   App 版 .sndbtn 宽 38、内svg 21×21，三枚之间以 -6px 负边距收到 32px 中心距 */
const ICON = {
  /* 性情「互」：上下两横为竹柄，一条麻线自左上盘绕而下 */
  persona: [
    { d: 'M5.2 7.1C8.6 6.5 15.4 6.5 18.8 7.1M5.2 16.9C8.6 17.5 15.4 17.5 18.8 16.9', w: 1.85 },
    { d: 'M10.3 6.6C10.3 8.9 14.6 9.5 14.6 11.9C14.6 14.6 9.8 14.9 9.8 17.4', w: 1.5 }
  ]
};
const HORN = 'M4 9v6h4l5 4V5L8 9H4z';
const WAVE = 'M16.5 8.7a4.6 4.6 0 0 1 0 6.6';
const MUTE = 'M16.5 9.8l5 5M21.5 9.8l-5 5';

/* 行盒基线 */
function baseline(top, size, lh) {
  const box = size * (lh || 1.4);
  return top + (box - size) * 0.5 + size * 0.86;
}

/* 单枚页头图标：kind = persona | snd | offer | manage
   state: { on, off } 决定取色（on→主色，off→线色） */
function iconBtn(ctx, cx, cy, kind, state) {
  state = state || {};
  const color = state.on ? T.accent : (state.off ? T.line : T.ink2);
  const sc = 21 / 24;
  ctx.save();
  ctx.translate(cx - 10.5, cy - 10.5);
  ctx.scale(sc, sc);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'persona') {
    const ps = ICON.persona;
    for (let i = 0; i < ps.length; i++) {
      ctx.lineWidth = ps[i].w;
      S.strokePath(ctx, ps[i].d);
    }
  } else if (kind === 'snd') {
    S.fillPath(ctx, HORN);
    if (state.off) {
      ctx.lineWidth = 1.8;
      S.strokePath(ctx, MUTE);
    } else {
      ctx.lineWidth = 1.8;
      S.strokePath(ctx, WAVE);
    }
  } else if (kind === 'offer') {
    const xs = [5.6, 12, 18.4];
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(xs[i], 12, 1.55, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'manage') {
    const ys = [5.6, 12, 18.4];
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(12, ys[i], 1.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/* ---------- 右上角胶囊（微信原生绘制） ---------- */
/*    小游戏右上角的「···」胶囊由微信绘制并强制常驻，代码不能移动、隐藏或改尺寸，
   只能读它的位置再自行避让。位置随机型与状态栏高度变化，必须运行时读取：
   Mi 10（逻辑宽 392.7）实测 x 288→384、y 41→73，宽 96、高 32；沿对角线 7.07px
   才进色，反推两端是半圆（r≈16）；颜色是约 20% 的黑叠在底图上——纸色底量到
   197/245、白卡片加深色蒙层底量到 122/153，两次比值都是 0.80，故判为半透明。
   读不到尺寸时按微信默认几何估算（右侧留 7、宽 87、高 32、顶边 = 状态栏 + 4）。 */
let MENU = null;   /* null = 本环境没有胶囊（如离屏测试 / 非小游戏），不避让 */

function setMenu(r) {
  MENU = (r && r.width > 0 && r.height > 0) ? r : null;
}

function estimateMenu(W, safeTop) {
  const top = (safeTop || 0) + 4;
  return { left: W - 7 - 87, right: W - 7, top: top, bottom: top + 32, width: 87, height: 32 };
}

/* 页头图标钮的顶边：有胶囊时让开它那一行，无胶囊时回到原位。 */
function btnBandTop(W, safeTop) {
  const base = (safeTop || 0) + 12;
  return MENU ? Math.max(base, MENU.bottom + 6) : base;
}

/* 页头总高 = 图标钮顶边 + 钮高 38 + 下距 12，与 head() 的 bottom 同源。
   各屏 layout 用它，保证按钮带下移后下方内容跟着让位。 */
function headBottom(W, safeTop) {
  return btnBandTop(W, safeTop) + 50;
}

/* ---------- 页头 ---------- */
/* opt: { title, en, pill, btns: [{ type, on, off }] }
   返回 { bottom, backRect, btns: [{ type, x, y, w, h }] }
   按钮自右向左排，右端净距 14、中心距 42（38 宽 + 4 净距） */
function head(ctx, W, safeTop, opt) {
  const h = 38;
  /* 整组落在同一条带上：有胶囊时归到胶囊下方，返回钮、题名、图标钮一起走。
     先前只让图标钮下移、左边留在原位，真机上一眼就看出右边掉下去、左右不齐。
     页头总高不变 —— 本来就是按这条带算的。 */
  const padTop = btnBandTop(W, safeTop || 0);
  const cy = padTop + h * 0.5;

  /* 返回钮：App 版 `.gback:active{background:var(--line)}` —— 只垫底色、不缩放 */
  const bkA = UI.press.amt('back');
  if (bkA > 0) {
    ctx.save();
    ctx.globalAlpha *= bkA;
    UI.fillRoundRect(ctx, 14, padTop, h, h, 12, T.line);
    ctx.restore();
  }

  /* 返回箭头：20×20，笔画 1.9
     App 版 path 为 M12.5 4 L6.5 10 l6 6 —— 尖端在左、开口朝右，
     即「<」而非「>」；玄墨主题下降为 ink2（深底上近白会压过棋名） */
  const bx = 14 + h * 0.5;
  ctx.save();
  ctx.strokeStyle = T.id === 'moyu' ? T.ink2 : T.ink;
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(bx + 3, cy - 6);
  ctx.lineTo(bx - 3, cy);
  ctx.lineTo(bx + 3, cy + 6);
  ctx.stroke();
  ctx.restore();

  /* 题名：serif 20/700，字距 1.5 */
  let x = 14 + h + 10;
  ctx.font = T.serif(20, 700);
  ctx.fillStyle = T.ink;
  const tw = UI.drawSpacedText(ctx, opt.title, x, cy + 7, 1.5, 'left');

  if (opt.en) {
    ctx.font = T.sans(9.5, 600);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, opt.en, x + tw + 8, cy + 3, 2, 'left');
  }

  if (opt.pill) {
    /* 胶囊：accent-soft 底 + 朱红字，padding 3/11，radius 99。
       胶囊与字样都按行盒中心对齐：字 12 号，字面半高约 4.3，故基线取中心 +4.5 */
    ctx.font = T.serif(12, 700);
    const pw = UI.measureSpaced(ctx, opt.pill, 1.5);
    const bw = pw + 22;
    const bh = 20;
    const px = x + tw + 10;
    UI.fillRoundRect(ctx, px, cy - bh * 0.5, bw, bh, 99, T.accentSoft);
    ctx.fillStyle = T.accent;
    UI.drawSpacedText(ctx, opt.pill, px + 11, cy + 4.5, 1.5, 'left');
  }

  /* 右侧图标组：自右往左排，与 App 版 DOM 顺序一致（最后一枚最靠右）。
     间距 42 = 38 按钮 + 4 净距：App 版 .ghead 是 gap:10 且 #btnPersona
     margin-right:-6，实测三枚中心恒差 42，最右一枚中心落在 W-33。 */
  const list = opt.btns || [];
  const btns = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const cx = W - 14 - h * 0.5 - (list.length - 1 - i) * 42;
    /* 图标钮：App 版 `.sndbtn:active{background:var(--line)}`，同样只垫底色 */
    const bA = UI.press.amt(list[i].type);
    if (bA > 0) {
      ctx.save();
      ctx.globalAlpha *= bA;
      UI.fillRoundRect(ctx, cx - h * 0.5, padTop, h, h, 12, T.line);
      ctx.restore();
    }
    iconBtn(ctx, cx, cy, list[i].type, list[i]);
    btns.push({ type: list[i].type, x: cx - h * 0.5, y: padTop, w: h, h: h, pk: list[i].type });
  }

  return {
    bottom: padTop + h + 12,
    backRect: { x: 14, y: padTop, w: h, h: h },
    btns: btns
  };
}

/* ---------- 分节符：短横 + 小题 + 细线 ---------- */
function section(ctx, x, y, w, text, jade) {
  ctx.save();
  ctx.fillStyle = jade ? T.jade : 'rgba(0,0,0,.42)';
  ctx.globalAlpha = jade ? 1 : 0.85;
  ctx.fillRect(x, y - 3, 11, 1);
  ctx.globalAlpha = 1;

  ctx.font = T.serif(11, 400);
  ctx.fillStyle = T.ink2;
  ctx.globalAlpha = 0.85;
  const tw = UI.drawSpacedText(ctx, text, x + 20, y + 1, 3.5, 'left');
  ctx.globalAlpha = 1;

  ctx.fillStyle = T.line;
  ctx.fillRect(x + 20 + tw + 9, y - 3, Math.max(0, w - (20 + tw + 9)), 1);
  ctx.restore();
  return 22;   /* 分节整体高度（含 9px 下距 + 13px 上行距的近似） */
}

/* ---------- 卡片行 ---------- */
/* opt: { h, flat, leftBar }
   flat：不加阴影、非白底（访客卡 / 新增卡）
   leftBar：左侧 4px 色条颜色 */
function cardRow(ctx, x, y, w, h, opt) {
  const r = T.radius || 18;
  if (opt.flat) {
    UI.fillRoundRect(ctx, x, y, w, h, r, opt.flatBg || T.card2);
  } else {
    ctx.save();
    ctx.shadowColor = T.shadow || 'rgba(70,58,35,.06)';
    ctx.shadowBlur = T.shadowBlur || 14;
    ctx.shadowOffsetY = T.shadowY || 2;
    UI.fillRoundRect(ctx, x, y, w, h, r, T.card);
    ctx.restore();
  }
  if (opt.leftBar) {
    ctx.save();
    UI.roundRectPath(ctx, x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = opt.leftBar;
    ctx.fillRect(x, y + 13, 4, h - 26);
    ctx.restore();
  }
}

/* 右向尖角 16×16 */
function chevron(ctx, x, y, color) {
  ctx.save();
  ctx.strokeStyle = color || T.ink2;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 6, y + 3);
  ctx.lineTo(x + 11, y + 8);
  ctx.lineTo(x + 6, y + 13);
  ctx.stroke();
  ctx.restore();
}

/* 归返大厅圆钮 46×46
   App 版 `.homebtn:active{transform:scale(.93);background:var(--paper);color:var(--ink)}`
   —— 既缩到 .93，底色也从卡白收到纸色、图标由 ink2 提亮到 ink。 */
const HOME_MIN = 0.93;

function homeBtn(ctx, cx, cy) {
  const amt = UI.press.amt('homebtn');
  UI.press.around(ctx, 'homebtn', cx, cy, HOME_MIN, function () {
    ctx.save();
    ctx.shadowColor = T.shadow || 'rgba(70,58,35,.06)';
    ctx.shadowBlur = T.shadowBlur || 14;
    ctx.shadowOffsetY = T.shadowY || 2;
    UI.fillRoundRect(ctx, cx - 23, cy - 23, 46, 46, 23, T.card);
    ctx.restore();

    /* 按下叠一层纸色（CSS 是 0.12s 过渡，这里按强度渐显） */
    if (amt > 0) {
      ctx.save();
      ctx.globalAlpha *= amt;
      UI.fillRoundRect(ctx, cx - 23, cy - 23, 46, 46, 23, T.paper);
      ctx.restore();
    }

    UI.strokeRoundRect(ctx, cx - 23, cy - 23, 46, 46, 23, T.line, 1);

    /* 房子：24 坐标系 path，缩到 20 */
    ctx.save();
    ctx.translate(cx - 10, cy - 10);
    ctx.scale(20 / 24, 20 / 24);
    ctx.strokeStyle = T.ink2;
    ctx.lineWidth = 1.65;
    ctx.lineJoin = 'round';
    S.strokePath(ctx, 'M3.6 10.7 12 3.8l8.4 6.9V20a1 1 0 0 1-1 1h-4.7v-5.7H9.3V21H4.6a1 1 0 0 1-1-1v-9.3Z');
    /* 按下再描一遍 ink，同位置重描只提色不变粗 */
    if (amt > 0) {
      ctx.globalAlpha *= amt;
      ctx.strokeStyle = T.ink;
      S.strokePath(ctx, 'M3.6 10.7 12 3.8l8.4 6.9V20a1 1 0 0 1-1 1h-4.7v-5.7H9.3V21H4.6a1 1 0 0 1-1-1v-9.3Z');
    }
    ctx.restore();
  });
}

/* ---------- 棋子牌 ----------
   kind: b 黑子 / w 白子 / xr 红帅 / xb 黑将 / cw 白王 / cb 墨王 */
function badge(ctx, cx, cy, d, kind) {
  const r = d * 0.5;
  ctx.save();

  if (kind === 'b' || kind === 'w') {
    const g = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.4, r * 0.1, cx, cy, r);
    if (kind === 'b') {
      g.addColorStop(0, '#6a6a6a');
      g.addColorStop(0.78, '#050505');
    } else {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.82, '#d8d8d8');
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.shadowColor = kind === 'b' ? 'rgba(20,12,6,.3)' : 'rgba(70,58,35,.12)';
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 3;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    if (kind === 'w') {
      ctx.strokeStyle = 'rgba(38,34,31,.15)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'xr' || kind === 'xb') {
    const g = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.44, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#FDF8EC');
    g.addColorStop(0.82, '#EFE3C9');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(70,58,35,.12)';
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 3;
    ctx.fill();
    ctx.shadowColor = 'transparent';

    /* 内圈与圆牌同心：App 版是 inset 0 0 0 1.5px，不能像旧版那样偏左上 */
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.75, 0, Math.PI * 2);
    ctx.strokeStyle = kind === 'xr' ? T.vermilion : 'rgba(38,34,31,.72)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    /* 帥 / 將 用 App 版 42 视窗矢量：墨迹外框居中于 (21,21)，
       不受系统衬线字体的 ascent / descent 影响 */
    const sc = d / 42;
    ctx.save();
    ctx.translate(cx - 21 * sc, cy - 21 * sc);
    ctx.scale(sc, sc);
    S.fillPath(ctx, kind === 'xr' ? XQ.xr : XQ.xb, kind === 'xr' ? T.vermilion : '#26221F');
    ctx.restore();
    ctx.restore();
    return;
  }

  /* 国象王：奶白棋面 + 剪影 */
  const g2 = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.44, r * 0.1, cx, cy, r);
  g2.addColorStop(0, '#FDF8EC');
  g2.addColorStop(0.82, '#EFE3C9');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = g2;
  ctx.shadowColor = 'rgba(70,58,35,.12)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 3;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 0.75, 0, Math.PI * 2);
  ctx.strokeStyle = kind === 'cw' ? 'rgba(38,34,31,.38)' : 'rgba(38,34,31,.72)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const sc = (d * 0.69) / 24;
  ctx.save();
  ctx.translate(cx - 12 * sc, cy - 12 * sc);
  ctx.scale(sc, sc);
  /* 必须把颜色与线宽交给 fillStrokePath：王冠十字是开放路径，
     只填不描会整段消失，白王就剩一团白块（App 版是 fill + stroke 1.25） */
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  S.fillStrokePath(ctx, KING_PATH, kind === 'cw' ? '#FFFFFF' : '#26221F', '#26221F', 1.25, 'round');
  ctx.restore();
  ctx.restore();
}

/* 档位汉印：36×36 圆角方框 + 24 坐标系笔画 */
function levelSeal(ctx, cx, cy, n, boxSize) {
  const d = boxSize || 36;
  UI.fillRoundRect(ctx, cx - d * 0.5, cy - d * 0.5, d, d, 12, T.accentSoft);
  UI.strokeRoundRect(ctx, cx - d * 0.5, cy - d * 0.5, d, d, 12, T.accentLine || 'rgba(176,58,46,.3)', 1);

  const item = LEVEL_SEAL[n - 1];
  const dd = item.d || item;
  const w = item.w || 1.6;
  const sc = (d * 0.72) / 24;
  ctx.save();
  ctx.translate(cx - 12 * sc, cy - 12 * sc);
  ctx.scale(sc, sc);
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  S.strokePath(ctx, dd);
  ctx.restore();
}

/* 档位圆点：5 颗 6px，选中取朱红 */
function levelDots(ctx, x, cy, n) {
  for (let k = 1; k <= 5; k++) {
    ctx.beginPath();
    ctx.arc(x + (k - 1) * 11, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = k <= n ? T.accent : T.line;
    ctx.fill();
  }
}

/* 用户落款：短横夹名。App 版 .who .wname 用 YJKai，故走楷体 */
function who(ctx, cx, y, name) {
  if (!name) return 0;
  ctx.font = T.kai(14, 400);
  const nw = Math.min(UI.measureSpaced(ctx, name, 4), 233);
  const lineW = 26, gap = 10;
  const total = lineW * 2 + gap * 2 + nw;
  let x = cx - total * 0.5;
  ctx.fillStyle = T.accentLine || 'rgba(176,58,46,.3)';
  ctx.fillRect(x, y - 4, lineW, 1);
  x += lineW + gap;
  ctx.fillStyle = T.accent;
  UI.drawSpacedText(ctx, name, x, y, 4, 'left');
  x += nw + gap;
  ctx.fillStyle = T.accentLine || 'rgba(176,58,46,.3)';
  ctx.fillRect(x, y - 4, lineW, 1);
  return 20;
}

/* 页脚：诗句 → 作者印(11+28) → 版本(9+行) → 底留白 30 */
/* 落款定位：对自 App 版 .home-foot / .side-foot / .game-foot 的 margin-top:auto
     —— 内容不足一屏时贴住屏幕底，内容超出则跟在内容之后。
   contentEnd 为内容末行下缘（不含落款），返回诗句行顶、印顶、版本行顶。
   padTop 对应 padding-top（.home-foot 为 34），padBottom 默认 30，
   verGap 为印到版本行的间距（.game-foot .verline 收窄到 5）。 */
const FOOT_LINE_BOX = 12.5 * 1.4;   /* 诗句行盒 17.5 */
const FOOT_SEAL_GAP = 11;           /* 诗句到印 */
const FOOT_SEAL = 28;               /* 印边长 */
const FOOT_VER_BOX = 9 * 1.4;       /* 版本行盒 12.6 */

function footPin(contentEnd, H, safeBottom, opt) {
  opt = opt || {};
  const padTop = opt.padTop != null ? opt.padTop : 34;
  const padBottom = opt.padBottom != null ? opt.padBottom : 30;
  const verGap = opt.verGap != null ? opt.verGap : 9;
  const blockH = FOOT_LINE_BOX + FOOT_SEAL_GAP + FOOT_SEAL + verGap + FOOT_VER_BOX;

  const pinTop = H - (safeBottom || 0) - padBottom - blockH;
  const lineTop = Math.max(contentEnd + padTop, pinTop);
  return {
    lineTop: lineTop,
    sealTop: lineTop + FOOT_LINE_BOX + FOOT_SEAL_GAP,
    verTop: lineTop + blockH - FOOT_VER_BOX,
    blockH: blockH,
    bottom: lineTop + blockH + padBottom
  };
}

/* 整块落款含归返钮时的高度（执子页 .side-foot：28 + 钮 46 + 18 + 落款 + 30） */
const SIDE_BTN = 46;
const SIDE_BTN_GAP = 18;
const SIDE_PAD_TOP = 28;

function sidePin(contentEnd, H, safeBottom, opt) {
  opt = opt || {};
  const f = footPin(0, H, safeBottom, opt);
  const padBottom = opt.padBottom != null ? opt.padBottom : 30;
  const pinTop = H - (safeBottom || 0) - padBottom - f.blockH;
  const lineTop = Math.max(contentEnd + SIDE_PAD_TOP + SIDE_BTN + SIDE_BTN_GAP, pinTop);
  return {
    btnTop: lineTop - SIDE_BTN_GAP - SIDE_BTN,
    lineTop: lineTop,
    sealTop: lineTop + FOOT_LINE_BOX + FOOT_SEAL_GAP,
    verTop: lineTop + f.blockH - FOOT_VER_BOX,
    blockH: f.blockH,
    bottom: lineTop + f.blockH + padBottom
  };
}

/* 页头真人化键：与 App 版 bindPersona 同文案，开则提示已开启 */
function togglePersona(app) {
  const on = Persona.toggle();
  app.toast(on ? '打开AI真人化体验互动' : '关闭AI真人化体验互动');
  app.invalidate();
  return on;
}

function foot(ctx, W, top, opt) {
  opt = opt || {};
  const poem = opt.poem || '人生如逆旅 · 我亦是行人';
  let y = top;

  ctx.save();
  ctx.globalAlpha = 0.75;
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, poem, W * 0.5, baseline(y, 12.5), 4, 'center');
  ctx.restore();

  y += 12.5 * 1.4 + 11;

  /* 作者印：28×28，朱框 + 48 坐标系线稿；opt.sealTop 可直接钉死位置 */
  if (opt.sealTop != null) y = opt.sealTop;
  const sx = W * 0.5 - 14;
  ctx.save();
  ctx.fillStyle = T.sealPaper || 'rgba(255,254,251,.6)';
  ctx.fillRect(sx, y, 28, 28);
  ctx.strokeStyle = 'rgba(214,50,31,.78)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(sx, y, 28, 28);
  const sc = 25.5 / 48;
  ctx.translate(sx + 1.25, y + 1.25);
  ctx.scale(sc, sc);
  ctx.strokeStyle = '#D6321F';
  ctx.lineWidth = 2.05;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < SEAL_PATHS.length; i++) {
    const p = SEAL_PATHS[i];
    ctx.globalAlpha = p.a;
    ctx.lineWidth = p.w * 2.05 / 1.2;
    S.strokePath(ctx, p.d);
  }
  ctx.restore();

  y += 28 + 9;

  if (opt.verY != null) y = opt.verY;

  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.font = T.sans(9, 600);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, VER_LINE, W * 0.5, baseline(y, 9), 1.4, 'center');
  ctx.restore();

  return y + 9 * 1.4 + 30;
}

module.exports = {
  APP_VER: APP_VER,
  VER_LINE: VER_LINE,
  baseline: baseline,
  setMenu: setMenu,
  estimateMenu: estimateMenu,
  btnBandTop: btnBandTop,
  headBottom: headBottom,
  head: head,
  iconBtn: iconBtn,
  section: section,
  cardRow: cardRow,
  chevron: chevron,
  homeBtn: homeBtn,
  badge: badge,
  levelSeal: levelSeal,
  levelDots: levelDots,
  who: who,
  foot: foot,
  togglePersona: togglePersona,
  footPin: footPin,
  sidePin: sidePin
};
