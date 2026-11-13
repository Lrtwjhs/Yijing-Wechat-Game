/* 弈境 · 五子棋对局页（小程序 Canvas 2D 版）
   引擎：engine/gomoku-core.js（从 App 版 gomoku.js 1~739 行原样提取，纯计算）
   渲染：本文件 Canvas 2D 自绘，替代原 SVG 渲染层 */
const E = require('../../engine/gomoku-core.js');
const Open = require('../../engine/open.js');

const N = E.N;
const T = getApp().globalData.theme;
const LEVELS = ['入微', '求索', '登临'];

Page({
  data: {
    moves: 0,
    mySideText: '黑棋',
    levelText: LEVELS[1],
    tip: '轮到你落子'
  },

  board: null,
  ctx: null,
  size: 0,
  pad: 0,
  cell: 0,
  level: 2,
  me: E.BLACK,
  ai: E.WHITE,
  ended: false,
  thinking: false,
  lastMove: null,
  seq: null,

  onLoad() {
    this.board = new Array(N * N).fill(E.EMPTY);
  },

  onReady() {
    wx.createSelectorQuery().in(this).select('#board')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) {
          wx.showToast({ title: '画布初始化失败', icon: 'none' });
          return;
        }
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        const dpr = (wx.getSystemInfoSync().pixelRatio) || 2;
        canvas.width = res[0].width * dpr;
        canvas.height = res[0].height * dpr;
        ctx.scale(dpr, dpr);

        this.canvas = canvas;
        this.ctx = ctx;
        this.size = res[0].width;
        this.pad = Math.round(this.size * 0.055);
        this.cell = (this.size - this.pad * 2) / (N - 1);
        this.newGame();
      });
  },

  newGame() {
    this.board.fill(E.EMPTY);
    this.ended = false;
    this.thinking = false;
    this.lastMove = null;
    this.seq = null;
    /* 开局手气：每局首手随机，避免千局一点（原 App 由 YJ_OPEN 提供，此处仅取 seed） */
    E.setOpen(Open.create());
    E.setSides(this.me, this.ai);
    this.setData({ moves: 0, tip: '轮到你落子', mySideText: this.me === E.BLACK ? '黑棋' : '白棋' });
    this.draw();
    if (this.me === E.WHITE) this.aiTurn();
  },

  /* ---------- Canvas 绘制 ---------- */
  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const S = this.size, pad = this.pad, cell = this.cell;

    ctx.clearRect(0, 0, S, S);
    /* 盘底 */
    ctx.fillStyle = T.board;
    ctx.fillRect(0, 0, S, S);

    /* 格线 */
    ctx.strokeStyle = T.boardLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      const p = pad + i * cell;
      ctx.moveTo(pad, p);
      ctx.lineTo(pad + (N - 1) * cell, p);
      ctx.moveTo(p, pad);
      ctx.lineTo(p, pad + (N - 1) * cell);
    }
    ctx.stroke();

    /* 外框 */
    ctx.strokeStyle = T.boardLineStrong;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(pad, pad, (N - 1) * cell, (N - 1) * cell);

    /* 星位 */
    ctx.fillStyle = T.boardLineStrong;
    [[3, 3], [11, 3], [3, 11], [11, 11], [7, 7]].forEach(([x, y]) => {
      ctx.beginPath();
      ctx.arc(pad + x * cell, pad + y * cell, 2.6, 0, Math.PI * 2);
      ctx.fill();
    });

    /* 棋子 */
    const r = cell * 0.45;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const v = this.board[y * N + x];
        if (!v) continue;
        const cx = pad + x * cell, cy = pad + y * cell;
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

    /* 最后一手标记 */
    if (this.lastMove) {
      const { x, y, color } = this.lastMove;
      ctx.strokeStyle = color === E.BLACK ? 'rgba(255,255,255,.9)' : 'rgba(196,85,28,.95)';
      ctx.lineWidth = 1.6;
      const cx = pad + x * cell, cy = pad + y * cell, d = r * 0.45;
      ctx.beginPath();
      ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d);
      ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d);
      ctx.stroke();
    }
  },

  /* ---------- 交互 ---------- */
  onTouch(e) {
    if (this.ended || this.thinking) return;
    const t = e.touches && e.touches[0];
    if (!t) return;
    const fx = (t.x - this.pad) / this.cell;
    const fy = (t.y - this.pad) / this.cell;
    const x = Math.round(fx), y = Math.round(fy);
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    /* 吸附：距交叉点超过半格视为误触 */
    if (Math.abs(fx - x) > 0.5 || Math.abs(fy - y) > 0.5) return;
    if (this.board[y * N + x] !== E.EMPTY) return;
    this.place(x, y, this.me);
  },

  place(x, y, color) {
    this.board[y * N + x] = color;
    this.lastMove = { x, y, color };
    const moves = (this.data.moves || 0) + 1;
    this.draw();

    if (this.isWin(x, y, color)) {
      this.ended = true;
      const win = color === this.me;
      this.setData({ moves, tip: win ? '你赢了' : 'AI 胜' });
      this.draw();
      return;
    }
    if (moves >= N * N) {
      this.ended = true;
      this.setData({ moves, tip: '棋盘已满 · 和棋' });
      return;
    }
    this.setData({ moves });
    if (color === this.me) this.aiTurn();
  },

  isWin(x, y, color) {
    const b = this.board;
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let d = 0; d < 4; d++) {
      const dx = dirs[d][0], dy = dirs[d][1];
      let n = 1;
      for (let s = 1; s < 5; s++) {
        const nx = x + dx * s, ny = y + dy * s;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || b[ny * N + nx] !== color) break;
        n++;
      }
      for (let s = 1; s < 5; s++) {
        const nx = x - dx * s, ny = y - dy * s;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || b[ny * N + nx] !== color) break;
        n++;
      }
      if (n >= 5) return true;
    }
    return false;
  },

  aiTurn() {
    if (this.ended) return;
    this.thinking = true;
    this.setData({ tip: 'AI 思考中…' });
    /* 让出一帧给 UI，再跑计算（lv1~3 均为毫秒到数十毫秒级） */
    setTimeout(() => {
      let m = null;
      try {
        m = E.aiMove(this.level, this.board, false, null);
      } catch (err) {
        m = null;
      }
      this.thinking = false;
      if (this.ended) return;
      if (!m) {
        this.setData({ tip: 'AI 无着可落' });
        return;
      }
      if (this.board[m.y * N + m.x] !== E.EMPTY) {
        /* 兜底：引擎给出已占点则找第一个空位 */
        const k = this.board.indexOf(E.EMPTY);
        if (k < 0) { this.ended = true; this.setData({ tip: '棋盘已满 · 和棋' }); return; }
        m = { x: k % N, y: Math.floor(k / N) };
      }
      this.place(m.x, m.y, this.ai);
      if (!this.ended) this.setData({ tip: '轮到你落子' });
    }, 60);
  },

  onLevel() {
    this.level = this.level % 3 + 1;
    this.setData({ levelText: LEVELS[this.level - 1] });
    wx.showToast({ title: '难度：' + LEVELS[this.level - 1], icon: 'none' });
  },

  onRestart() {
    if (this.thinking) return;
    this.newGame();
  }
});
