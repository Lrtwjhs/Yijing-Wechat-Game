/* 弈境 · 微信小游戏入口
   由小程序结构（App + Page + WXML/WXSS）改为单 Canvas 小游戏：
   上屏画布由 wx.createCanvas() 取得，页面栈、界面绘制、命中检测全部自管。 */

const T = require('./theme.js');
const UI = require('./core/ui.js');
const Store = require('./core/store.js');
const P = require('./core/page.js');
const Home = require('./screens/home.js');
const Users = require('./screens/users.js');
const Levels = require('./screens/levels.js');
const Sortition = require('./screens/sortition.js');
const Play = require('./screens/play.js');
const Archive = require('./screens/archive.js');
const Review = require('./screens/replay.js');
const Share = require('./core/share.js');
const ShareCard = require('./core/sharecard.js');
const Selfcheck = require('./core/selfcheck.js');

/* 开机清一遍残留：不属于现存账号的存档、棋谱、流水全部删掉 */
Store.sweep();

/* ---------- 画布与屏幕参数 ---------- */
const canvas = wx.createCanvas();
const ctx = canvas.getContext('2d');

function readWindow() {
  let info;
  try {
    info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
  } catch (e) {
    info = wx.getSystemInfoSync();
  }
  const W = info.windowWidth || info.screenWidth || 375;
  const H = info.windowHeight || info.screenHeight || 667;
  const sa = info.safeArea;
  return {
    W: W,
    H: H,
    DPR: info.pixelRatio || 2,
    /* 刘海区顶部内缩，与 App 版 env(safe-area-inset-top) 对应 */
    safeTop: (sa && sa.top) || 0,
    /* 底部手势条内缩，对应 env(safe-area-inset-bottom) */
    safeBottom: sa && sa.bottom ? Math.max(0, H - sa.bottom) : 0
  };
}

let win = readWindow();

/* 右上角胶囊由微信原生绘制，不能移动或隐藏，只能读位置后自行避让。
   本环境没有该接口（离屏测试、非小游戏宿主）就不避让；
   有接口但读不到尺寸时按默认几何估算——宁可多让一行，也不要压在胶囊上。 */
function readMenu() {
  if (typeof wx.getMenuButtonBoundingClientRect !== 'function') {
    P.setMenu(null);
    return;
  }
  let r = null;
  try {
    r = wx.getMenuButtonBoundingClientRect();
  } catch (e) {
    r = null;
  }
  P.setMenu(r && r.width > 0 ? r : P.estimateMenu(win.W, win.safeTop));
}

function resizeCanvas() {
  win = readWindow();
  readMenu();
  canvas.width = Math.round(win.W * win.DPR);
  canvas.height = Math.round(win.H * win.DPR);
  /* 每次重设尺寸都会清空变换矩阵，需重新缩放回逻辑像素 */
  ctx.setTransform(win.DPR, 0, 0, win.DPR, 0, 0);
  dirty = true;
}

/* ---------- 屏幕栈 ---------- */
const stack = [];
let dirty = true;

/* ---------- 轻提示（对自 App 版 #whisper：底部药丸、可折行、默认 1.8 秒） ---------- */
let toastText = '';
let toastT = 0;
let toastDur = 1.8;
const TOAST_LIFE = 1.8;
const TOAST_PAD_X = 13;
const TOAST_PAD_Y = 6;
const TOAST_GAP = 113.5;      /* 药丸底边距屏底：落在页脚诗句上方约 10px，与 App 版同值 */
const TOAST_FADE = 0.2;

const app = {
  invalidate: function () {
    dirty = true;
  },
  toast: function (text, ms) {
    toastText = text;
    toastDur = ms ? Math.max(0.6, ms / 1000) : TOAST_LIFE;
    toastT = 0;
    dirty = true;
  },
  openGame: function (id) {
    UI.press.reset();
    stack.push(new Users(app, id));
    dirty = true;
  },
  /* 用户页 → 难度页 → 执子页 → 对局，逐层入栈，返回即逐层出栈 */
  openLevels: function (gameId) {
    UI.press.reset();
    stack.push(new Levels(app, gameId));
    dirty = true;
  },
  openSortition: function (gameId, levelN) {
    UI.press.reset();
    stack.push(new Sortition(app, gameId, levelN));
    dirty = true;
  },
  openPlay: function (gameId, levelN, side, opts) {
    UI.press.reset();
    opts = opts || {};
    const p = new Play(app, gameId, {
      levelN: levelN, side: side,
      resume: !!opts.resume,
      snap: opts.snap || null
    });
    if (!p.engine) {
      app.toast('该棋种迁移中');
      return;
    }
    if (opts.replace && stack.length) stack.pop();   /* 读档换局：不叠两层对局 */
    stack.push(p);
    dirty = true;
  },
  /* 棋局：从用户页的账号行进，三组同屏（存档中 / 最近 / 手动）。
     进来即把该账号设为当前账号：继续对局、复盘、存谱都按它落库，
     与直接点账号行是同一个口径。 */
  openArchive: function (uid) {
    if (!uid) {
      app.toast('访客不留存档');
      return;
    }
    Store.setActive(uid);
    UI.press.reset();
    stack.push(new Archive(app, uid));
    dirty = true;
  },
  /* 复盘回放：单局，入口在棋局页与终局结算卡 */
  openReplay: function (uid, id) {
    if (!uid || !id) {
      app.toast('此局棋谱已不在');
      return;
    }
    UI.press.reset();
    stack.push(new Review(app, uid, id));
    dirty = true;
  },
  /* 归返大厅：保留栈底，其余全部出栈（各屏 destroy 由 Play 自行处理） */
  home: function () {
    UI.press.reset();
    while (stack.length > 1) {
      const s = stack.pop();
      if (s && s.destroy) s.destroy();
    }
    /* 回首页即换回品牌卡：否则分享出去的还是上一局的棋面 */
    ShareCard.make({});
    /* 上层刚退掉的那屏可能改过存档 / 棋谱，露出来的那屏自己重算 */
    const top = stack[stack.length - 1];
    if (top && top.refresh) top.refresh();
    dirty = true;
    /* 回大厅途中若已离开对局页，把暂存的新版本提示补上 */
    promptUpdate();
  },
  back: function () {
    UI.press.reset();
    if (stack.length > 1) {
      const s = stack.pop();
      if (s && s.destroy) s.destroy();
    }
    const top = stack[stack.length - 1];
    if (top && top.refresh) top.refresh();
    dirty = true;
    /* 离开对局页就提示新版本；仍在对局页则不打扰 */
    if (!inPlay()) promptUpdate();
  }
};

/* ---------- 渲染 ---------- */
/* 逐字折行：中文无空格，等宽推进；短句仍是一行，超过 80vw 才折（同 App 版 max-width） */
function wrapToast(text, maxW) {
  const out = [];
  const chars = Array.from(String(text));
  let line = '';
  for (let i = 0; i < chars.length; i++) {
    const next = line + chars[i];
    if (line && UI.measureSpaced(ctx, next, 1) > maxW) {
      out.push(line);
      line = chars[i];
    } else {
      line = next;
    }
  }
  out.push(line);
  return out.length ? out : [''];
}

/* 提示条的纵向位置：照抄 App 版 #whisper 的
   `position:fixed; left:50%; bottom:calc(113.5px + env(safe-area-inset-bottom))`
   —— 固定底距，不随页面内容浮动；113.5 让药丸底边落在页脚诗句上方。 */
function toastY(h) {
  return win.H - (TOAST_GAP + win.safeBottom) - h;
}

function drawToast() {
  if (!toastText) return;
  const W = win.W;
  const H = win.H;
  const life = toastDur;

  ctx.save();
  ctx.font = T.sans(13, 400);
  const maxTextW = W * 0.8 - TOAST_PAD_X * 2;
  const lines = wrapToast(toastText, maxTextW);
  const lineH = 13 * 1.5;
  let tw = 0;
  for (let i = 0; i < lines.length; i++) {
    tw = Math.max(tw, UI.measureSpaced(ctx, lines[i], 1));
  }
  const w = Math.min(W * 0.8, tw + TOAST_PAD_X * 2);
  const h = lines.length * lineH + TOAST_PAD_Y * 2;
  const x = (W - w) * 0.5;
  const fly = toastT < TOAST_FADE ? (1 - toastT / TOAST_FADE) * 8 : 0;
  const y = toastY(h) + fly;

  let a = 1;
  if (toastT < TOAST_FADE) a = toastT / TOAST_FADE;
  else if (toastT > life - TOAST_FADE) a = Math.max(0, (life - toastT) / TOAST_FADE);

  ctx.globalAlpha = a;
  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.22)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 6;
  UI.fillRoundRect(ctx, x, y, w, h, h * 0.5, 'rgba(38,34,31,.92)');
  ctx.restore();

  ctx.fillStyle = '#FBF7EF';
  for (let i = 0; i < lines.length; i++) {
    UI.drawSpacedText(ctx, lines[i], W * 0.5, y + TOAST_PAD_Y + lineH * (i + 0.5) + 4.6, 1, 'center');
  }
  ctx.restore();
}

function render() {
  const W = win.W;
  const H = win.H;
  const top = stack[stack.length - 1];
  if (!top) return;

  ctx.save();
  top.draw(ctx, W, H, win.safeTop, win.safeBottom);
  ctx.restore();

  drawToast();
}

let lastTs = 0;
function loop(ts) {
  const now = ts || Date.now();
  const dt = lastTs ? Math.min(0.05, (now - lastTs) / 1000) : 0.016;
  lastTs = now;

  if (toastText) {
    toastT += dt;
    if (toastT >= toastDur) toastText = '';
    dirty = true;
  }

  /* 屏内有逐帧动画（如对手思考的三点）时保持重绘 */
  const topScr = stack[stack.length - 1];
  if (topScr && topScr.animating && topScr.animating()) dirty = true;

  /* 按压强度逐帧推进：收在 130ms、弹回也是 130ms，必须持续重绘才看得到 */
  UI.press.tick();
  if (UI.press.busy()) dirty = true;

  if (dirty) {
    /* 先清标记再画：draw 里可能再次 invalidate（落子弹入、逐帧动画），
       若画完再清会把这一帧的续帧请求吞掉，动画就停在第一帧。 */
    dirty = false;
    render();
  }
  requestAnimationFrame(loop);
}

/* ---------- 触摸：按下到抬起位移小于阈值才算点击；超出则交给当前屏做拖动 ---------- */
let sx = 0;
let sy = 0;
let lastY = 0;
let lastX = 0;
let moved = false;
const MOVE_TOL = 12;

wx.onTouchStart(function (e) {
  const t = e.touches && e.touches[0];
  if (!t) return;
  sx = t.clientX;
  sy = t.clientY;
  lastY = sy;
  lastX = t.clientX;
  moved = false;
  /* 按下即登记按压块：各屏在绘制时给可点项带 pk，这里只做一次命中查询 */
  const top = stack[stack.length - 1];
  const hit = top && top.pressAt ? top.pressAt(sx, sy) : null;
  if (hit && hit.pk) {
    UI.press.begin(hit.pk);
    dirty = true;
  }
});

wx.onTouchMove(function (e) {
  const t = e.touches && e.touches[0];
  if (!t) return;
  if (Math.abs(t.clientX - sx) > MOVE_TOL || Math.abs(t.clientY - sy) > MOVE_TOL) {
    /* 位移超阈值即转为拖动：按压态立刻收掉，免得拖着列表还缩着 */
    if (!moved) UI.press.end();
    moved = true;
  }
  if (!moved) return;
  const top = stack[stack.length - 1];
  if (top && top.onDrag) {
    /* dy 在前，保持老屏的签名；第三参给横向位移（棋局页存谱翻页用） */
    top.onDrag(t.clientY - lastY, app, t.clientX - lastX);
  }
  lastY = t.clientY;
  lastX = t.clientX;
});

wx.onTouchEnd(function () {
  UI.press.end();
  if (moved) return;
  const top = stack[stack.length - 1];
  if (top && top.onTap) top.onTap(sx, sy, app);
  dirty = true;
});

wx.onTouchCancel(function () {
  UI.press.end();
  moved = true;
});

/* ---------- 生命周期 ---------- */
wx.onShow(function () {
  dirty = true;
});

/* 切后台即落档：对应 App 版 visibilitychange 的 flushSave。
   对局每落一手本来就写盘，这里补的是「礼数余量 / 对手情绪在两手之间变化」的那一小段。 */
wx.onHide(function () {
  const top = stack[stack.length - 1];
  if (top && top.saveNow) {
    try { top.saveNow(); } catch (e) {}
  }
});

wx.onWindowResize(function () {
  resizeCanvas();
});

/* 转发：注册后右上角菜单才会出现「转发」（文案在 core/share.js 一处） */
Share.register();

/* ---------- 版本更新 ----------
   小游戏在冷启动时自动检查并下载新包，默认要再冷启动一次才生效。
   下载完成（onUpdateReady）时，只要不在对局页就当场提示「立即重启」；
   对局中先记下，等离开对局页的那一步再提示——弹窗会打断棋手，
   虽然重启后能续档，也不如让人下完这一局。其他页弹窗不影响。
   选「稍后」也不影响——下次冷启动同样会切到新版本。 */
let pendingUpdate = null;   /* 已下载完、等离开对局页提示的 UpdateManager */
let updateAsked = false;    /* 本次会话提示过一次就不再反复打扰 */

function inPlay() {
  const t = stack[stack.length - 1];
  return !!(t && t instanceof Play);
}

function promptUpdate() {
  if (!pendingUpdate || updateAsked) return;
  updateAsked = true;
  const um = pendingUpdate;
  wx.showModal({
    title: '发现新版本',
    content: '新版本已下载完成，重启后生效。',
    confirmText: '立即重启',
    cancelText: '稍后',
    success: function (r) {
      if (r && r.confirm && um.applyUpdate) {
        try { um.applyUpdate(); } catch (e) {}
      }
    }
  });
}

function watchUpdate() {
  if (typeof wx === 'undefined' || typeof wx.getUpdateManager !== 'function') return;
  try {
    const um = wx.getUpdateManager();
    um.onUpdateReady(function () {
      pendingUpdate = um;
      if (!inPlay()) promptUpdate();   /* 对局中则等离开那一页再提示 */
    });
  } catch (e) {}
}

/* ---------- 启动 ---------- */
/* 标题字体先加载：小游戏 wx.loadFont 同步返回 family 名，失败则回落系统宋体。
   楷体同理（账号名、双方名等「人名」处用），两套都成功才算整套字体齐备。 */
T.loadTitleFont();
T.loadKaiFont();
/* 旧版遗留的超 7 字账号启动即清（连同战绩与存档），与 App 版口径一致 */
Store.pruneLong();
resizeCanvas();
/* 首屏是首页：先备一张品牌分享卡，冷启动后立刻转发也有图可用 */
ShareCard.make({});
/* 真机自检：开关（core/selfcheck.js 的 on）打开时接管整块画布，自己跑完把数字写在屏上。
   正式包关着，走下面的正常启动，一点不受影响。 */
if (Selfcheck.on) {
  Selfcheck.run({ ctx: ctx, win: win });
} else {
  stack.push(Home);
  watchUpdate();
  requestAnimationFrame(loop);
}
