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

const PADX = 18;
const ROW_H = 89;
const ROW_GAP = 12;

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
  this.ovBorn = 0;           /* 浮层入场动效起点：遮罩淡入 + 卡片上浮 */
  this._kbBound = false;
}

/* 入场未结束时保持逐帧重绘（多算一行给「新增账号」） */
Users.prototype.animating = function () {
  if ((this.form || this.stats || this.confirm.on()) && Date.now() < this.ovBorn + 240) return true;
  return UI.rising(this.born, Store.list().length + 2);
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
  if (this.form || this.stats || this.confirm.on()) return null;
  return UI.press.pick(this.hits, x, y, this.scroll || 0);
};

Users.prototype.onTap = function (x, y) {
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
  if (this.form || this.stats || this.confirm.on()) return;
  this.scroll = UI.clamp(this.scroll - dy, 0, this.L ? this.L.maxScroll : 0);
  this.app.invalidate();
};

module.exports = Users;
