/* 弈境 · 五套主题色板（小游戏版）
   数值逐条对自 App 版 index.html 的 :root 主题块，不凭印象。
   小游戏没有 CSS 变量，改为一份可切换的色板；T.paper / T.ink 等平铺字段
   始终保持为「当前主题」的值，切主题后下次绘制即生效。

   注意：默认主题是「暖米」(xuanzhi)，不是素白 —— App 版 :root 即暖米。 */

/* 安卓真机实测：只在串里挂 "Songti SC"/"STSong" 时，Skia 回落到的字体
   measureText 与 fillText 宽度不一致，逐字排版会叠字（新增账号浮层即此症）。
   补上安卓实际存在的 Noto/Source Han 族名，让测量与绘制落在同一字体上。 */
const SERIF = '"Songti SC","STSong","Noto Serif CJK SC","Noto Serif SC","Source Han Serif SC","SimSun",serif';
const SANS = '-apple-system,"PingFang SC","Noto Sans CJK SC","Source Han Sans SC","Microsoft YaHei",sans-serif';

/* 标题字：App 内嵌京華老宋体（13MB），此处改用子集（assets/yj-title.ttf，695KB，
   覆盖 App 全部界面文案用字）。game.js 启动时 wx.loadFont 成功后把真实 family
   名写进 titleFamily，失败则回落到系统宋体。

   墨量实测（36px「弈境」，4 倍超采样统计笔画覆盖）：
     京華原字 642 → +0.6px 描边 856（+33.3%），与 App 注释记的 +35.2% 一致；
     系统 SimSun 只有 534（0.83×），且 700 与 400 同值（无真粗体）。
   所以标题 0.6px、印章 0.36px 这两个描边值必须配京華才成立，
   在系统宋体上照搬会偏轻，加粗到 0.85 才接近；这也正是要内嵌字体的原因。 */
const TITLE_FILE = 'assets/yj-title.ttf';
let titleFamily = '';
let titleReady = false;

/* 楷体：App 内嵌霞鹜文楷（13MB），此处改用子集（assets/yj-kai.ttf，738KB / 1749 字，
   覆盖界面全部文案与常见姓名用字；生僻名会按 font 串回落到系统宋体，不会缺字）。
   App 里楷体只用在人名上（账号名、访客名、首字块、状态行与信息条里的双方名、
   关于页作者名、AI 字样），故 T.kai 只在这些位置替换 T.serif，正文与说明仍用 serif。 */
const KAI_FILE = 'assets/yj-kai.ttf';
let kaiFamily = '';
let kaiReady = false;

const TITLE = {
  STAKE: 0.6,          /* 标题描边：京華下补足墨量至旧宋体 Bold 档 */
  SEAL: 0.36           /* 印章描边 */
};

/* 朱红印色：App 版五套主题共用 #D6321F，玄墨只改 vermilion 不改 seal */
const SEAL_RED = '#D6321F';

const THEMES = [
  {
    id: 'xuanzhi', name: '暖米', note: '暖米 · 染宣', bar: '#F5F2EA',
    paper: '#F5F2EA', card: '#FFFEFB', card2: '#F7F3E9',
    ink: '#26221F', ink2: '#8B8474', line: '#E9E3D6',
    accent: '#B03A2E', accentSoft: '#F3E5E1', accentGlow: 'rgba(176,58,46,.34)',
    jade: '#3F6C5B', gold: '#B8934A',
    accentLine: 'rgba(176,58,46,.3)', inkLine: 'rgba(38,34,31,.42)', jadeLine: 'rgba(63,108,91,.45)',
    goldLine: 'rgba(184,147,74,.45)', goldTint: 'rgba(184,147,74,.12)', vermilion: '#B03A2E',
    guestBg: '#FBF7EE', jadeSoft: '#E4EEE9', jadeInk: '#F2F8F5',
    seal: SEAL_RED, sealInk: '#FBF7EF', sealPaper: 'rgba(255,254,251,.6)',
    whisperBg: 'rgba(38,34,31,.92)', whisperInk: '#FBF7EF',
    bubbleBg: '#FAD9AE', bubbleLine: '#C96A18', bubbleText: '#9A4C13',
    board: '#E7C48F', boardLine: 'rgba(94,66,36,.5)', boardLineStrong: 'rgba(94,66,36,.85)',
    chessLight: '#F2ECDD', chessDark: '#C6B391',
    xq1: '#EED6A6', xq2: '#DDBB82', xqLine: '#8A6A3B',
    c1: '#EFDDB8', c2: '#DCC294',
    stoneRim: '#26221F', stoneRimW: 1,
    overlay: 'rgba(36,32,26,.45)',
    shadow: 'rgba(70,58,35,.06)', shadowBlur: 14, shadowY: 2
  },
  {
    id: 'tianqing', name: '天青', note: '天青 · 听雨', bar: '#E2F0EC',
    paper: '#E2F0EC', card: '#F8FDFB', card2: '#D7E9E4',
    ink: '#182B29', ink2: '#5E7C76', line: '#C9DDD7',
    accent: '#1F6B62', accentSoft: '#D8EDE7', accentGlow: 'rgba(31,107,98,.26)',
    jade: '#3E8A78', gold: '#C79A4E',
    accentLine: 'rgba(31,107,98,.3)', inkLine: 'rgba(24,43,41,.44)', jadeLine: 'rgba(62,138,120,.45)',
    goldLine: 'rgba(199,154,78,.45)', goldTint: 'rgba(199,154,78,.12)', vermilion: '#B03A2E',
    guestBg: '#EDF6F2', jadeSoft: '#DCF0E9', jadeInk: '#F6FCFA',
    seal: SEAL_RED, sealInk: '#FBF7EF', sealPaper: 'rgba(246,252,250,.62)',
    whisperBg: 'rgba(24,43,41,.92)', whisperInk: '#F1F8F6',
    bubbleBg: '#F5EBD8', bubbleLine: '#C09455', bubbleText: '#7A5620',
    board: '#C7DCD4', boardLine: 'rgba(30,80,72,.62)', boardLineStrong: 'rgba(30,80,72,.78)',
    chessLight: '#F3FAF8', chessDark: '#8FB8AE',
    xq1: '#C7DCD4', xq2: '#B8D0C8', xqLine: '#1E4840',
    c1: '#C7DCD4', c2: '#B8D0C8',
    stoneRim: '#182B29', stoneRimW: 1,
    overlay: 'rgba(36,32,26,.45)',
    shadow: 'rgba(28,64,60,.12)', shadowBlur: 18, shadowY: 3
  },
  {
    id: 'zhuqing', name: '竹绿', note: '竹绿 · 山居', bar: '#EEF0E5',
    paper: '#EEF0E5', card: '#FCFDF6', card2: '#E7EAD9',
    ink: '#232C1E', ink2: '#77826B', line: '#DEE2CE',
    accent: '#4E6B3F', accentSoft: '#E3EAD9', accentGlow: 'rgba(78,107,63,.3)',
    jade: '#46635A', gold: '#A98B46',
    accentLine: 'rgba(78,107,63,.3)', inkLine: 'rgba(35,44,30,.42)', jadeLine: 'rgba(70,99,90,.45)',
    goldLine: 'rgba(169,139,70,.45)', goldTint: 'rgba(169,139,70,.12)', vermilion: '#B03A2E',
    guestBg: '#F6F8EE', jadeSoft: '#E2EAE2', jadeInk: '#F2F5F0',
    seal: SEAL_RED, sealInk: '#FBF7EF', sealPaper: 'rgba(255,254,251,.6)',
    whisperBg: 'rgba(38,34,31,.92)', whisperInk: '#FBF7EF',
    bubbleBg: '#F3EBD2', bubbleLine: '#B98A4A', bubbleText: '#7A5620',
    board: '#E5DBB9', boardLine: 'rgba(90,110,60,.45)', boardLineStrong: 'rgba(90,110,60,.75)',
    chessLight: '#F2F0E2', chessDark: '#B7BE97',
    xq1: '#EBE3C6', xq2: '#DCCFA6', xqLine: '#7C8A5E',
    c1: '#EBE3C6', c2: '#DCCFA6',
    stoneRim: '#232C1E', stoneRimW: 1,
    overlay: 'rgba(36,32,26,.45)',
    shadow: 'rgba(72,84,52,.07)', shadowBlur: 14, shadowY: 2
  },
  {
    id: 'subai', name: '素白', note: '素白 · 映雪', bar: '#FCFCFC',
    paper: '#FCFCFC', card: '#FFFFFF', card2: '#F3F3F1',
    ink: '#1A1A1A', ink2: '#6E6E6E', line: '#E8E8E5',
    accent: '#C4551C', accentSoft: '#FAECE6', accentGlow: 'rgba(196,85,28,.28)',
    jade: '#4F6B5E', gold: '#B8863F',
    accentLine: 'rgba(196,85,28,.35)', inkLine: 'rgba(26,26,26,.46)', jadeLine: 'rgba(79,107,94,.45)',
    goldLine: 'rgba(184,134,63,.42)', goldTint: 'rgba(184,134,63,.10)', vermilion: '#B03A2E',
    guestBg: '#FBFBFB', jadeSoft: '#E8EFEA', jadeInk: '#FCFCFC',
    seal: SEAL_RED, sealInk: '#FBF7EF', sealPaper: 'rgba(255,255,255,.7)',
    whisperBg: 'rgba(26,26,26,.92)', whisperInk: '#FFFFFF',
    bubbleBg: '#FAEEDA', bubbleLine: '#B8863F', bubbleText: '#7A5620',
    board: '#FCF8F0', boardLine: 'rgba(217,106,43,.62)', boardLineStrong: 'rgba(217,106,43,.78)',
    chessLight: '#FDFBF5', chessDark: '#ECC2A0',
    xq1: '#FCF8F0', xq2: '#F1E9DB', xqLine: '#D96A2B',
    c1: '#FCF8F0', c2: '#F1E9DB',
    stoneRim: '#1A1A1A', stoneRimW: 1,
    overlay: 'rgba(36,32,26,.45)',
    shadow: 'rgba(0,0,0,.07)', shadowBlur: 18, shadowY: 3
  },
  {
    id: 'moyu', name: '玄墨', note: '玄墨 · 夜弈', bar: '#15181A',
    paper: '#15181A', card: '#1E2326', card2: '#262C2F',
    ink: '#E9E4D8', ink2: '#9AA3A1', line: '#2C3336',
    accent: '#C9A063', accentSoft: 'rgba(201,160,99,.16)', accentGlow: 'rgba(0,0,0,.5)',
    jade: '#7FA493', gold: '#C9A063',
    accentLine: 'rgba(201,160,99,.35)', inkLine: 'rgba(233,228,216,.42)', jadeLine: 'rgba(127,164,147,.4)',
    goldLine: 'rgba(201,160,99,.45)', goldTint: 'rgba(201,160,99,.14)', vermilion: '#D05A48',
    guestBg: '#201D19', jadeSoft: 'rgba(127,164,147,.15)', jadeInk: '#15181A',
    seal: SEAL_RED, sealInk: '#FBF7EF', sealPaper: 'rgba(233,228,216,.1)',
    whisperBg: '#E9E4D8', whisperInk: '#15181A',
    bubbleBg: 'rgba(201,160,99,.14)', bubbleLine: 'rgba(201,160,99,.55)', bubbleText: '#D8C39A',
    board: '#3B2E23', boardLine: 'rgba(214,190,150,.46)', boardLineStrong: 'rgba(214,190,150,.64)',
    chessLight: '#B8A98C', chessDark: '#54432F',
    xq1: '#24211C', xq2: '#1C1915', xqLine: 'rgba(201,160,99,.72)',
    c1: '#24211C', c2: '#1C1915',
    stoneRim: 'rgba(233,228,216,.39)', stoneRimW: 1.1,
    overlay: 'rgba(0,0,0,.6)',
    shadow: 'rgba(0,0,0,.5)', shadowBlur: 16, shadowY: 2
  }
];

const KEY = 'yj_theme_v1';

function byId(id) {
  for (let i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
  return null;
}

function readSaved() {
  try {
    const v = wx.getStorageSync(KEY);
    return byId(v) ? v : '';
  } catch (e) {
    return '';
  }
}

/* 棋盘釉光：素白（羊脂玉）／天青（青瓷釉）／玄墨（乌木）三套在底色之上、
   格线之下叠一层极淡的径向内光。数值取自 App 版各棋种的 sheen 渐变定义：
   五子棋与国象 cy 44%，象棋 cy 50% 且多一套玄墨。 */
const SHEEN = {
  subai: { cy: 0.44, stops: [[0, 'rgba(255,255,255,.12)'], [0.55, 'rgba(255,255,255,.04)'], [1, 'rgba(255,255,255,.03)']] },
  tianqing: { cy: 0.44, stops: [[0, 'rgba(255,255,255,.06)'], [0.55, 'rgba(255,255,255,.02)'], [1, 'rgba(28,60,76,.06)']] },
  moyu: { cy: 0.50, stops: [[0, 'rgba(255,255,255,.06)'], [0.55, 'rgba(255,255,255,.015)'], [1, 'rgba(0,0,0,.05)']] }
};

const api = {
  list: function () { return THEMES; },
  SERIF: SERIF,
  SANS: SANS,
  radius: 18,
  STAKE: TITLE.STAKE,
  SEAL_STAKE: TITLE.SEAL,
  /* 字体字符串拼装：serif 走系统宋体（App 的卡片名、说明、落款都用系统衬线），
     title 走内嵌京華子集（App 只给标题与印章用它） */
  serif: function (size, weight) { return (weight || 400) + ' ' + size + 'px ' + SERIF; },
  title: function (size, weight) {
    return (weight || 400) + ' ' + size + 'px ' + (titleReady ? '"' + titleFamily + '",' : '') + SERIF;
  },
  sans: function (size, weight) { return (weight || 400) + ' ' + size + 'px ' + SANS; },
  /* 楷体：只给「人名」用（见文件头 KAI_FILE 注释）。名字是玩家自取的，
     缺字时浏览器/小游戏按 font 串里的下一个字体回落，故末端仍挂 SERIF。 */
  kai: function (size, weight) {
    return (weight || 400) + ' ' + size + 'px ' + (kaiReady ? '"' + kaiFamily + '",' : '') + SERIF;
  },
  hasTitleFont: function () { return titleReady; },
  hasKaiFont: function () { return kaiReady; },
  /* 启动时调用：小游戏 wx.loadFont 同步返回可用的 family 名，失败返回空串 */
  loadTitleFont: function () {
    if (titleReady) return true;
    try {
      const name = wx.loadFont(TITLE_FILE);
      if (name) { titleFamily = name; titleReady = true; }
    } catch (e) {}
    return titleReady;
  },
  loadKaiFont: function () {
    if (kaiReady) return true;
    try {
      const name = wx.loadFont(KAI_FILE);
      if (name) { kaiFamily = name; kaiReady = true; }
    } catch (e) {}
    return kaiReady;
  }
};

function apply(theme) {
  api.id = theme.id;
  api.name = theme.name;
  const keys = Object.keys(theme);
  for (let i = 0; i < keys.length; i++) api[keys[i]] = theme[keys[i]];
}

/* 启动时读存档，默认暖米 */
apply(byId(readSaved()) || THEMES[0]);

/* 备份恢复后重新读主题 */
api.reload = function () {
  apply(byId(readSaved()) || THEMES[0]);
};

/* 在已填好底色的棋盘上叠釉光；opt.cy 覆盖中心高度比，opt.moyu 允许玄墨 */
api.sheen = function (ctx, x, y, w, h, r, opt) {
  opt = opt || {};
  const s = SHEEN[api.id];
  if (!s || (api.id === 'moyu' && !opt.moyu)) return false;

  const rr = Math.min(r || 0, w * 0.5, h * 0.5);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
  ctx.clip();

  ctx.translate(x + w * 0.5, y + h * (opt.cy != null ? opt.cy : s.cy));
  ctx.scale(1, h / w);
  const R = w * 0.76;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
  for (let i = 0; i < s.stops.length; i++) g.addColorStop(s.stops[i][0], s.stops[i][1]);
  ctx.fillStyle = g;
  ctx.fillRect(-w, -w, w * 2, w * 2);
  ctx.restore();
  return true;
};

/* 盘缘：对自各棋 .xx-board 的 box-shadow。
   opt.inset 为四边内阴影（象棋 inset 0 0 18px rgba(58,42,24,.20)），
   opt.hi 为顶部 1px 高光（国象 inset 0 1px 0 rgba(255,255,255,.35)）。
   都压在底色与釉光之上、格线与棋子之下，与 CSS 的绘制层级一致。 */
api.boardEdge = function (ctx, x, y, w, h, r, opt) {
  opt = opt || {};
  if (!opt.inset && !opt.hi) return false;

  const rr = Math.min(r || 0, w * 0.5, h * 0.5);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
  ctx.clip();

  if (opt.hi) {
    ctx.fillStyle = opt.hi;
    ctx.fillRect(x, y, w, 1);
  }

  if (opt.inset) {
    /* 用「盘外一圈描边 + 阴影」做内压边：阴影被裁进盘内，四边与圆角
       均匀过渡。旧版四条直线渐变在四角叠色，会发黑一圈，与 CSS 的
       inset box-shadow 不是一个东西。 */
    const c = opt.inset.color;
    const b = opt.inset.blur;
    const r0 = Math.min(rr + b * 0.5, (w + b) * 0.5, (h + b) * 0.5);
    const x0 = x - b * 0.5, y0 = y - b * 0.5, w0 = w + b, h0 = h + b;

    ctx.beginPath();
    ctx.moveTo(x0 + r0, y0);
    ctx.lineTo(x0 + w0 - r0, y0);
    ctx.arcTo(x0 + w0, y0, x0 + w0, y0 + r0, r0);
    ctx.lineTo(x0 + w0, y0 + h0 - r0);
    ctx.arcTo(x0 + w0, y0 + h0, x0 + w0 - r0, y0 + h0, r0);
    ctx.lineTo(x0 + r0, y0 + h0);
    ctx.arcTo(x0, y0 + h0, x0, y0 + h0 - r0, r0);
    ctx.lineTo(x0, y0 + r0);
    ctx.arcTo(x0, y0, x0 + r0, y0, r0);
    ctx.closePath();
    ctx.lineWidth = b;
    ctx.strokeStyle = c;
    ctx.shadowColor = c;
    ctx.shadowBlur = b;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.stroke();
  }

  ctx.restore();
  return true;
};

api.set = function (id) {
  const th = byId(id);
  if (!th) return false;
  apply(th);
  try { wx.setStorageSync(KEY, th.id); } catch (e) {}
  return true;
};

api.has = function (id) { return !!byId(id); };

module.exports = api;
