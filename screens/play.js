/* 弈境 · 通用对局屏（小游戏 Canvas 版）
   五种棋共用这一层：顶栏、信息条、棋盘区域、状态行、底部按钮、结果浮层、二次确认、存档。
   各棋种只提供 engine/*.js 的 create()，自己负责「画棋盘 + 处理点到棋盘」。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const Rank = require('../engine/rank.js');

const GAMES = {
  gomoku: require('../engine/gomoku.js'),
  reversi: require('../engine/reversi.js'),
  go: require('../engine/go.js'),
  xiangqi: require('../engine/xiangqi.js'),
  chess: require('../engine/chess.js')
};

const SAVE_PREFIX = 'yj_save_v1_';

/* 档位序号 → 连续难度刻度（与 App 版交互里的一把尺子对齐） */
const LEVEL_D = [2, 5, 7, 8.6, 10];

function Play(app, gameId, opts) {
  opts = opts || {};
  this.app = app;
  this.gameId = gameId;
  this.mod = GAMES[gameId];
  this.L = null;
  this.tip = '';
  this.over = null;        /* { title, sub, result } */
  this.askBox = null;      /* { title, msg, okText, onOk, cancelText } */
  this.mood = { m: 0, s: null, still: 0, play: 2 };
  this.engine = null;

  if (!this.mod) return;

  /* 执子：五种棋的执子名不同（黑白棋「执黑/执白」、象棋「执红/执黑」），
     默认取该棋种的第一项，未传则不再假定黑白 */
  const sides = this.mod.sides || [];
  this.side = opts.side || (sides[0] ? sides[0].id : 'black');
  this.sideName = sides[0] ? sides[0].name : '执黑';
  for (let i = 0; i < sides.length; i++) {
    if (sides[i].id === this.side) this.sideName = sides[i].name;
  }
  this.levelN = opts.levelN || 3;

  this.boot();
}

Play.prototype.saveKey = function () {
  return SAVE_PREFIX + this.gameId + '_' + this.side;
};

/* ---------- 引擎上下文：把 App 版 ctx 的那套契约在本屏实现 ---------- */
Play.prototype.makeCtx = function () {
  const self = this;
  return {
    level: LEVEL_D[this.levelN - 1] || 7,
    levelN: this.levelN,
    levelName: Rank.nameOf(this.levelN),
    mood: this.mood,
    side: this.side,
    sideName: this.sideName,
    you: '你',
    youCap: '你',
    thinking: function (on) {
      self.thinking = !!on;
      self.app.invalidate();
    },
    status: function (t) {
      self.tip = String(t == null ? '' : t);
      self.app.invalidate();
    },
    gameOver: function (title, sub, result, why) {
      self.over = { title: title, sub: sub, result: result, why: why };
      self.clearSave();
      self.app.invalidate();
    },
    note: function (text) {
      self.app.toast(text);
    },
    vibrate: function (p) {
      try {
        if (p && p.length) {
          wx.vibrateShort({ type: 'medium' });
        } else {
          wx.vibrateShort({ type: 'light' });
        }
      } catch (e) {}
    },
    tap: function () {
      self.saveNow();
    },
    save: function () {
      self.saveNow();
    },
    newGame: function () {
      self.clearSave();
      self.saveNow();
    },
    lockOffer: function () {},
    lockLeave: function () {},
    aiAsk: function () {},
    confirm: function (title, msg, okText, onOk, cancelText) {
      self.askBox = {
        title: title, msg: msg, okText: okText || '确定',
        onOk: onOk, cancelText: cancelText
      };
      self.app.invalidate();
    }
  };
};

Play.prototype.boot = function () {
  const self = this;
  const ctx = this.makeCtx();
  this.ctx = ctx;
  this.engine = this.mod.create({
    ctx: ctx,
    invalidate: function () { self.app.invalidate(); }
  });
  this.thinking = false;
  this.tip = this.tip || '轮到你落子';
  this.saveNow();
};

/* ---------- 存档 ---------- */
Play.prototype.saveNow = function () {
  if (!this.engine || !this.engine.snapshot) return;
  try {
    wx.setStorageSync(this.saveKey(), {
      e: this.engine.snapshot(),
      lv: this.levelN,
      ts: Date.now()
    });
  } catch (e) {}
};

Play.prototype.clearSave = function () {
  try { wx.removeStorageSync(this.saveKey()); } catch (e) {}
};

Play.prototype.resume = function () {
  try {
    const st = wx.getStorageSync(this.saveKey());
    if (!st || !st.e || !this.engine || !this.engine.restore) return false;
    if (st.lv) this.levelN = st.lv;
    return this.engine.restore(st.e) !== false;
  } catch (e) {
    return false;
  }
};

/* ---------- 布局 ---------- */
Play.prototype.layout = function (W, H, safeTop, safeBottom) {
  const padX = 16;
  const barH = 50;
  const capH = 30;
  const statusH = 32;
  const btnH = 52;
  const top = safeTop + 8;

  const colCount = this.mod.cols || 8;
  const rowCount = this.mod.rows || 8;

  const infoY = top + barH;
  const statusY = infoY + capH + 8;

  const availTop = statusY + statusH + 10;
  const availBottom = H - safeBottom - btnH - 16;
  const availH = Math.max(160, availBottom - availTop);
  const availW = W - padX * 2;

  /* 棋盘按格数比例定形：围棋/象棋非正方形，仍以「格」为单位换算 */
  let bw, bh;
  if (colCount === rowCount) {
    const side = Math.min(availW, availH);
    bw = side;
    bh = side;
  } else {
    const cell = Math.min(availW / colCount, availH / rowCount);
    bw = cell * colCount;
    bh = cell * rowCount;
  }
  const bx = (W - bw) * 0.5;
  const by = availTop + (availH - bh) * 0.5;

  const btnY = H - safeBottom - btnH - 14;
  const btnGap = 8;

  /* 按钮由棋种提供：围棋有「停一手 / 更多」，其余四种是「悔棋 / 提示 / 重开 / 礼数」 */
  const defs = this.getBtns();
  const n = defs.length || 4;
  const btnW = (W - padX * 2 - btnGap * (n - 1)) / n;

  const btns = [];
  for (let i = 0; i < n; i++) {
    btns.push({
      x: padX + i * (btnW + btnGap), y: btnY, w: btnW, h: btnH,
      id: defs[i] ? defs[i].id : '',
      label: defs[i] ? defs[i].label : '',
      on: defs[i] ? !!defs[i].on : false
    });
  }

  this.L = {
    W: W, H: H,
    barH: barH, top: top,
    back: { x: padX, y: top, w: 44, h: barH },
    title: { x: W * 0.5, y: top + barH * 0.5 },
    level: { x: W - padX - 96, y: top, w: 96, h: barH },
    infoY: infoY + 20,
    statusY: statusY + 20,
    board: { x: bx, y: by, w: bw, h: bh },
    btns: btns,
    btnUndo: btns[0],
    btnHint: btns[1],
    btnRe: btns[2],
    btnMore: btns[3]
  };
  return this.L;
};

/* 底部按钮：优先由棋种提供（围棋要「停一手」与「更多」），否则用五棋通用的四项 */
Play.prototype.getBtns = function () {
  if (this.engine && this.engine.actions) return this.engine.actions();
  const e = this.engine;
  return [
    { id: 'undo', label: '悔棋', on: !!(e && e.canUndo && e.canUndo()) },
    { id: 'hint', label: '提示', on: !!(e && e.canHint && e.canHint()) },
    { id: 'restart', label: '重开', on: !this.thinking },
    { id: 'more', label: '礼数', on: !this.over }
  ];
};

/* ---------- 绘制 ---------- */
Play.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
  const L = this.layout(W, H, safeTop, safeBottom);

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);

  /* 顶栏：返回箭头 */
  ctx.strokeStyle = T.ink;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const bx = L.back.x + 8;
  const byc = L.back.y + L.back.h * 0.5;
  ctx.beginPath();
  ctx.moveTo(bx + 10, byc - 8);
  ctx.lineTo(bx, byc);
  ctx.lineTo(bx + 10, byc + 8);
  ctx.stroke();

  /* 顶栏：棋名 */
  ctx.font = T.title(21, 400);
  ctx.fillStyle = T.ink;
  ctx.textAlign = 'center';
  ctx.fillText(this.mod.name, L.title.x, L.title.y + 7);
  ctx.textAlign = 'left';

  /* 顶栏：难度（点击循环切档） */
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink2;
  ctx.textAlign = 'right';
  ctx.fillText(Rank.nameOf(this.levelN) + ' ›', W - 16, L.title.y + 5);
  ctx.textAlign = 'left';

  /* 信息条：我方 · 中段 · 对手 */
  ctx.font = T.serif(13, 400);
  ctx.fillStyle = T.ink;
  ctx.fillText(this.sideName + ' · 你', 16, L.infoY);
  if (this.engine && this.engine.hud) {
    const hud = this.engine.hud();
    if (hud) {
      ctx.fillStyle = T.ink2;
      ctx.textAlign = 'center';
      ctx.fillText(hud, W * 0.5, L.infoY);
      ctx.textAlign = 'left';
    }
  }
  ctx.fillStyle = this.thinking ? T.gold : T.ink2;
  ctx.textAlign = 'right';
  ctx.fillText('AI · ' + Rank.nameOf(this.levelN), W - 16, L.infoY);
  ctx.textAlign = 'left';

  /* 棋盘 */
  if (this.engine) this.engine.draw(ctx, L.board);

  /* 状态行 */
  ctx.font = T.serif(13, 400);
  ctx.fillStyle = this.thinking ? T.ink2 : T.ink;
  ctx.textAlign = 'center';
  ctx.fillText(this.tip || '', W * 0.5, L.statusY);
  ctx.textAlign = 'left';

  /* 底部按钮 */
  for (let i = 0; i < L.btns.length; i++) {
    this.drawBtn(ctx, L.btns[i], L.btns[i].label, L.btns[i].on);
  }

  /* 浮层 */
  if (this.askBox) this.drawAsk(ctx, W, H);
  if (this.over) this.drawOver(ctx, W, H);
};

Play.prototype.drawBtn = function (ctx, r, label, on) {
  UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 10, on ? T.line : T.line);
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = on ? T.ink : T.ink2;
  ctx.globalAlpha = on ? 1 : 0.42;
  ctx.textAlign = 'center';
  ctx.fillText(label, r.x + r.w * 0.5, r.y + r.h * 0.5 + 5);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
};

Play.prototype.drawAsk = function (ctx, W, H) {
  const b = this.askBox;
  ctx.fillStyle = T.overlay;
  ctx.fillRect(0, 0, W, H);

  /* 竖排菜单（礼数三项） */
  if (b.menu) {
    const cw = Math.min(W - 56, 320);
    const ch = 80 + b.menu.length * 48 + 56;
    const cx = (W - cw) * 0.5;
    const cy = (H - ch) * 0.5;
    UI.fillRoundRect(ctx, cx, cy, cw, ch, 14, T.card);

    ctx.textAlign = 'center';
    ctx.font = T.title(18, 400);
    ctx.fillStyle = T.ink;
    ctx.fillText(b.title, W * 0.5, cy + 38);
    ctx.font = T.serif(12, 400);
    ctx.fillStyle = T.ink2;
    ctx.fillText(b.msg || '', W * 0.5, cy + 62);

    this.menuRects = [];
    for (let i = 0; i < b.menu.length; i++) {
      const r = { x: cx + 20, y: cy + 78 + i * 48, w: cw - 40, h: 42 };
      this.menuRects.push(r);
      UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 8, T.line);
      ctx.font = T.serif(15, 400);
      ctx.fillStyle = T.ink;
      ctx.fillText(b.menu[i].text, r.x + r.w * 0.5, r.y + 27);
    }
    const cr = { x: cx + 20, y: cy + ch - 50, w: cw - 40, h: 38 };
    this.menuCancel = cr;
    ctx.font = T.serif(14, 400);
    ctx.fillStyle = T.ink2;
    ctx.fillText(b.cancelText || '回返', cr.x + cr.w * 0.5, cr.y + 25);
    ctx.textAlign = 'left';
    return;
  }

  const cw = Math.min(W - 56, 320);
  const ch = 176;
  const cx = (W - cw) * 0.5;
  const cy = (H - ch) * 0.5;

  UI.fillRoundRect(ctx, cx, cy, cw, ch, 14, T.card);

  ctx.textAlign = 'center';
  ctx.font = T.title(18, 400);
  ctx.fillStyle = T.ink;
  ctx.fillText(b.title, W * 0.5, cy + 42);

  ctx.font = T.serif(13, 400);
  ctx.fillStyle = T.ink2;
  wrapText(ctx, b.msg, W * 0.5, cy + 72, cw - 40, 22);

  const bw = (cw - 40 - 10) / 2;
  this.askOk = { x: cx + 20, y: cy + ch - 52, w: bw, h: 40 };
  this.askNo = { x: cx + 20 + bw + 10, y: cy + ch - 52, w: bw, h: 40 };

  UI.fillRoundRect(ctx, this.askOk.x, this.askOk.y, bw, 40, 8, T.jade);
  ctx.fillStyle = T.paper;
  ctx.font = T.serif(15, 400);
  ctx.fillText(b.okText || '确定', this.askOk.x + bw * 0.5, this.askOk.y + 26);

  if (b.cancelText !== null) {
    UI.strokeRoundRect(ctx, this.askNo.x, this.askNo.y, bw, 40, 8, T.line);
    ctx.fillStyle = T.ink2;
    ctx.fillText(b.cancelText || '取消', this.askNo.x + bw * 0.5, this.askNo.y + 26);
  }
  ctx.textAlign = 'left';
};

Play.prototype.drawOver = function (ctx, W, H) {
  const o = this.over;
  ctx.fillStyle = T.overlay;
  ctx.fillRect(0, 0, W, H);
  const cw = Math.min(W - 56, 300);
  const ch = 190;
  const cx = (W - cw) * 0.5;
  const cy = (H - ch) * 0.5;

  UI.fillRoundRect(ctx, cx, cy, cw, ch, 14, T.card);

  ctx.textAlign = 'center';
  ctx.font = T.title(22, 400);
  ctx.fillStyle = o.result === 'win' ? T.accent : T.ink;
  ctx.fillText(o.title, W * 0.5, cy + 52);

  ctx.font = T.serif(13, 400);
  ctx.fillStyle = T.ink2;
  ctx.fillText(o.sub || '', W * 0.5, cy + 82);

  const bw = (cw - 40 - 10) / 2;
  this.overAgain = { x: cx + 20, y: cy + ch - 58, w: bw, h: 42 };
  this.overBack = { x: cx + 20 + bw + 10, y: cy + ch - 58, w: bw, h: 42 };

  UI.fillRoundRect(ctx, this.overAgain.x, this.overAgain.y, bw, 42, 8, T.jade);
  ctx.fillStyle = T.paper;
  ctx.font = T.serif(15, 400);
  ctx.fillText('再来一局', this.overAgain.x + bw * 0.5, this.overAgain.y + 27);

  UI.strokeRoundRect(ctx, this.overBack.x, this.overBack.y, bw, 42, 8, T.line);
  ctx.fillStyle = T.ink2;
  ctx.fillText('返回', this.overBack.x + bw * 0.5, this.overBack.y + 27);
  ctx.textAlign = 'left';
};

function wrapText(ctx, text, cx, y, maxW, lh) {
  const lines = String(text || '').split('\n');
  let yy = y;
  for (let n = 0; n < lines.length; n++) {
    const chars = Array.from(lines[n]);
    let line = '';
    for (let i = 0; i < chars.length; i++) {
      const t = line + chars[i];
      if (ctx.measureText(t).width > maxW && line) {
        ctx.fillText(line, cx, yy);
        line = chars[i];
        yy += lh;
      } else {
        line = t;
      }
    }
    if (line) { ctx.fillText(line, cx, yy); }
    yy += lh;
  }
}

/* ---------- 交互 ---------- */
Play.prototype.onTap = function (x, y) {
  const L = this.L;
  if (!L) return false;

  /* 结果浮层优先 */
  if (this.over) {
    if (inRect(x, y, this.overAgain)) {
      this.over = null;
      this.engine.restart();
      this.saveNow();
      this.app.invalidate();
      return true;
    }
    if (inRect(x, y, this.overBack)) {
      this.over = null;
      this.app.back();
      return true;
    }
    return true;
  }

  /* 二次确认 / 礼数菜单 */
  if (this.askBox) {
    const b = this.askBox;
    if (b.menu) {
      for (let i = 0; i < b.menu.length; i++) {
        if (inRect(x, y, this.menuRects && this.menuRects[i])) {
          this.askBox = null;
          try { b.menu[i].fn(); } catch (e) {}
          this.app.invalidate();
          return true;
        }
      }
      if (inRect(x, y, this.menuCancel)) {
        this.askBox = null;
        this.app.invalidate();
      }
      return true;
    }
    if (inRect(x, y, this.askOk)) {
      this.askBox = null;
      try { if (b.onOk) b.onOk(); } catch (e) {}
      this.app.invalidate();
      return true;
    }
    if (b.cancelText !== null && inRect(x, y, this.askNo)) {
      this.askBox = null;
      this.app.invalidate();
      return true;
    }
    return true;
  }

  if (inRect(x, y, L.back)) {
    this.app.back();
    return true;
  }

  if (inRect(x, y, L.level)) {
    const maxLv = this.engine && this.engine.maxLevel ? this.engine.maxLevel : 5;
    this.levelN = this.levelN % maxLv + 1;
    this.app.toast('难度：' + Rank.nameOf(this.levelN));
    /* 换档即重开：难度是整局属性，中途改档会让已走的棋与新档力不符 */
    this.engine.restart();
    this.saveNow();
    this.app.invalidate();
    return true;
  }

  /* 底部按钮：按布局里记下的 id 分派 */
  for (let i = 0; i < L.btns.length; i++) {
    if (inRect(x, y, L.btns[i])) {
      this.onBtn(L.btns[i].id);
      return true;
    }
  }

  /* 交给棋种处理棋盘内点击 */
  if (this.engine) {
    const r = this.engine.tap(x, y);
    if (r) this.dirty = true;
    return !!r;
  }
  return false;
};

/* 礼数 / 更多：棋种可自带菜单（围棋要放形势、路数、重开），否则用五棋通用的礼数三项 */
Play.prototype.openMore = function () {
  const e = this.engine;
  let menu;
  let title = '礼数';
  let msg = '棋未终局 · 先问一句';
  if (e && e.moreMenu) {
    menu = e.moreMenu();
    title = '更 多';
    msg = '形势 · 路数 · 重开 · 礼数';
  } else {
    const self = this;
    menu = [
      { text: '认输', fn: function () { self.doOffer('resign'); } },
      { text: '求和', fn: function () { self.doOffer('draw'); } },
      { text: '招降', fn: function () { self.doOffer('surrender'); } }
    ];
  }
  this.askBox = { title: title, msg: msg, menu: menu, cancelText: '回返' };
  this.app.invalidate();
};

/* 按钮分派：more 由壳处理，其余交给棋种的 act，或落到通用四个动作 */
Play.prototype.onBtn = function (id) {
  const e = this.engine;
  if (!e) return;
  if (id === 'more') { this.openMore(); return; }
  if (e.act) { e.act(id); return; }
  if (id === 'undo') { if (e.undo) e.undo(); return; }
  if (id === 'hint') { if (e.hint) e.hint(); return; }
  if (id === 'restart') {
    if (this.thinking) { this.app.toast('AI 正在思考'); return; }
    const self = this;
    this.ctx.confirm('另开新局', this.over ? '胜负已定枰已静 · 再开一局论高下' : '一局未终先敛子 · 此番重来可认真',
      '重开', function () {
        self.over = null;
        self.engine.restart();
        self.saveNow();
      }, '取消');
    this.app.invalidate();
  }
};

Play.prototype.doOffer = function (kind) {
  if (!this.engine || !this.engine.offer) return;
  const r = this.engine.offer(kind);
  if (r === 'rejected') {
    this.app.toast(kind === 'resign' ? '对手不受降' : (kind === 'draw' ? '对手不谈和' : '对手不降'));
  }
  this.saveNow();
  this.app.invalidate();
};

function inRect(x, y, r) {
  return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

module.exports = Play;
