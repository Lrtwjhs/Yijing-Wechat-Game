/* 弈境 · 五子棋对局屏（小游戏 Canvas 版）
   引擎：engine/gomoku-core.js（纯计算，原样复用）
   交互：小游戏只有 wx.onTouchStart 全屏事件，返回键、难度、重开都由本屏自绘并做命中检测 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const E = require('../engine/gomoku-core.js');
const Open = require('../engine/open.js');

const N = E.N;
const LEVELS = ['入微', '求索', '登临'];

function Play(app) {
  this.app = app;
  this.board = new Array(N * N).fill(E.EMPTY);
  this.level = 2;
  this.me = E.BLACK;
  this.ai = E.WHITE;
  this.moves = 0;
  this.ended = false;
  this.thinking = false;
  this.lastMove = null;
  this.tip = '轮到你落子';
  /* 布局缓存，draw 时写入，onTap 复用 */
  this.L = null;
  this.newGame();
}

Play.prototype.newGame = function () {
  this.board.fill(E.EMPTY);
  this.moves = 0;
  this.ended = false;
  this.thinking = false;
  this.lastMove = null;
  this.tip = '轮到你落子';
  E.setOpen(Open.create());
  E.setSides(this.me, this.ai);
  this.app.invalidate();
  if (this.me === E.WHITE) this.aiTurn();
};

/* ---------- 布局 ---------- */
Play.prototype.layout = function (W, H, insetTop) {
  const u = W / 750;
  const padX = 32 * u;
  const topY = insetTop + 12 * u;
  const barH = 72 * u;
  const boardW = 686 * u;
  const boardX = (W - boardW) * 0.5;
  const boardY = topY + barH + 56 * u;
  const ctrlY = boardY + boardW + 28 * u;

  this.L = {
    u: u,
    padX: padX,
    topY: topY,
    barH: barH,
    boardX: boardX,
    boardY: boardY,
    boardW: boardW,
    ctrlY: ctrlY,
    back: { x: padX, y: topY, w: 72 * u, h: 72 * u },
    level: { x: W - padX - 200 * u, y: topY, w: 200 * u, h: 72 * u },
    restart: { x: (W - 260 * u) * 0.5, y: ctrlY + 62 * u, w: 260 * u, h: 76 * u }
  };
  return this.L;
};

/* ---------- 绘制 ---------- */
Play.prototype.draw = function (ctx, W, H, insetTop) {
  const L = this.layout(W, H, insetTop);
  const u = L.u;

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);

  /* 顶栏：返回 */
  ctx.strokeStyle = T.ink;
  ctx.lineWidth = Math.max(1.6, 2.4 * u);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const bx = L.back.x + 20 * u;
  const byc = L.back.y + L.back.h * 0.5;
  ctx.beginPath();
  ctx.moveTo(bx + 10 * u, byc - 14 * u);
  ctx.lineTo(bx - 6 * u, byc);
  ctx.lineTo(bx + 10 * u, byc + 14 * u);
  ctx.stroke();

  /* 顶栏：棋名 */
  ctx.font = T.serif(34 * u, 400);
  ctx.fillStyle = T.ink;
  ctx.textAlign = 'center';
  ctx.fillText('五 子 棋', W * 0.5, L.topY + L.barH * 0.5 + 12 * u);
  ctx.textAlign = 'left';

  /* 状态行：我 / 手数 / AI 难度 */
  const capBase = L.topY + L.barH + 32 * u;
  ctx.font = T.serif(26 * u, 400);
  ctx.fillStyle = T.ink;
  ctx.fillText('我 · ' + (this.me === E.BLACK ? '黑棋' : '白棋'), L.padX + 4 * u, capBase);

  ctx.font = T.serif(24 * u, 400);
  ctx.fillStyle = T.ink2;
  ctx.textAlign = 'center';
  ctx.fillText('第 ' + this.moves + ' 手', W * 0.5, capBase);
  ctx.textAlign = 'left';

  ctx.font = T.serif(26 * u, 400);
  ctx.fillStyle = this.thinking ? T.ink2 : T.ink;
  ctx.textAlign = 'right';
  ctx.fillText('AI · ' + LEVELS[this.level - 1] + ' ›', W - L.padX - 4 * u, capBase);
  ctx.textAlign = 'left';

  /* 棋盘 */
  this.drawBoard(ctx, L);

  /* 提示与按钮 */
  ctx.font = T.serif(26 * u, 400);
  ctx.fillStyle = T.ink2;
  ctx.textAlign = 'center';
  ctx.fillText(this.tip, W * 0.5, L.ctrlY + 30 * u);
  ctx.textAlign = 'left';

  UI.fillRoundRect(ctx, L.restart.x, L.restart.y, L.restart.w, L.restart.h, 26 * u, T.jade);
  ctx.font = T.sans(28 * u, 400);
  ctx.fillStyle = T.paper;
  ctx.textAlign = 'center';
  ctx.fillText('重开一局', W * 0.5, L.restart.y + L.restart.h * 0.5 + 10 * u);
  ctx.textAlign = 'left';
};

Play.prototype.drawBoard = function (ctx, L) {
  const u = L.u;
  const S = L.boardW;
  const pad = Math.round(S * 0.055);
  const cell = (S - pad * 2) / (N - 1);
  const ox = L.boardX;
  const oy = L.boardY;
  const r = cell * 0.45;

  /* 底板 + 投影（WXSS 的 border-radius + box-shadow 对应写法） */
  UI.withShadow(ctx, 'rgba(60,40,20,.18)', 18 * u, 6 * u, function () {
    UI.fillRoundRect(ctx, ox, oy, S, S, 28 * u, T.board);
  });

  ctx.save();
  UI.roundRectPath(ctx, ox, oy, S, S, 28 * u);
  ctx.clip();

  const x0 = ox + pad;
  const y0 = oy + pad;
  const span = (N - 1) * cell;

  /* 格线 */
  ctx.strokeStyle = T.boardLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    const p = pad + i * cell;
    ctx.moveTo(x0, oy + p);
    ctx.lineTo(x0 + span, oy + p);
    ctx.moveTo(ox + p, y0);
    ctx.lineTo(ox + p, y0 + span);
  }
  ctx.stroke();

  /* 外框 */
  ctx.strokeStyle = T.boardLineStrong;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(x0, y0, span, span);

  /* 星位 */
  ctx.fillStyle = T.boardLineStrong;
  const stars = [[3, 3], [11, 3], [3, 11], [11, 11], [7, 7]];
  for (let i = 0; i < stars.length; i++) {
    ctx.beginPath();
    ctx.arc(x0 + stars[i][0] * cell, y0 + stars[i][1] * cell, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  /* 棋子 */
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const v = this.board[y * N + x];
      if (!v) continue;
      const cx = x0 + x * cell;
      const cy = y0 + y * cell;
      const g = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.36, r * 0.12, cx, cy, r * 1.02);
      if (v === E.BLACK) {
        g.addColorStop(0, '#6a6a6a');
        g.addColorStop(1, '#050505');
      } else {
        g.addColorStop(0, '#ffffff');
        g.addColorStop(1, '#d8d8d8');
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      if (v === E.WHITE) {
        ctx.strokeStyle = 'rgba(0,0,0,.15)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }
  }

  /* 最后一手：白子用朱色、黑子用白色描叉，与 App 版一致 */
  if (this.lastMove) {
    const m = this.lastMove;
    const cx = x0 + m.x * cell;
    const cy = y0 + m.y * cell;
    const d = r * 0.45;
    ctx.strokeStyle = m.color === E.BLACK ? 'rgba(255,255,255,.9)' : 'rgba(196,85,28,.95)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - d, cy - d);
    ctx.lineTo(cx + d, cy + d);
    ctx.moveTo(cx + d, cy - d);
    ctx.lineTo(cx - d, cy + d);
    ctx.stroke();
  }

  ctx.restore();
};

/* ---------- 交互 ---------- */
Play.prototype.onTap = function (x, y) {
  const L = this.L;
  if (!L) return false;

  /* 返回 */
  if (inRect(x, y, L.back)) {
    this.app.back();
    return true;
  }

  /* 难度循环切换 */
  if (inRect(x, y, L.level)) {
    this.level = this.level % 3 + 1;
    this.app.toast('难度：' + LEVELS[this.level - 1]);
    this.app.invalidate();
    return true;
  }

  /* 重开 */
  if (inRect(x, y, L.restart)) {
    if (this.thinking) {
      this.app.toast('AI 正在思考');
      return true;
    }
    this.newGame();
    return true;
  }

  /* 棋盘落子 */
  const pad = Math.round(L.boardW * 0.055);
  const cell = (L.boardW - pad * 2) / (N - 1);
  const fx = (x - L.boardX - pad) / cell;
  const fy = (y - L.boardY - pad) / cell;
  if (fx < -0.5 || fy < -0.5 || fx > N - 0.5 || fy > N - 0.5) return false;

  if (this.ended || this.thinking) return true;

  const gx = Math.round(fx);
  const gy = Math.round(fy);
  if (gx < 0 || gy < 0 || gx >= N || gy >= N) return true;
  /* 吸附阈值：偏离交叉点超过半格视为误触 */
  if (Math.abs(fx - gx) > 0.5 || Math.abs(fy - gy) > 0.5) return true;
  if (this.board[gy * N + gx] !== E.EMPTY) return true;

  this.place(gx, gy, this.me);
  return true;
};

Play.prototype.place = function (x, y, color) {
  this.board[y * N + x] = color;
  this.lastMove = { x: x, y: y, color: color };
  this.moves += 1;

  if (this.isWin(x, y, color)) {
    this.ended = true;
    this.tip = color === this.me ? '你赢了' : 'AI 胜';
    this.app.invalidate();
    return;
  }
  if (this.moves >= N * N) {
    this.ended = true;
    this.tip = '棋盘已满 · 和棋';
    this.app.invalidate();
    return;
  }

  if (color === this.me) {
    this.aiTurn();
  } else {
    this.tip = '轮到你落子';
  }
  this.app.invalidate();
};

Play.prototype.isWin = function (x, y, color) {
  const b = this.board;
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
  for (let d = 0; d < 4; d++) {
    const dx = dirs[d][0];
    const dy = dirs[d][1];
    let n = 1;
    for (let s = 1; s < 5; s++) {
      const nx = x + dx * s;
      const ny = y + dy * s;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N || b[ny * N + nx] !== color) break;
      n++;
    }
    for (let s = 1; s < 5; s++) {
      const nx = x - dx * s;
      const ny = y - dy * s;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N || b[ny * N + nx] !== color) break;
      n++;
    }
    if (n >= 5) return true;
  }
  return false;
};

Play.prototype.aiTurn = function () {
  if (this.ended) return;
  const self = this;
  this.thinking = true;
  this.tip = 'AI 思考中…';
  this.app.invalidate();

  /* 让出一帧给渲染，再跑搜索（lv1~3 均为毫秒到数十毫秒级） */
  setTimeout(function () {
    if (self.ended) {
      self.thinking = false;
      return;
    }
    let m = null;
    try {
      m = E.aiMove(self.level, self.board, false, null);
    } catch (err) {
      m = null;
    }
    self.thinking = false;

    if (self.ended) return;
    if (!m) {
      self.tip = 'AI 无着可落';
      self.app.invalidate();
      return;
    }
    if (self.board[m.y * N + m.x] !== E.EMPTY) {
      /* 兜底：引擎给出已占点则取第一个空位 */
      const k = self.board.indexOf(E.EMPTY);
      if (k < 0) {
        self.ended = true;
        self.tip = '棋盘已满 · 和棋';
        self.app.invalidate();
        return;
      }
      m = { x: k % N, y: Math.floor(k / N) };
    }
    self.place(m.x, m.y, self.ai);
  }, 60);
};

function inRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

module.exports = Play;
