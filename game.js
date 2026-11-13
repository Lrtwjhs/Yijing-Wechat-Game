/* 弈境 · 微信小游戏入口
   由小程序结构（App + Page + WXML/WXSS）改为单 Canvas 小游戏：
   上屏画布由 wx.createCanvas() 取得，页面栈、界面绘制、命中检测全部自管。 */

const T = require('./theme.js');
const UI = require('./core/ui.js');
const Store = require('./core/store.js');
const Home = require('./screens/home.js');
const Users = require('./screens/users.js');
const Levels = require('./screens/levels.js');
const Sortition = require('./screens/sortition.js');
const Play = require('./screens/play.js');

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

function resizeCanvas() {
  win = readWindow();
  canvas.width = Math.round(win.W * win.DPR);
  canvas.height = Math.round(win.H * win.DPR);
  /* 每次重设尺寸都会清空变换矩阵，需重新缩放回逻辑像素 */
  ctx.setTransform(win.DPR, 0, 0, win.DPR, 0, 0);
  dirty = true;
}

/* ---------- 屏幕栈 ---------- */
const stack = [];
let dirty = true;

/* ---------- 轻提示（小游戏无 wx.showToast 的稳定表现，自绘） ---------- */
let toastText = '';
let toastT = 0;
const TOAST_LIFE = 1.35;

const app = {
  invalidate: function () {
    dirty = true;
  },
  toast: function (text) {
    toastText = text;
    toastT = 0;
    dirty = true;
  },
  openGame: function (id) {
    stack.push(new Users(app, id));
    dirty = true;
  },
  /* 用户页 → 难度页 → 执子页 → 对局，逐层入栈，返回即逐层出栈 */
  openLevels: function (gameId) {
    stack.push(new Levels(app, gameId));
    dirty = true;
  },
  openSortition: function (gameId, levelN) {
    stack.push(new Sortition(app, gameId, levelN));
    dirty = true;
  },
  openPlay: function (gameId, levelN, side) {
    const p = new Play(app, gameId, { levelN: levelN, side: side });
    if (!p.engine) {
      app.toast('该棋种迁移中');
      return;
    }
    stack.push(p);
    dirty = true;
  },
  /* 归返大厅：保留栈底，其余全部出栈（各屏 destroy 由 Play 自行处理） */
  home: function () {
    while (stack.length > 1) {
      const s = stack.pop();
      if (s && s.destroy) s.destroy();
    }
    dirty = true;
  },
  back: function () {
    if (stack.length > 1) {
      const s = stack.pop();
      if (s && s.destroy) s.destroy();
    }
    dirty = true;
  }
};

/* ---------- 渲染 ---------- */
function drawToast() {
  if (!toastText) return;
  const W = win.W;
  const H = win.H;
  const u = W / 750;
  let a = 1;
  if (toastT < 0.12) a = toastT / 0.12;
  else if (toastT > TOAST_LIFE - 0.3) a = Math.max(0, (TOAST_LIFE - toastT) / 0.3);

  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = T.sans(26 * u, 400);
  const tw = ctx.measureText(toastText).width;
  const w = tw + 64 * u;
  const h = 76 * u;
  const x = (W - w) * 0.5;
  const y = H * 0.76;
  UI.fillRoundRect(ctx, x, y, w, h, 22 * u, 'rgba(26,26,26,.86)');
  ctx.fillStyle = T.paper;
  ctx.textAlign = 'center';
  ctx.fillText(toastText, W * 0.5, y + h * 0.5 + 9 * u);
  ctx.textAlign = 'left';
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
    if (toastT >= TOAST_LIFE) toastText = '';
    dirty = true;
  }

  /* 屏内有逐帧动画（如对手思考的三点）时保持重绘 */
  const topScr = stack[stack.length - 1];
  if (topScr && topScr.animating && topScr.animating()) dirty = true;

  if (dirty) {
    render();
    dirty = false;
  }
  requestAnimationFrame(loop);
}

/* ---------- 触摸：按下到抬起位移小于阈值才算点击；超出则交给当前屏做拖动 ---------- */
let sx = 0;
let sy = 0;
let lastY = 0;
let moved = false;
const MOVE_TOL = 12;

wx.onTouchStart(function (e) {
  const t = e.touches && e.touches[0];
  if (!t) return;
  sx = t.clientX;
  sy = t.clientY;
  lastY = sy;
  moved = false;
});

wx.onTouchMove(function (e) {
  const t = e.touches && e.touches[0];
  if (!t) return;
  if (Math.abs(t.clientX - sx) > MOVE_TOL || Math.abs(t.clientY - sy) > MOVE_TOL) moved = true;
  if (!moved) return;
  const top = stack[stack.length - 1];
  if (top && top.onDrag) {
    top.onDrag(t.clientY - lastY, app);
  }
  lastY = t.clientY;
});

wx.onTouchEnd(function () {
  if (moved) return;
  const top = stack[stack.length - 1];
  if (top && top.onTap) top.onTap(sx, sy, app);
  dirty = true;
});

wx.onTouchCancel(function () {
  moved = true;
});

/* ---------- 生命周期 ---------- */
wx.onShow(function () {
  dirty = true;
});

wx.onWindowResize(function () {
  resizeCanvas();
});

/* ---------- 启动 ---------- */
/* 标题字体先加载：小游戏 wx.loadFont 同步返回 family 名，失败则回落系统宋体 */
T.loadTitleFont();
/* 旧版遗留的超 7 字账号启动即清（连同战绩与存档），与 App 版口径一致 */
Store.pruneLong();
resizeCanvas();
stack.push(Home);
requestAnimationFrame(loop);
