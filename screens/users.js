/* 弈境 · 用户页（小游戏 Canvas 屏）
   对自 App 版 shell.js renderUsers + index.html 的 .uhero / .usec / .lrow / .uadd / .ucur。
   账号上限 3 位、名字 7 字、访客不记账，规则全部沿用 core/store.js。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const P = require('../core/page.js');
const Store = require('../core/store.js');
const Sound = require('../core/sound.js');
const Persona = require('../engine/persona.js');
const Confirm = require('../core/confirm.js');
const Weave = require('../core/weave.js');
const Stats = require('../core/stats.js');
const Backup = require('../core/backup.js');

const PADX = 18;
const ROW_H = 89;
const ROW_GAP = 12;
const BK_H = 60;

function fmtSize(n) {
  n = n || 0;
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}

function bkDate(ts) {
  const d = new Date(ts || 0);
  const p = function (n) { return n < 10 ? '0' + n : String(n); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

const GAME_NAMES = {
  gomoku: { name: '五子棋', en: 'GOMOKU' },
  reversi: { name: '黑白棋', en: 'REVERSI' },
  go: { name: '围棋', en: 'GO' },
  xiangqi: { name: '中国象棋', en: 'XIANGQI' },
  chess: { name: '国际象棋', en: 'CHESS' }
};

function inRect(x, y, r) {
  return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function roundPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function Users(app, gameId) {
  this.app = app;
  this.gameId = gameId;
  this.managing = false;
  this.scroll = 0;
  this.born = Date.now();     /* 入场动效起点：行逐个错峰浮起 */
  this.hits = [];
  this.form = null;          /* { mode:'create'|'edit', uid, value, err } */
  this.kbH = 0;              /* 软键盘高度：起键盘时把浮层顶到键盘上方 */
  this.confirm = new Confirm();   /* 删除 / 改名的二次确认，与对局页同一形制 */
  this.stats = null;          /* 战绩统计弹窗：{ uid } */
  this._statsRects = null;    /* 战绩卡与「确定」的命中区 */
  this.backup = null;         /* 备份 / 恢复弹窗 */
  this._bkRects = null;
  this.ovBorn = 0;           /* 浮层入场动效起点：遮罩淡入 + 卡片上浮 */
  this._kbBound = false;
}

/* 入场未结束时保持逐帧重绘（多算一行给「新增账号」） */
Users.prototype.animating = function () {
  if ((this.form || this.stats || this.backup || this.confirm.on()) && Date.now() < this.ovBorn + 240) return true;
  return UI.rising(this.born, Store.list().length + 3);
};

Users.prototype._meta = function () {
  return GAME_NAMES[this.gameId] || { name: '对局', en: '' };
};

Users.prototype.layout = function (W, H, safeTop, safeBottom) {
  const head = { bottom: P.headBottom(W, safeTop || 0) };
  /* 与 App 版 .uhero 同构：上 24 + 题行 30 + 隔 12 + 副题行 16 + 下 26 = 108 */
  const heroH = 24 + 30 + 12 + 16 + 26;
  const top = head.bottom;

  const rows = [];
  /* 分节也进 rows：首个离副题 2px，之后每个离上卡 18px、离下卡 9px。
     App 版 .usec 的 margin 2px/9px 与 .usec.sec 的 margin-top 18px 不折叠
     （父级是 flex 列），所以卡片 12px 下距之上还要再叠 18px。 */
  rows.push({ kind: 'sec', text: '访 客', h: 25, top: 2 });
  rows.push({ kind: 'guest', h: ROW_H });

  const list = Store.list();
  if (list.length) rows.push({ kind: 'sec', text: '注 册', h: 41, top: 18, jade: true });
  for (let i = 0; i < list.length; i++) {
    rows.push({ kind: 'acct', h: ROW_H, user: list[i] });
  }
  if (list.length < Store.MAX) rows.push({ kind: 'add', h: ROW_H });
  rows.push({ kind: 'sec', text: '备 份', h: 41, top: 18 });
  rows.push({ kind: 'bk', h: BK_H });

  let cy = top + heroH;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    r.y = cy;
    if (r.kind === 'sec') {
      r.textTop = cy + r.top;    /* 分节文字顶，绘制时按它取基线 */
      cy += r.h;                 /* 25 / 41 已含自身上下边距 */
    } else {
      cy += r.h + ROW_GAP;
    }
  }

  /* 落款按 .home-foot 的 margin-top:auto 贴底：内容短于屏幕时钉在屏底 */
  const foot = P.footPin(cy, H, safeBottom, {});
  const contentH = foot.bottom;
  /* 滚到底时内容底 + 底部留白要落在安全区上沿，故把 safeBottom 也计进滚动量；
     foot.bottom 本身不含安全区，漏掉它落款会压进 Home Indicator 那一带。 */
  const maxScroll = Math.max(0, contentH + (safeBottom || 0) - H);
  return {
    W: W, H: H, head: head, heroTop: head.bottom, rows: rows,
    contentY: top + heroH, contentH: contentH, foot: foot,
    maxScroll: maxScroll
  };
};

Users.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
  const L = this.layout(W, H, safeTop || 0, safeBottom || 0);
  this.L = L;
  this.hits = [];

  if (this.scroll > L.maxScroll) this.scroll = L.maxScroll;
  if (this.scroll < 0) this.scroll = 0;

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);
  Weave.draw(ctx, W, H, T.id);

  /* 页头固定不随列表滚动 */
  const meta = this._meta();
  /* 右侧三键与 App 版 DOM 同序：真人化 → 音效 → 管理（最靠右） */
  const headBtns = [{ type: 'persona', on: Persona.isOn() }, { type: 'snd', off: Sound.isMuted() }];
  if (Store.list().length) headBtns.push({ type: 'manage', on: this.managing });
  const hd = P.head(ctx, W, safeTop || 0, { title: meta.name, en: meta.en, btns: headBtns });
  this.hits.push({ type: 'back', fixed: true, x: hd.backRect.x, y: hd.backRect.y, w: hd.backRect.w, h: hd.backRect.h, pk: 'back' });
  for (let i = 0; i < hd.btns.length; i++) {
    const b2 = hd.btns[i];
    this.hits.push({ type: b2.type, fixed: true, x: b2.x, y: b2.y, w: b2.w, h: b2.h, pk: b2.pk });
  }

  ctx.save();
  /* 滚动内容裁到页头以下：小屏滚到底时标题与副题不能压到固定页头 */
  ctx.beginPath();
  ctx.rect(0, L.head.bottom, W, H - L.head.bottom);
  ctx.clip();
  ctx.translate(0, -this.scroll);

  /* ---- 标题区 ---- */
  const hy = L.heroTop + 24;
  ctx.font = T.title(23, 400);
  ctx.fillStyle = T.ink;
  ctx.strokeStyle = T.ink;
  ctx.lineWidth = T.STAKE * 0.6;
  UI.drawSpacedText(ctx, '创 建 账 号', W * 0.5, P.baseline(hy, 23), 7, 'center');

  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '如 人 之 名 · 如 树 之 影', W * 0.5, P.baseline(hy + 30 + 12, 12.5), 2.5, 'center');

  /* ---- 行：逐个错峰 55ms 浮起（分节行不参与计数） ---- */
  let ri = 0;
  for (let i = 0; i < L.rows.length; i++) {
    const r = L.rows[i];
    if (r.kind === 'sec') {
      P.section(ctx, 22, r.textTop + 9, W - 44, r.text, !!r.jade);
      continue;
    }
    const rise = UI.rise(this.born, ri);
    ri++;
    /* 透明也照画：命中区先登记好，动效期间点下去也有反应 */
    ctx.save();
    ctx.globalAlpha *= rise.a;
    ctx.translate(0, rise.dy);
    this._row(ctx, W, r);
    ctx.restore();
  }

  /* ---- 页脚 ---- */
  P.foot(ctx, W, L.foot.lineTop, { sealTop: L.foot.sealTop, verY: L.foot.verTop });

  ctx.restore();

  if (this.stats) {
    if (!this.ovBorn) this.ovBorn = Date.now();
    const a = this._ovT();
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(0, (1 - a) * 10);
    this._drawStats(ctx, W, H);
    ctx.restore();
  } else if (this.form || this.confirm.on()) {
    if (!this.ovBorn) this.ovBorn = Date.now();   /* 浮层入场起点，收起即清零 */
    const a = this._ovT();
    if (this.form) {
      this._drawForm(ctx, W, H, a);
    } else {
      /* 改名 / 删除的二次确认压在最上层：同样跟着遮罩淡入、卡片上浮 10px */
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(0, (1 - a) * 10);
      this.confirm.draw(ctx, W, H);
      ctx.restore();
    }
  } else if (this.backup) {
    if (!this.ovBorn) this.ovBorn = Date.now();
    ctx.save();
    ctx.globalAlpha = this._ovT();
    ctx.translate(0, (1 - this._ovT()) * 10);
    this._drawBackup(ctx, W, H);
    ctx.restore();
  } else {
    this.ovBorn = 0;
  }
};

/* 浮层入场：遮罩 0.2s 淡入、卡片 0.22s 自下浮起（App 版 .2s / .22s ease） */
Users.prototype._ovT = function () {
  if (!this.ovBorn) return 1;
  const t = (Date.now() - this.ovBorn) / 220;
  if (t >= 1) return 1;
  if (t <= 0) return 0;
  return 1 - Math.pow(1 - t, 3);
};

Users.prototype._row = function (ctx, W, r) {
  const x = PADX, w = W - PADX * 2, y = r.y, h = r.h;

  if (r.kind === 'guest') {
    P.cardRow(ctx, x, y, w, h, { flat: true, flatBg: T.guestBg, leftBar: T.inkLine });
    ctx.font = T.kai(23, 400);   /* App 版 .lrow.uguest .ln 用 YJKai */
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, '无迹访客', x + 24, P.baseline(y + 19, 23), 2, 'left');
    ctx.font = T.sans(12, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, '不记战绩 · 每局全新 · 不留续弈', x + 24, P.baseline(y + 19 + 32.2 + 5, 12), 0.8, 'left');

    if (!this.managing) {
      /* 访客头字：无填充，只描边圆角方 */
      const bx = x + w - 20 - 36;
      UI.strokeRoundRect(ctx, bx, y + (h - 36) * 0.5, 36, 36, 12, T.inkLine, 1);
      ctx.font = T.kai(16, 700);   /* 首字块同 App 版 .uava span */
      ctx.fillStyle = T.ink2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('访', bx + 18, y + h * 0.5 + 0.5);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
    this.hits.push({ type: 'guest', x: x, y: y, w: w, h: h });
    return;
  }

  if (r.kind === 'acct') {
    const cur = Store.active() === r.user.id;
    P.cardRow(ctx, x, y, w, h, { leftBar: T.accent });

    /* 名字：App 版 .lrow.uacct .ln 用霞鹜文楷，此处走楷体子集；字号与字距照旧 */
    ctx.font = T.kai(23, 400);
    ctx.fillStyle = T.accent;
    const nm = Store.short(r.user.name);
    const nw = UI.drawSpacedText(ctx, nm, x + 24, P.baseline(y + 19, 23), 2, 'left');

    if (cur) {
      /* 「上次」徽标：paper 底 + line 边 + ink2 字 10.5 */
      ctx.font = T.sans(10.5, 400);
      const bw = UI.measureSpaced(ctx, '上次', 0.5) + 12;
      const bx = x + 24 + nw + 8;
      UI.fillRoundRect(ctx, bx, y + 19 + 6, bw, 16, 6, T.paper);
      UI.strokeRoundRect(ctx, bx, y + 19 + 6, bw, 16, 6, T.line, 1);
      ctx.fillStyle = T.ink2;
      UI.drawSpacedText(ctx, '上次', bx + 6, y + 19 + 17.5, 0.5, 'left');
    }

    const rec = Store.gameLabel(r.user.id, this.gameId) || '尚无战绩';
    ctx.font = T.sans(12, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, rec, x + 24, P.baseline(y + 19 + 32.2 + 5, 12), 0.8, 'left');

    if (this.managing) {
      const bw2 = 40, bh2 = 30;
      const dx = x + w - 20 - bw2, edx = dx - 9 - bw2;
      /* 改：竹青 */
      UI.fillRoundRect(ctx, edx, y + (h - bh2) * 0.5, bw2, bh2, 10, T.jadeSoft || T.accentSoft);
      UI.strokeRoundRect(ctx, edx, y + (h - bh2) * 0.5, bw2, bh2, 10, T.jadeLine, 1);
      ctx.font = T.serif(13, 400);
      ctx.fillStyle = T.jade;
      ctx.textAlign = 'center';
      ctx.fillText('改', edx + bw2 * 0.5, y + h * 0.5 + 4.5);
      /* 删：朱红 */
      UI.fillRoundRect(ctx, dx, y + (h - bh2) * 0.5, bw2, bh2, 10, T.accentSoft);
      UI.strokeRoundRect(ctx, dx, y + (h - bh2) * 0.5, bw2, bh2, 10, T.accentLine, 1);
      ctx.fillStyle = T.accent;
      ctx.fillText('删', dx + bw2 * 0.5, y + h * 0.5 + 4.5);
      ctx.textAlign = 'left';
      this.hits.push({ type: 'edit', x: edx, y: y, w: bw2, h: h, uid: r.user.id });
      this.hits.push({ type: 'del', x: dx, y: y, w: bw2, h: h, uid: r.user.id });
    } else {
      /* 存档：只在非管理态出现，小胶囊放在首字块左侧；点进去是棋局页 */
      const rw2 = 42, rh2 = 24;
      const rx = x + w - 20 - 36 - 10 - rw2;
      UI.fillRoundRect(ctx, rx, y + (h - rh2) * 0.5, rw2, rh2, rh2 * 0.5, T.paper);
      UI.strokeRoundRect(ctx, rx, y + (h - rh2) * 0.5, rw2, rh2, rh2 * 0.5, T.line, 1);
      ctx.font = T.serif(11.5, 400);
      ctx.fillStyle = T.ink2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('存档', rx + rw2 * 0.5, y + h * 0.5 + 0.5);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      this.hits.push({ type: 'archive', x: rx, y: y, w: rw2, h: h, uid: r.user.id, pk: 'ar' + r.user.id });

      /* 首字块：36×36，accent-soft 底 + accent-line 边 + 朱红首字；
         按下时先垫一圈柔光（同设计稿），热区另扩到 44×44 */
      const bx = x + w - 20 - 36;
      const ay = y + (h - 36) * 0.5;
      const pa = UI.press.amt('ava' + r.user.id);
      if (pa > 0) {
        ctx.save();
        ctx.globalAlpha *= pa * 0.6;
        UI.strokeRoundRect(ctx, bx - 1.5, ay - 1.5, 39, 39, 13.5, T.accentGlow, 3);
        ctx.restore();
      }
      UI.fillRoundRect(ctx, bx, ay, 36, 36, 12, T.accentSoft);
      UI.strokeRoundRect(ctx, bx, ay, 36, 36, 12, T.accentLine, 1);
      ctx.font = T.kai(16, 700);
      ctx.fillStyle = T.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((Array.from(r.user.name)[0] || '·'), bx + 18, y + h * 0.5 + 0.5);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      /* 战绩入口：先登记，抢在整行「acct」命中之前 */
      this.hits.push({
        type: 'stats', x: bx - 4, y: y + (h - 44) * 0.5, w: 44, h: 44,
        uid: r.user.id, pk: 'ava' + r.user.id
      });
    }

    this.hits.push({ type: 'acct', x: x, y: y, w: w, h: h, uid: r.user.id });
    return;
  }

  if (r.kind === 'bk') {
    P.cardRow(ctx, x, y, w, h, { leftBar: T.gold });
    ctx.font = T.serif(16, 400);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, '备 份 与 恢 复', x + 24, P.baseline(y + 11, 16), 1.5, 'left');
    ctx.font = T.sans(10.5, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, '删除小游戏会清空账户数据 · 删除、换机前请先备份',
      x + 24, P.baseline(y + 32, 10.5), 0.35, 'left');
    ctx.strokeStyle = T.ink2;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + w - 24, y + h * 0.5 - 4);
    ctx.lineTo(x + w - 20, y + h * 0.5);
    ctx.lineTo(x + w - 24, y + h * 0.5 + 4);
    ctx.stroke();
    this.hits.push({ type: 'backup', x: x, y: y, w: w, h: h, pk: 'backup' });
    return;
  }

  /* 新增账号 */
  P.cardRow(ctx, x, y, w, h, { flat: true, flatBg: T.guestBg });
  ctx.font = T.serif(21, 700);
  ctx.fillStyle = T.jade;
  UI.drawSpacedText(ctx, '＋ 新增账号', x + 24, P.baseline(y + 19, 21), 2.5, 'left');
  ctx.font = T.sans(12, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '本机存储 · 最多 ' + Store.MAX + ' 位', x + 24, P.baseline(y + 19 + 29.4 + 5, 12), 0.8, 'left');
  this.hits.push({ type: 'add', x: x, y: y, w: w, h: h });
};

/* ---------- 立名浮层 ---------- */
Users.prototype.openForm = function (mode, uid) {
  const u = uid ? Store.find(uid) : null;
  this.form = {
    mode: mode,
    uid: uid || '',
    value: u ? u.name : '',
    err: '',
    caret: 0
  };
  this._bindKeyboard();
  if (wx.showKeyboard) {
    try {
      wx.showKeyboard({
        /* 改名保留原名字，光标落在末尾，便于续改（与真机输入框一致） */
        defaultValue: this.form.value,
        maxLength: 10,
        multiple: false,
        confirmHold: false,
        confirmType: 'done'
      });
    } catch (e) {}
  }
  this.app.invalidate();
};

Users.prototype._bindKeyboard = function () {
  if (this._kbBound) return;
  this._kbBound = true;
  const self = this;
  if (wx.onKeyboardInput) {
    wx.onKeyboardInput(function (res) {
      if (!self.form) return;
      self.form.value = String(res.value || '');
      self.form.err = '';
      self.app.invalidate();
    });
  }
  if (wx.onKeyboardConfirm) {
    wx.onKeyboardConfirm(function (res) {
      if (!self.form) return;
      self.form.value = String(res.value || '');
      self.submitForm();
    });
  }
  if (wx.onKeyboardComplete) {
    wx.onKeyboardComplete(function () {});
  }
  /* 键盘高度变化：浮层随之上移 / 回落，避免输入框与按钮被键盘盖住 */
  if (wx.onKeyboardHeightChange) {
    wx.onKeyboardHeightChange(function (res) {
      self.kbH = Math.max(0, (res && res.height) | 0);
      self.app.invalidate();
    });
  }
};

Users.prototype.closeForm = function () {
  this.form = null;
  if (wx.hideKeyboard) { try { wx.hideKeyboard(); } catch (e) {} }
  this.app.invalidate();
};

Users.prototype.submitForm = function () {
  const f = this.form;
  if (!f) return;
  const name = f.value;
  let r;
  if (f.mode === 'create') {
    r = Store.add(name);
    if (r.ok) {
      Store.setActive(r.user.id);
      this.closeForm();
      this.app.toast('「' + r.user.name + '」已创建');   /* 同 App 版创建后的回执 */
      return;
    }
    f.err = r.msg || '名字不合规';
    this.app.invalidate();
    return;
  }

  /* 改名：先校验，确认后才落库 —— 免得点了取消名字已经变了（同 App 版） */
  const uid = f.uid;
  const oldName = Store.short(Store.find(uid) ? Store.find(uid).name : '');
  r = Store.validate(name, uid);
  if (!r.ok) {
    f.err = r.msg || '名字不合规';
    this.app.invalidate();
    return;
  }
  if (r.name === oldName) { this.closeForm(); return; }   /* 没改，不必多问 */
  const self = this;
  const newName = r.name;
  this.closeForm();
  this.confirm.open({
    title: '改 名',
    msg: '「' + oldName + '」将改作「' + newName + '」，战绩、存档与对局记录一并随行。',
    okText: '确认改名',
    cancelText: '取消',
    primary: true,
    onOk: function () {
      const rr = Store.rename(uid, newName);
      if (!rr.ok) { self.app.toast(rr.msg || '改名未成'); return; }
      self.app.toast('「' + oldName + '」已改作「' + newName + '」');
      self.app.invalidate();
    }
  });
  this.app.invalidate();
};

/* ---------- 战绩统计（甲案：形势卡同构） ---------- */
/* 卡片几何随行数收放：五行 460，少一行减 36；空态固定 301。
   数据只读 Hist 最近 100 条，见 core/stats.js。 */
Users.prototype._drawStats = function (ctx, W, H) {
  const uid = this.stats.uid;
  const u = Store.find(uid);
  const name = (u && u.name) || '棋手';
  const st = Stats.of(uid);
  const list = st.games.slice(0, 5);
  const empty = !st.n;

  const cw = Math.min(W - 44, 330);
  const inner = cw - 44;
  const pad = 22;

  /* 先算竖向游标，再定卡片高 */
  let y = 24;
  const titleTop = y; y += 24;
  const subTop = y + 8; y = subTop + 15;
  let ovTop = 0, barY = 0, gsecY = 0, rowsTop = 0, iconTop = 0;
  if (empty) {
    iconTop = y + 38;
    y = iconTop + 56 + 16 + 12 + 32;
  } else {
    ovTop = y + 22; y = ovTop + 64;
    barY = y + 12; y = barY + 8;
    gsecY = y + 12; y = gsecY + 13;
    rowsTop = y + 8; y = rowsTop + list.length * 36;
  }
  const okTop = y + 16;
  const ch = okTop + 42 + 18;
  const cx = (W - cw) * 0.5;
  const cy = Math.max(56, (H - ch) * 0.5);

  /* 遮罩 + 卡片 */
  ctx.fillStyle = 'rgba(43,41,36,.36)';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.24)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();

  /* 标题 / 副题 */
  ctx.textAlign = 'center';
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '战 绩 统 计', cx + cw * 0.5, cy + P.baseline(titleTop, 19), 5, 'center');
  ctx.font = T.sans(11.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, name + ' · 最近 100 局', cx + cw * 0.5, cy + P.baseline(subTop, 11.5), 1.5, 'center');

  if (empty) {
    /* 空态：素圈 + 弈（与存档页同款），下面只留一句 */
    const icx = cx + cw * 0.5;
    const icy = cy + iconTop + 28;
    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(icx, icy, 27, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = T.goldLine;
    ctx.beginPath();
    ctx.arc(icx, icy, 21, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.font = T.kai(18, 400);
    ctx.fillStyle = T.gold;
    ctx.fillText('弈', icx, icy + 6.5);
    ctx.font = T.serif(12, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, '尚无战绩', icx, cy + iconTop + 56 + 16 + 12, 2, 'center');
  } else {
    /* 总览：左大胜率，右胜/和/负 */
    ctx.textAlign = 'left';
    ctx.font = T.sans(10.5, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, '胜 率', cx + pad, cy + ovTop + 10, 3, 'left');

    const big = st.rate + '';
    ctx.font = T.serif(46, 700);
    const bw = UI.measureSpaced(ctx, big, 1);
    ctx.fillStyle = T.jade;
    UI.drawSpacedText(ctx, big, cx + pad, cy + ovTop + 58, 1, 'left');
    ctx.font = T.serif(15, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, '%', cx + pad + bw + 4, cy + ovTop + 58, 0, 'left');

    const cols = [
      { n: st.win, t: '胜', c: T.jade },
      { n: st.draw, t: '和', c: T.gold },
      { n: st.lose, t: '负', c: T.accent }
    ];
    const cw3 = 40, gap3 = 16;
    let tx = cx + cw - pad - (cw3 * 3 + gap3 * 2);
    for (let i = 0; i < cols.length; i++) {
      const cxm = tx + cw3 * 0.5;
      ctx.textAlign = 'center';
      ctx.font = T.serif(20, 600);
      ctx.fillStyle = cols[i].c;
      ctx.fillText(String(cols[i].n), cxm, cy + ovTop + 40);
      ctx.font = T.sans(10.5, 400);
      ctx.fillStyle = T.ink2;
      UI.drawSpacedText(ctx, cols[i].t, cxm, cy + ovTop + 58, 1, 'center');
      tx += cw3 + gap3;
    }

    /* 三段总条 */
    const bx = cx + pad;
    roundPath(ctx, bx, cy + barY, inner, 8, 4);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = T.paper;
    ctx.fillRect(bx, cy + barY, inner, 8);
    const w1 = inner * st.win / st.n;
    const w2 = inner * st.draw / st.n;
    ctx.fillStyle = T.jade;
    ctx.fillRect(bx, cy + barY, w1, 8);
    ctx.fillStyle = T.gold;
    ctx.fillRect(bx + w1, cy + barY, w2, 8);
    ctx.fillStyle = T.accent;
    ctx.fillRect(bx + w1 + w2, cy + barY, inner - w1 - w2, 8);
    ctx.restore();

    /* 分棋种小标 + 五行 */
    ctx.textAlign = 'center';
    ctx.font = T.serif(10.5, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, '各 棋 种 · 胜 率', cx + cw * 0.5, cy + gsecY + 10, 3, 'center');

    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      const ry = cy + rowsTop + i * 36;
      ctx.textAlign = 'left';
      ctx.font = T.kai(14, 400);
      ctx.fillStyle = T.ink;
      /* 棋种名相对右侧「文字 + 细条」整块垂直居中（块顶 5，块高 26） */
      UI.drawSpacedText(ctx, g.name, cx + pad, ry + 23, 1.2, 'left');

      ctx.font = T.sans(10, 400);
      ctx.fillStyle = T.ink2;
      ctx.fillText(g.n + ' 局 · ' + g.win + ' 胜 ' + g.draw + ' 和 ' + g.lose + ' 负',
        cx + pad + 84, ry + 19);

      ctx.textAlign = 'right';
      ctx.font = T.serif(12.5, 600);
      ctx.fillStyle = g.rate >= 50 ? T.jade : T.accent;
      ctx.fillText(g.rate + '%', cx + cw - pad, ry + 19);

      const tw = inner - 84 - 38;
      const tx0 = cx + pad + 84;
      UI.fillRoundRect(ctx, tx0, ry + 28, tw, 3, 1.5, T.paper);
      if (g.rate > 0) {
        UI.fillRoundRect(ctx, tx0, ry + 28, Math.max(3, tw * g.rate / 100), 3, 1.5,
          g.rate >= 50 ? T.jade : T.accent);
      }
    }
  }

  /* 确定 */
  const okx = cx + pad, oky = cy + okTop;
  UI.fillRoundRect(ctx, okx, oky, inner, 42, 13, T.paper);
  UI.strokeRoundRect(ctx, okx, oky, inner, 42, 13, T.line, 1);
  ctx.textAlign = 'center';
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '确 定', cx + cw * 0.5, oky + 26, 6, 'center');
  ctx.textAlign = 'left';

  this._statsRects = {
    card: { x: cx, y: cy, w: cw, h: ch },
    ok: { x: okx, y: oky, w: inner, h: 42 }
  };
};

/* ---------- 备份与恢复 ---------- */
Users.prototype.openBackup = function () {
  this.stats = null;
  this.form = null;
  this.backup = {
    view: 'panel',
    tier: 'standard',
    plan: Backup.plan('standard'),
    code: '',
    codeBytes: 0,
    copied: {},
    plans: null,
    pending: null,
    remote: null,
    local: null,
    result: null,
    msg: ''
  };
  this.ovBorn = Date.now();
  this.app.invalidate();
};

Users.prototype._bkTier = function (tier) {
  this.backup.tier = tier;
  this.backup.plan = Backup.plan(tier);
  this.app.invalidate();
};

Users.prototype._bkCopy = function (code, done) {
  const self = this;
  if (!wx.setClipboardData) {
    this.backup.view = 'fail';
    this.backup.msg = '当前环境不能写入剪贴板';
    this.app.invalidate();
    return;
  }
  wx.setClipboardData({
    data: code,
    success: function () {
      self.backup.code = code;
      self.backup.codeBytes = code.length;
      if (done) done();
      else self.backup.view = 'done';
      self.app.invalidate();
    },
    fail: function () {
      self.backup.view = 'fail';
      self.backup.msg = '复制失败，请稍后重试';
      self.app.invalidate();
    }
  });
};

Users.prototype._bkExport = function () {
  const b = this.backup;
  if (!Store.list().length) return;
  const plan = Backup.plan(b.tier);
  b.plan = plan;
  const code = Backup.pack(plan.payload);
  if (code.length > 4 * 1024 * 1024) {
    b.code = code;
    b.codeBytes = code.length;
    b.view = 'over';
    this.app.invalidate();
    return;
  }
  this._bkCopy(code);
};

Users.prototype._bkImport = function () {
  const self = this;
  if (!wx.getClipboardData) {
    this.backup.view = 'fail';
    this.backup.msg = '当前环境不能读取剪贴板';
    this.app.invalidate();
    return;
  }
  wx.getClipboardData({
    success: function (res) {
      const r = Backup.unpack(res && res.data);
      if (!r.ok) {
        self.backup.view = 'fail';
        self.backup.msg = r.msg || '备份码无效';
        self.app.invalidate();
        return;
      }
      self.backup.pending = r.payload;
      self.backup.remote = r.counts;
      self.backup.local = Backup.localCounts();
      self.backup.view = 'confirm';
      self.app.invalidate();
    },
    fail: function () {
      self.backup.view = 'fail';
      self.backup.msg = '读不到剪贴板，请先复制备份码';
      self.app.invalidate();
    }
  });
};

Users.prototype._bkRestore = function () {
  const b = this.backup;
  if (!b.pending) return;
  const r = Backup.apply(b.pending);
  this.stats = null;
  this.scroll = 0;
  b.result = r;
  b.view = 'restored';
  this.app.toast(r.ok ? '备份已恢复' : '部分数据未恢复');
  this.app.invalidate();
};

Users.prototype._bkCard = function (ctx, W, H, ch, cw) {
  const cx = (W - cw) * 0.5;
  const cy = Math.max(20, (H - ch) * 0.5);
  ctx.fillStyle = 'rgba(43,41,36,.36)';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.24)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();
  return { cx: cx, cy: cy, cw: cw, ch: ch };
};

Users.prototype._drawBackup = function (ctx, W, H) {
  const b = this.backup;
  if (!b) return;
  this._bkRects = { card: null };
  if (b.view === 'panel') return this._drawBkPanel(ctx, W, H);
  if (b.view === 'done') return this._drawBkDone(ctx, W, H);
  if (b.view === 'over') return this._drawBkOver(ctx, W, H);
  if (b.view === 'acc') return this._drawBkAcc(ctx, W, H);
  if (b.view === 'confirm') return this._drawBkConfirm(ctx, W, H);
  if (b.view === 'restored') return this._drawBkRestored(ctx, W, H);
  return this._drawBkFail(ctx, W, H);
};

Users.prototype._drawBkPanel = function (ctx, W, H) {
  const b = this.backup;
  const cw = Math.min(W - 44, 330);
  const pad = 22;
  const inner = cw - pad * 2;
  let y = 24;
  const titleTop = y; y += 24;
  const subTop = y + 8; y = subTop + 15;
  const tierTop = y + 16; y = tierTop + 32;
  const descTop = y + 10; y = descTop + 32;
  const scopeTop = y + 12; y = scopeTop + 96;
  const sizeTop = y + 14; y = sizeTop + 24;
  const b1 = y + 14; y = b1 + 42;
  const b2 = y + 10; y = b2 + 42;
  const noteTop = y + 12;
  const ch = noteTop + 34 + 18;
  const g = this._bkCard(ctx, W, H, ch, cw);
  const cx = g.cx, cy = g.cy;

  ctx.textAlign = 'center';
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '备 份 与 恢 复', cx + cw * 0.5, cy + P.baseline(titleTop, 19), 5, 'center');
  ctx.font = T.sans(11.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '把账号与本机数据带走 · 重装后粘回', cx + cw * 0.5, cy + P.baseline(subTop, 11.5), 1.2, 'center');

  /* 三档 */
  const tw = (inner - 16) / 3;
  const tiers = [];
  const names = { lite: '精 简', standard: '标 准', full: '完 整' };
  for (let i = 0; i < Backup.TIERS.length; i++) {
    const id = Backup.TIERS[i];
    const tx = cx + pad + i * (tw + 8);
    const r = { x: tx, y: cy + tierTop, w: tw, h: 32, tier: id };
    tiers.push(r);
    if (b.tier === id) {
      UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 16, T.jade);
    } else {
      UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 16, T.paper);
      UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 16, T.line, 1);
    }
    ctx.font = T.serif(12.5, 400);
    ctx.fillStyle = b.tier === id ? T.jadeInk : T.ink2;
    UI.drawSpacedText(ctx, names[id], r.x + r.w * 0.5, r.y + 21, 2, 'center');
  }

  const descs = {
    lite: ['账号 + 战绩 + 设置', '不含存档与棋谱'],
    standard: ['账号 + 战绩 + 四类各最近 10 局', '自动 10 · 手动 10 · 最近 10 · 存谱 10'],
    full: ['账号 + 战绩 + 全部存档与棋谱', '体积可能数 MB，走分账号复制']
  };
  const ds = descs[b.tier] || descs.standard;
  ctx.font = T.sans(10.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, ds[0], cx + cw * 0.5, cy + P.baseline(descTop, 10.5), 0.2, 'center');
  UI.drawSpacedText(ctx, ds[1], cx + cw * 0.5, cy + P.baseline(descTop + 16, 10.5), 0.2, 'center');

  /* 四格报数 */
  const c = b.plan.counts;
  const cells = [
    ['账 号', c.accounts + ' 位'],
    ['战 绩', c.games + ' 局'],
    ['存 档', (c.auto + c.manual) + ' 项'],
    ['棋 谱', (c.recent + c.pinned) + ' 局']
  ];
  const sw = (inner - 8) / 2;
  for (let i = 0; i < cells.length; i++) {
    const col = i % 2, row = (i / 2) | 0;
    const rx = cx + pad + col * (sw + 8);
    const ry = cy + scopeTop + row * 52;
    UI.fillRoundRect(ctx, rx, ry, sw, 44, 12, T.paper);
    UI.strokeRoundRect(ctx, rx, ry, sw, 44, 12, T.line, 1);
    ctx.textAlign = 'left';
    ctx.font = T.sans(11, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, cells[i][0], rx + 12, ry + 27, 1.2, 'left');
    ctx.textAlign = 'right';
    ctx.font = T.serif(13, 600);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, cells[i][1], rx + sw - 12, ry + 27, 0.5, 'right');
  }

  ctx.textAlign = 'left';
  ctx.font = T.sans(10.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '预计备份码', cx + pad + 2, cy + sizeTop + 8, 1.5, 'left');
  ctx.textAlign = 'right';
  ctx.font = T.serif(15, 600);
  ctx.fillStyle = T.gold;
  UI.drawSpacedText(ctx, '约 ' + fmtSize(b.plan.bytes * 1.34), cx + cw - pad - 2, cy + sizeTop + 8, 0.5, 'right');

  const ex = { x: cx + pad, y: cy + b1, w: inner, h: 42 };
  const noData = Store.list().length === 0;
  UI.fillRoundRect(ctx, ex.x, ex.y, ex.w, ex.h, 13, noData ? T.paper : T.jade);
  if (noData) UI.strokeRoundRect(ctx, ex.x, ex.y, ex.w, ex.h, 13, T.line, 1);
  ctx.textAlign = 'center';
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = noData ? T.ink2 : T.jadeInk;
  UI.drawSpacedText(ctx, noData ? '暂无可备份数据' : '导 出 备 份',
    ex.x + ex.w * 0.5, ex.y + 27, noData ? 2 : 5, 'center');

  const im = { x: cx + pad, y: cy + b2, w: inner, h: 42 };
  UI.fillRoundRect(ctx, im.x, im.y, im.w, im.h, 13, T.paper);
  UI.strokeRoundRect(ctx, im.x, im.y, im.w, im.h, 13, T.line, 1);
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '从 剪 贴 板 恢 复', im.x + im.w * 0.5, im.y + 27, 4, 'center');

  ctx.font = T.sans(10.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '备份码含账号名与对局记录，请勿转发他人。',
    cx + cw * 0.5, cy + P.baseline(noteTop, 10.5), 0.3, 'center');
  UI.drawSpacedText(ctx, '删除小游戏会清空本机数据，建议定期备份。',
    cx + cw * 0.5, cy + P.baseline(noteTop + 16, 10.5), 0.3, 'center');
  ctx.textAlign = 'left';

  this._bkRects = { card: { x: cx, y: cy, w: cw, h: ch }, tiers: tiers, export: ex, import: im };
};

Users.prototype._drawBkDone = function (ctx, W, H) {
  const b = this.backup;
  const cw = Math.min(W - 44, 330);
  const pad = 22;
  let y = 24;
  const titleTop = y; y += 24;
  const subTop = y + 8; y = subTop + 34;
  const bigTop = y + 12; y = bigTop + 54;
  const codeTop = y + 14; y = codeTop + 56;
  const stepTop = y + 16; y = stepTop + 62;
  const okTop = y + 16;
  const ch = okTop + 42 + 18;
  const g = this._bkCard(ctx, W, H, ch, cw);
  const cx = g.cx, cy = g.cy;
  const c = b.plan.counts;

  ctx.textAlign = 'center';
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '备 份 已 复 制', cx + cw * 0.5, cy + P.baseline(titleTop, 19), 5, 'center');
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, Backup.TIER_NAME[b.tier] + '备份 · ' + c.accounts + ' 个账号 · ' + c.games + ' 局战绩',
    cx + cw * 0.5, cy + P.baseline(subTop, 11), 0.6, 'center');
  UI.drawSpacedText(ctx, (c.auto + c.manual) + ' 项存档与棋谱（每类最近 10）',
    cx + cw * 0.5, cy + P.baseline(subTop + 17, 11), 0.6, 'center');

  ctx.font = T.serif(34, 700);
  ctx.fillStyle = T.jade;
  const sz = fmtSize(b.codeBytes);
  UI.drawSpacedText(ctx, sz, cx + cw * 0.5, cy + P.baseline(bigTop, 34), 0.5, 'center');
  ctx.font = T.sans(10, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '备份码已放入剪贴板', cx + cw * 0.5, cy + bigTop + 48, 1.5, 'center');

  UI.fillRoundRect(ctx, cx + pad, cy + codeTop, cw - pad * 2, 56, 10, T.paper);
  UI.strokeRoundRect(ctx, cx + pad, cy + codeTop, cw - pad * 2, 56, 10, T.line, 1);
  ctx.textAlign = 'left';
  ctx.font = '400 9.5px Consolas,monospace';
  ctx.fillStyle = T.ink2;
  const snip = String(b.code || '').slice(0, 90) + '…';
  ctx.fillText(snip.slice(0, 46), cx + pad + 10, cy + codeTop + 22);
  ctx.fillText(snip.slice(46, 92), cx + pad + 10, cy + codeTop + 40);

  const steps = ['打开微信「收藏」或「文件传输助手」', '粘贴并保存这条消息，别删', '重装后回本页，点「从剪贴板恢复」'];
  ctx.font = T.sans(11, 400);
  for (let i = 0; i < steps.length; i++) {
    const sy = cy + stepTop + i * 20;
    ctx.textAlign = 'left';
    ctx.fillStyle = T.jade;
    ctx.fillText(String(i + 1), cx + pad + 2, sy + 11);
    ctx.fillStyle = T.ink;
    ctx.fillText(steps[i], cx + pad + 20, sy + 11);
  }

  const ok = { x: cx + pad, y: cy + okTop, w: cw - pad * 2, h: 42 };
  UI.fillRoundRect(ctx, ok.x, ok.y, ok.w, ok.h, 13, T.paper);
  UI.strokeRoundRect(ctx, ok.x, ok.y, ok.w, ok.h, 13, T.line, 1);
  ctx.textAlign = 'center';
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '知 道 了', ok.x + ok.w * 0.5, ok.y + 27, 5, 'center');
  ctx.textAlign = 'left';

  this._bkRects = { card: { x: cx, y: cy, w: cw, h: ch }, ok: ok };
};

Users.prototype._drawBkOver = function (ctx, W, H) {
  const b = this.backup;
  const cw = Math.min(W - 44, 330);
  const pad = 22;
  const inner = cw - pad * 2;
  let y = 24;
  const titleTop = y; y += 24;
  const subTop = y + 8; y = subTop + 15;
  const listTop = y + 14; y = listTop + 3 * 66;
  const noteTop = y + 10; y = noteTop + 20;
  const cancelTop = y + 12;
  const ch = cancelTop + 42 + 18;
  const g = this._bkCard(ctx, W, H, ch, cw);
  const cx = g.cx, cy = g.cy;

  ctx.textAlign = 'center';
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '备 份 体 积 过 大', cx + cw * 0.5, cy + P.baseline(titleTop, 19), 5, 'center');
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, (b.tier === 'full' ? '完整' : Backup.TIER_NAME[b.tier]) + '数据约 ' + fmtSize(b.codeBytes || b.plan.bytes * 1.34) + '，剪贴板可能截断',
    cx + cw * 0.5, cy + P.baseline(subTop, 11), 0.8, 'center');

  const less = b.tier === 'full' ? 'standard' : 'lite';
  const opts = [
    {
      t: '改用' + Backup.TIER_NAME[less] + '备份',
      s: less === 'standard' ? '账号 + 战绩 + 四类各最近 10 局' : '账号 + 战绩 + 设置',
      tag: '切 换', act: 'less'
    },
    { t: '分账号完整备份', s: Store.list().length + ' 个码逐个复制 · 每个含该账号全部数据', tag: '去 选 择', act: 'acc' },
    { t: '仍复制完整备份', s: '可能被系统截断，恢复前需校验', tag: '仍 要 试', act: 'force' }
  ];
  const rows = [];
  for (let i = 0; i < opts.length; i++) {
    const ry = cy + listTop + i * 66;
    const r = { x: cx + pad, y: ry, w: inner, h: 56, act: opts[i].act };
    rows.push(r);
    UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.paper);
    UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.line, 1);
    ctx.textAlign = 'left';
    ctx.font = T.serif(13, 600);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, opts[i].t, r.x + 12, r.y + 24, 0.8, 'left');
    ctx.font = T.sans(10, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, opts[i].s, r.x + 12, r.y + 42, 0.2, 'left');
    const tgW = 58;
    UI.fillRoundRect(ctx, r.x + r.w - 12 - tgW, r.y + 16, tgW, 24, 12,
      i === 1 ? T.goldTint : T.jadeSoft);
    UI.strokeRoundRect(ctx, r.x + r.w - 12 - tgW, r.y + 16, tgW, 24, 12,
      i === 1 ? T.goldLine : T.jadeLine, 1);
    ctx.textAlign = 'center';
    ctx.font = T.serif(11, 400);
    ctx.fillStyle = i === 1 ? T.gold : T.jade;
    UI.drawSpacedText(ctx, opts[i].tag, r.x + r.w - 12 - tgW * 0.5, r.y + 32, 1, 'center');
  }

  ctx.textAlign = 'center';
  ctx.font = T.sans(10.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '建议先选「分账号完整备份」：数据全，单个码也更稳。',
    cx + cw * 0.5, cy + P.baseline(noteTop, 10.5), 0.2, 'center');

  const cancel = { x: cx + pad, y: cy + cancelTop, w: inner, h: 42 };
  UI.fillRoundRect(ctx, cancel.x, cancel.y, cancel.w, cancel.h, 13, T.paper);
  UI.strokeRoundRect(ctx, cancel.x, cancel.y, cancel.w, cancel.h, 13, T.line, 1);
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '取 消', cancel.x + cancel.w * 0.5, cancel.y + 27, 5, 'center');
  ctx.textAlign = 'left';

  this._bkRects = { card: { x: cx, y: cy, w: cw, h: ch }, opts: rows, cancel: cancel };
};

Users.prototype._drawBkAcc = function (ctx, W, H) {
  const b = this.backup;
  if (!b.plans) {
    b.plans = Store.list().map(function (u) {
      return { uid: u.id, name: u.name, plan: Backup.planAccount(u.id) };
    });
    b.copied = b.copied || {};
  }
  const cw = Math.min(W - 44, 330);
  const pad = 22;
  const inner = cw - pad * 2;
  const n = b.plans.length;
  let y = 24;
  const titleTop = y; y += 24;
  const subTop = y + 8; y = subTop + 15;
  const listTop = y + 14; y = listTop + n * 64;
  const noteTop = y + 10; y = noteTop + 20;
  const progTop = y + 8; y = progTop + 24;
  const okTop = y + 10;
  const ch = okTop + 42 + 18;
  const g = this._bkCard(ctx, W, H, ch, cw);
  const cx = g.cx, cy = g.cy;

  ctx.textAlign = 'center';
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '分 账 号 备 份', cx + cw * 0.5, cy + P.baseline(titleTop, 19), 5, 'center');
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '逐个复制 · 共 ' + n + ' 个账号', cx + cw * 0.5, cy + P.baseline(subTop, 11), 1, 'center');

  const rows = [];
  for (let i = 0; i < n; i++) {
    const it = b.plans[i];
    const c = it.plan.counts;
    const ry = cy + listTop + i * 64;
    const r = { x: cx + pad, y: ry, w: inner, h: 56, uid: it.uid };
    rows.push(r);
    UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.paper);
    UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.line, 1);
    ctx.textAlign = 'left';
    ctx.font = T.kai(15, 400);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, Store.short(it.name), r.x + 12, r.y + 24, 1.5, 'left');
    ctx.font = T.sans(9.5, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, (c.auto + c.manual) + ' 项存档 · ' + (c.recent + c.pinned) + ' 局棋谱 · 约 ' + fmtSize(it.plan.bytes * 1.34),
      r.x + 12, r.y + 42, 0.2, 'left');
    const done = !!b.copied[it.uid];
    const tw = 62;
    UI.fillRoundRect(ctx, r.x + r.w - 12 - tw, r.y + 16, tw, 26, 13,
      done ? 'rgba(0,0,0,0)' : T.jadeSoft);
    UI.strokeRoundRect(ctx, r.x + r.w - 12 - tw, r.y + 16, tw, 26, 13,
      done ? T.line : T.jadeLine, 1);
    ctx.textAlign = 'center';
    ctx.font = T.serif(11, 400);
    ctx.fillStyle = done ? T.ink2 : T.jade;
    UI.drawSpacedText(ctx, done ? '已复制' : '复 制', r.x + r.w - 12 - tw * 0.5, r.y + 33, 1, 'center');
  }

  ctx.textAlign = 'center';
  ctx.font = T.sans(10.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '每次复制会覆盖剪贴板：先粘到收藏，再回来复制下一位。',
    cx + cw * 0.5, cy + P.baseline(noteTop, 10.5), 0.2, 'center');

  let copied = 0;
  for (const k in b.copied) if (b.copied[k]) copied++;
  ctx.textAlign = 'left';
  ctx.font = T.sans(10.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '已复制', cx + pad + 2, cy + progTop + 16, 1.5, 'left');
  ctx.textAlign = 'right';
  ctx.font = T.serif(15, 600);
  ctx.fillStyle = T.gold;
  UI.drawSpacedText(ctx, copied + ' / ' + n, cx + cw - pad - 2, cy + progTop + 16, 0.5, 'right');

  const ok = { x: cx + pad, y: cy + okTop, w: inner, h: 42 };
  UI.fillRoundRect(ctx, ok.x, ok.y, ok.w, ok.h, 13, T.paper);
  UI.strokeRoundRect(ctx, ok.x, ok.y, ok.w, ok.h, 13, T.line, 1);
  ctx.textAlign = 'center';
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '完 成', ok.x + ok.w * 0.5, ok.y + 27, 5, 'center');
  ctx.textAlign = 'left';

  this._bkRects = { card: { x: cx, y: cy, w: cw, h: ch }, accs: rows, ok: ok };
};

Users.prototype._drawBkConfirm = function (ctx, W, H) {
  const b = this.backup;
  const cw = Math.min(W - 44, 330);
  const pad = 22;
  const inner = cw - pad * 2;
  const l = b.local || Backup.localCounts();
  const r = b.remote || { accounts: 0, games: 0, auto: 0, manual: 0, recent: 0, pinned: 0 };
  let y = 24;
  const titleTop = y; y += 24;
  const subTop = y + 8; y = subTop + 15;
  const kvTop = y + 12; y = kvTop + 4 * 34;
  const tipTop = y + 10; y = tipTop + 20;
  const warnTop = y + 12; y = warnTop + 44;
  const btnTop = y + 14;
  const ch = btnTop + 42 + 18;
  const g = this._bkCard(ctx, W, H, ch, cw);
  const cx = g.cx, cy = g.cy;

  ctx.textAlign = 'center';
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '确 认 恢 复', cx + cw * 0.5, cy + P.baseline(titleTop, 19), 5, 'center');
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '备份码有效 · 生成于 ' + bkDate(b.pending && b.pending.ts),
    cx + cw * 0.5, cy + P.baseline(subTop, 11), 0.8, 'center');

  const rows = [
    ['账 号', l.accounts + ' 位', r.accounts + ' 位'],
    ['战 绩', l.games + ' 局', r.games + ' 局'],
    ['存 档', (l.auto + l.manual) + ' 项', (r.auto + r.manual) + ' 项'],
    ['棋 谱', (l.recent + l.pinned) + ' 局', (r.recent + r.pinned) + ' 局']
  ];
  for (let i = 0; i < rows.length; i++) {
    const ry = cy + kvTop + i * 34;
    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + pad, ry);
    ctx.lineTo(cx + cw - pad, ry);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = T.sans(11.5, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, rows[i][0], cx + pad, ry + 23, 1, 'left');
    ctx.textAlign = 'right';
    ctx.font = T.sans(12, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, rows[i][1] + ' →', cx + pad + 176, ry + 23, 0.3, 'right');
    ctx.font = T.serif(12.5, 600);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, rows[i][2], cx + cw - pad, ry + 23, 0.3, 'right');
  }
  ctx.strokeStyle = T.line;
  ctx.beginPath();
  ctx.moveTo(cx + pad, cy + kvTop + 4 * 34);
  ctx.lineTo(cx + cw - pad, cy + kvTop + 4 * 34);
  ctx.stroke();

  const p = b.pending || {};
  let tip = '';
  if (p.scope === 'account') tip = '仅恢复该账号，其他账号与本机设置不动';
  else if (p.tier === 'standard') tip = '存档与棋谱各取最近 10 局 · 未包含的不会恢复';
  else if (p.tier === 'lite') tip = '精简备份不含存档与棋谱';
  if (tip) {
    ctx.textAlign = 'left';
    ctx.font = T.sans(10.5, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, tip, cx + pad, cy + P.baseline(tipTop, 10.5), 0.2, 'left');
  }

  UI.fillRoundRect(ctx, cx + pad, cy + warnTop, inner, 40, 10, T.accentSoft);
  UI.strokeRoundRect(ctx, cx + pad, cy + warnTop, inner, 40, 10, T.accentLine, 1);
  ctx.textAlign = 'left';
  ctx.font = T.sans(10.5, 400);
  ctx.fillStyle = '#8E352B';
  UI.drawSpacedText(ctx, '恢复会覆盖本机现有账号与数据；建议先导出当前数据。',
    cx + pad + 12, cy + warnTop + 24, 0.2, 'left');

  const bw = (inner - 10) * 0.5;
  const cancel = { x: cx + pad, y: cy + btnTop, w: bw, h: 42 };
  UI.fillRoundRect(ctx, cancel.x, cancel.y, cancel.w, cancel.h, 13, T.paper);
  UI.strokeRoundRect(ctx, cancel.x, cancel.y, cancel.w, cancel.h, 13, T.line, 1);
  ctx.textAlign = 'center';
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '取 消', cancel.x + cancel.w * 0.5, cancel.y + 27, 5, 'center');
  const ok = { x: cx + pad + bw + 10, y: cy + btnTop, w: bw, h: 42 };
  UI.fillRoundRect(ctx, ok.x, ok.y, ok.w, ok.h, 13, T.jade);
  ctx.fillStyle = T.jadeInk;
  UI.drawSpacedText(ctx, '恢 复', ok.x + ok.w * 0.5, ok.y + 27, 5, 'center');
  ctx.textAlign = 'left';

  this._bkRects = { card: { x: cx, y: cy, w: cw, h: ch }, cancel: cancel, ok: ok };
};

Users.prototype._drawBkRestored = function (ctx, W, H) {
  const b = this.backup;
  const r = (b.result && b.result.counts) || { accounts: 0, games: 0, auto: 0, manual: 0, recent: 0, pinned: 0 };
  const cw = Math.min(W - 44, 330);
  const pad = 22;
  let y = 24;
  const titleTop = y; y += 24;
  const subTop = y + 8; y = subTop + 54;
  const okTop = y + 20;
  const ch = okTop + 42 + 18;
  const g = this._bkCard(ctx, W, H, ch, cw);
  const cx = g.cx, cy = g.cy;

  ctx.textAlign = 'center';
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '恢 复 完 成', cx + cw * 0.5, cy + P.baseline(titleTop, 19), 5, 'center');
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, r.accounts + ' 个账号 · ' + r.games + ' 局战绩',
    cx + cw * 0.5, cy + P.baseline(subTop, 11), 0.8, 'center');
  UI.drawSpacedText(ctx, (r.auto + r.manual) + ' 项存档 · ' + (r.recent + r.pinned) + ' 局棋谱',
    cx + cw * 0.5, cy + P.baseline(subTop + 17, 11), 0.8, 'center');
  if (b.result && b.result.failed && b.result.failed.length) {
    ctx.font = T.sans(10.5, 400);
    ctx.fillStyle = T.accent;
    UI.drawSpacedText(ctx, '有 ' + b.result.failed.length + ' 项未写入（空间不足），请清理后重试',
      cx + cw * 0.5, cy + P.baseline(subTop + 40, 10.5), 0.2, 'center');
  }

  const ok = { x: cx + pad, y: cy + okTop, w: cw - pad * 2, h: 42 };
  UI.fillRoundRect(ctx, ok.x, ok.y, ok.w, ok.h, 13, T.paper);
  UI.strokeRoundRect(ctx, ok.x, ok.y, ok.w, ok.h, 13, T.line, 1);
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '知 道 了', ok.x + ok.w * 0.5, ok.y + 27, 5, 'center');
  ctx.textAlign = 'left';

  this._bkRects = { card: { x: cx, y: cy, w: cw, h: ch }, ok: ok };
};

Users.prototype._drawBkFail = function (ctx, W, H) {
  const b = this.backup;
  const cw = Math.min(W - 44, 330);
  const pad = 22;
  let y = 24;
  const titleTop = y; y += 24;
  const iconTop = y + 22; y = iconTop + 56;
  const msgTop = y + 14; y = msgTop + 20;
  const tipTop = y + 14; y = tipTop + 3 * 19;
  const okTop = y + 16;
  const ch = okTop + 42 + 18;
  const g = this._bkCard(ctx, W, H, ch, cw);
  const cx = g.cx, cy = g.cy;

  ctx.textAlign = 'center';
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '无 法 恢 复', cx + cw * 0.5, cy + P.baseline(titleTop, 19), 5, 'center');

  const icx = cx + cw * 0.5, icy = cy + iconTop + 28;
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(icx, icy, 27, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = T.serif(24, 600);
  ctx.fillStyle = T.gold;
  ctx.fillText('!', icx, icy + 9);

  ctx.font = T.sans(12, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, b.msg || '备份码无效或复制不完整',
    cx + cw * 0.5, cy + P.baseline(msgTop, 12), 0.5, 'center');

  const tips = [
    '回到保存处，重新复制完整一条再试',
    '确认备份码以 YJB1. 开头',
    '若提示空间不足，先清掉不需要的存档再恢复'
  ];
  ctx.textAlign = 'left';
  ctx.font = T.sans(10.5, 400);
  ctx.fillStyle = T.ink2;
  for (let i = 0; i < tips.length; i++) {
    const ty = cy + tipTop + i * 19;
    ctx.fillStyle = T.gold;
    ctx.beginPath();
    ctx.arc(cx + pad + 4, ty + 7, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = T.ink2;
    ctx.fillText(tips[i], cx + pad + 14, ty + 11);
  }

  const ok = { x: cx + pad, y: cy + okTop, w: cw - pad * 2, h: 42 };
  UI.fillRoundRect(ctx, ok.x, ok.y, ok.w, ok.h, 13, T.paper);
  UI.strokeRoundRect(ctx, ok.x, ok.y, ok.w, ok.h, 13, T.line, 1);
  ctx.textAlign = 'center';
  ctx.font = T.serif(14, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '知 道 了', ok.x + ok.w * 0.5, ok.y + 27, 5, 'center');
  ctx.textAlign = 'left';

  this._bkRects = { card: { x: cx, y: cy, w: cw, h: ch }, ok: ok };
};

Users.prototype._bkTap = function (x, y) {
  const b = this.backup;
  const R = this._bkRects || {};
  const inCard = inRect(x, y, R.card);
  if (b.view === 'panel') {
    for (let i = 0; i < (R.tiers || []).length; i++) {
      if (inRect(x, y, R.tiers[i])) { this._bkTier(R.tiers[i].tier); return; }
    }
    if (inRect(x, y, R.export)) { this._bkExport(); return; }
    if (inRect(x, y, R.import)) { this._bkImport(); return; }
    if (!inCard) { this.backup = null; this.ovBorn = 0; this.app.invalidate(); }
    return;
  }
  if (b.view === 'done' || b.view === 'restored' || b.view === 'fail') {
    if (inRect(x, y, R.ok) || !inCard) { this.backup = null; this.ovBorn = 0; this.app.invalidate(); }
    return;
  }
  if (b.view === 'over') {
    for (let i = 0; i < (R.opts || []).length; i++) {
      if (!inRect(x, y, R.opts[i])) continue;
      const act = R.opts[i].act;
      if (act === 'less') {
        this._bkTier(b.tier === 'full' ? 'standard' : 'lite');
        this.backup.view = 'panel';
        this.app.invalidate();
      } else if (act === 'acc') {
        this.backup.plans = null;
        this.backup.view = 'acc';
        this.app.invalidate();
      } else {
        this._bkCopy(this.backup.code);
      }
      return;
    }
    if (inRect(x, y, R.cancel) || !inCard) {
      this.backup.view = 'panel';
      this.app.invalidate();
    }
    return;
  }
  if (b.view === 'acc') {
    for (let i = 0; i < (R.accs || []).length; i++) {
      if (!inRect(x, y, R.accs[i])) continue;
      const uid = R.accs[i].uid;
      const item = (b.plans || []).filter(function (p) { return p.uid === uid; })[0];
      if (!item) return;
      const code = Backup.pack(item.plan.payload);
      const self = this;
      this._bkCopy(code, function () {
        self.backup.copied[uid] = 1;
      });
      return;
    }
    if (inRect(x, y, R.ok) || !inCard) {
      this.backup.view = 'panel';
      this.app.invalidate();
    }
    return;
  }
  if (b.view === 'confirm') {
    if (inRect(x, y, R.ok)) { this._bkRestore(); return; }
    if (inRect(x, y, R.cancel) || !inCard) {
      this.backup.view = 'panel';
      this.app.invalidate();
    }
    return;
  }
};

Users.prototype._drawForm = function (ctx, W, H, a) {
  const f = this.form;
  const k = (a == null) ? 1 : a;
  ctx.save();
  ctx.globalAlpha = k;
  ctx.fillStyle = T.overlay;
  ctx.fillRect(0, 0, W, H);
  /* 遮罩铺满后再位移：卡片随入场自下浮起 8px（App 版 .ucard translateY(8px)） */
  ctx.translate(0, (1 - k) * 8);

  const cw = Math.min(W * 0.8, 330);
  /* 严格按 App 版 .ucard 盒模型：padding 26/24/20、标题行 24 + 9 + 副题行 17
     + 16 + 输入 44 + 7 + 错误 16 + 6 + 按钮 41 ≈ 226 */
  const ch = 226;
  const cx = (W - cw) * 0.5;
  /* 键盘弹起：可视高度按「屏高 − 键盘高」重算，整卡在剩余空间里重新居中，
     与 App 版 WebView 视口被键盘压缩后的表现为一致（不是只挤开几像素） */
  const viewH = this.kbH > 0 ? Math.max(ch + 16, H - this.kbH) : H;
  let cy = (viewH - ch) * 0.5;
  if (cy < 8) cy = 8;
  this._formBox = { x: cx, y: cy, w: cw, h: ch };

  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.22)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 20, T.card);
  ctx.restore();

  /* 标题：.ut 20px/700、字距 5；副题：.us 12px/400、字距 1 */
  ctx.font = T.serif(20, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, f.mode === 'create' ? '新 增 账 号' : '改 名', cx + cw * 0.5, cy + 45, 5, 'center');

  ctx.font = T.sans(12, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, f.mode === 'create' ? '本机数据储存 · 名字最长 7 字' : '战绩与存档随账号保留 · 名字最长 7 字', cx + cw * 0.5, cy + 72, 1, 'center');

  /* 输入框：.uinput margin-top 16 → 盒顶 cy+92，高 44、圆角 12、内边距 12/14 */
  const ix = cx + 24, iw = cw - 48, iy = cy + 92, ih = 44;
  UI.fillRoundRect(ctx, ix, iy, iw, ih, 12, T.paper);
  UI.strokeRoundRect(ctx, ix, iy, iw, ih, 12, f.err ? T.accentLine : T.line, 1);
  ctx.font = T.serif(17, 400);
  ctx.fillStyle = f.value ? T.ink : T.ink2;
  const shown = f.value || '请输入名字';
  UI.drawSpacedText(ctx, shown, ix + iw * 0.5, iy + ih * 0.5 + 6, 2, 'center');

  if (f.err) {
    /* .uerr：margin-top 7、min-height 16、12px 字距 0.5 */
    ctx.font = T.sans(12, 400);
    ctx.fillStyle = T.accent;
    UI.drawSpacedText(ctx, f.err, cx + cw * 0.5, iy + ih + 18, 0.5, 'center');
  }

  /* 两键：.cbtn2 14px/400、字距 2、内边距 12、圆角 13；
     取消 ghost 透明底灰字，确定 jade 实心 */
  const bw = (cw - 48 - 10) * 0.5, bh = 41;
  const by = cy + ch - 20 - bh;
  UI.strokeRoundRect(ctx, ix, by, bw, bh, 13, T.line, 1);
  ctx.font = T.sans(14, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '取 消', ix + bw * 0.5, by + 25, 2, 'center');

  UI.fillRoundRect(ctx, ix + bw + 10, by, bw, bh, 13, T.jade);
  ctx.fillStyle = T.jadeInk;
  ctx.font = T.sans(14, 400);
  UI.drawSpacedText(ctx, '确 定', ix + bw + 10 + bw * 0.5, by + 25, 2, 'center');

  this._formRects = {
    cancel: { x: ix, y: by, w: bw, h: bh },
    ok: { x: ix + bw + 10, y: by, w: bw, h: bh },
    input: { x: ix, y: iy, w: iw, h: ih }
  };
  ctx.restore();
};

/* ---------- 交互 ---------- */
/* 按下命中：浮层（立名 / 二次确认 / 战绩统计）打开时底层不响应，与 onTap 同序 */
Users.prototype.pressAt = function (x, y) {
  if (this.form || this.stats || this.backup || this.confirm.on()) return null;
  return UI.press.pick(this.hits, x, y, this.scroll || 0);
};

Users.prototype.onTap = function (x, y) {
  /* 备份 / 恢复：整层模态，先吃掉点击 */
  if (this.backup) { this._bkTap(x, y); return; }

  /* 战绩统计：点「确定」或卡外收起 */
  if (this.stats) {
    const R = this._statsRects;
    if (!R || inRect(x, y, R.ok) || !inRect(x, y, R.card)) {
      this.stats = null;
      this.ovBorn = 0;
    }
    this.app.invalidate();
    return;
  }

  /* 二次确认压在最上层，先吃掉点击 */
  if (this.confirm.on()) {
    this.confirm.tap(x, y);
    this.app.invalidate();
    return;
  }

  if (this.form) {
    const r = this._formRects;
    if (!r) return;
    /* 点卡外空白：与 App 版一样直接收起浮层（顺带收键盘） */
    const box = this._formBox;
    if (box && (x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h)) {
      this.closeForm();
      return;
    }
    if (x >= r.cancel.x && x <= r.cancel.x + r.cancel.w && y >= r.cancel.y && y <= r.cancel.y + r.cancel.h) {
      this.closeForm();
      return;
    }
    if (x >= r.ok.x && x <= r.ok.x + r.ok.w && y >= r.ok.y && y <= r.ok.y + r.ok.h) {
      this.submitForm();
      return;
    }
    if (x >= r.input.x && x <= r.input.x + r.input.w && y >= r.input.y && y <= r.input.y + r.input.h) {
      if (wx.showKeyboard) {
        try {
          wx.showKeyboard({ defaultValue: this.form.value, maxLength: 10, confirmType: 'done' });
        } catch (e) {}
      }
    }
    return;
  }

  const sy = y + this.scroll;
  for (let i = 0; i < this.hits.length; i++) {
    const h = this.hits[i];
    const py = h.fixed ? y : sy;      /* 页头不随列表滚动，用屏幕坐标判定 */
    if (x < h.x || x > h.x + h.w || py < h.y || py > h.y + h.h) continue;

    if (h.type === 'back') { this.app.back(); return; }
    if (h.type === 'manage') { this.managing = !this.managing; this.app.invalidate(); return; }
    if (h.type === 'snd') { Sound.toggleWith(this.app); this.app.invalidate(); return; }
    if (h.type === 'persona') { P.togglePersona(this.app); return; }
    if (h.type === 'edit') { this.openForm('edit', h.uid); return; }
    if (h.type === 'del') { this._confirmDelete(h.uid); return; }
    if (h.type === 'add') { this.openForm('create', ''); return; }
    if (h.type === 'backup') { this.openBackup(); return; }
    if (h.type === 'archive') { this.app.openArchive(h.uid); return; }
    if (h.type === 'guest') {
      if (this.managing) return;
      Store.setActive('');
      this.app.openLevels(this.gameId);
      return;
    }
    if (h.type === 'stats') {
      if (this.managing) return;
      this.stats = { uid: h.uid };
      this.ovBorn = Date.now();
      this.app.invalidate();
      return;
    }
    if (h.type === 'acct') {
      if (this.managing) return;
      Store.setActive(h.uid);
      this.app.openLevels(this.gameId);
      return;
    }
  }
};

Users.prototype._confirmDelete = function (uid) {
  const u = Store.find(uid);
  if (!u) return;
  const self = this;
  this.confirm.open({
    title: '删 除 账 户',
    msg: '「' + Store.short(u.name) + '」的战绩、存档与对局记录将一并清除，不可恢复。',
    highlight: '「' + Store.short(u.name) + '」',
    okText: '删除',
    cancelText: '取消',
    danger: true,
    onOk: function () {
      Store.remove(uid);
      self.app.invalidate();
    }
  });
  this.app.invalidate();
};

Users.prototype.onDrag = function (dy) {
  if (this.form || this.stats || this.backup || this.confirm.on()) return;
  this.scroll = UI.clamp(this.scroll - dy, 0, this.L ? this.L.maxScroll : 0);
  this.app.invalidate();
};

module.exports = Users;
