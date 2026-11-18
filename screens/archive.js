/* 弈境 · 存档 › 棋局
   页头题名「存档」，下接大标题「棋 局」（京华老宋体）与副题，
   再下两枚选项「存档中 / 已终局」；页头、标题、选项固定，只换中间列表。

   存档中：自动（每棋种 × 执子一格，共十格，终局即消）/ 手动（最多百局，终局仍在）。
   已终局：最近（最新十局，满十自动淘汰）/ 存谱（最多百局）。两处独立 ——
   存谱后仍留在最近；存谱里删除只是取消存谱，最近里删除只移出最近。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const P = require('../core/page.js');
const Replay = require('../core/replay.js');
const Saves = require('../core/saves.js');
const MOD = require('../core/games.js');
const Rank = require('../engine/rank.js');
const Confirm = require('../core/confirm.js');
const Weave = require('../core/weave.js');

const PADX = 18;
const ROW_H = 60;
const ROW_GAP = 6;
const TAB_H = 34;
const PER_PAGE = 5;
const VERDICT = { win: '胜', draw: '和', lose: '负' };
const BAR = {
  auto: '#E8B54B',      /* 杏黄：待续 */
  manual: '#5FB79A',    /* 薄荷：亲手留存 */
  recent: '#E98F7A',    /* 珊瑚：刚落定 */
  pinned: '#6FA9D6'     /* 天蓝：已归档 */
};

function pad2(n) { return n < 10 ? '0' + n : String(n); }
function when(ts) {
  const d = new Date(ts || 0);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
    ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

/* 执子名（执黑 / 执白 / 执红）：手动存档不存 sideName，这里现查 */
function sideNameOf(item) {
  if (!item) return '';
  const sides = MOD.sides(item.game) || [];
  for (let i = 0; i < sides.length; i++) {
    if (sides[i].id === item.side) return sides[i].name;
  }
  return item.sideName || '';
}

function Archive(app, uid) {
  this.app = app;
  this.uid = uid;
  this.tab = 'saves';        /* saves | done */
  this.sub = 'auto';         /* saves: auto | manual；done: recent | pinned */
  this.page = 0;
  this.confirm = new Confirm();
  this.born = Date.now();
  this.hits = [];
  this.rebuild();
}

Archive.prototype.rebuild = function () {
  this.auto = Saves.listAuto(this.uid);
  this.manual = Saves.listManual(this.uid);
  this.recent = Replay.recent(this.uid).slice(0, 10);
  this.pinned = Replay.pinned(this.uid).slice(0, 100);
};

Archive.prototype.refresh = function () {
  this.rebuild();
  this.app.invalidate();
};

Archive.prototype.items = function () {
  if (this.tab === 'saves') return this.sub === 'manual' ? this.manual : this.auto;
  return this.sub === 'pinned' ? this.pinned : this.recent;
};

Archive.prototype.maxPage = function () {
  return Math.max(0, Math.ceil(this.items().length / PER_PAGE) - 1);
};

Archive.prototype.animating = function () {
  return UI.rising(this.born, Math.min(PER_PAGE, this.items().length));
};

Archive.prototype.layout = function (W, H, safeTop, safeBottom) {
  const top = safeTop || 0;
  const headBottom = P.headBottom(W, top);
  /* 与注册页同一锚点：页头下 24 起题 */
  const hy = headBottom + 24;
  const tabsY = hy + 84;
  const subY = tabsY + TAB_H + 18;
  const listTop = subY + 30;
  const foot = P.footPin(0, H, safeBottom, {});
  /* 页脚分页至少让开五条行卡：行卡底 + 27 才放得下 26 的圆钮 */
  const rowsEnd = listTop + PER_PAGE * (ROW_H + ROW_GAP) - ROW_GAP;
  const pagerY = Math.max(foot.lineTop - 42, rowsEnd + 27);
  const listBottom = pagerY - 14;
  return {
    W: W, H: H, headBottom: headBottom, hy: hy, tabsY: tabsY,
    tabH: TAB_H, subY: subY, listTop: listTop, listBottom: listBottom,
    pagerY: pagerY, foot: foot
  };
};

Archive.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
  const L = this.layout(W, H, safeTop || 0, safeBottom || 0);
  this.L = L;
  this.hits = [];
  if (this.page > this.maxPage()) this.page = this.maxPage();

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);
  Weave.draw(ctx, W, H, T.id);

  const hd = P.head(ctx, W, safeTop || 0, { title: '存 档', en: 'ARCHIVE' });
  this.hits.push({ type: 'back', x: hd.backRect.x, y: hd.backRect.y, w: hd.backRect.w, h: hd.backRect.h, pk: 'back' });

  /* 大标题与副题：与账户页同版式 */
  ctx.font = T.title(23, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '棋 局', W * 0.5, P.baseline(L.hy, 23), 7, 'center');
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '未 终 之 局 · 已 定 之 谱', W * 0.5,
    P.baseline(L.hy + 30 + 12, 12.5), 2.5, 'center');

  /* 两枚选项：选中赭金淡底，未选纸底 */
  const tw = (W - PADX * 2 - 8) * 0.5;
  const tabs = [{ key: 'saves', text: '存 档 中' }, { key: 'done', text: '已 终 局' }];
  for (let i = 0; i < 2; i++) {
    const x = PADX + i * (tw + 8);
    const on = this.tab === tabs[i].key;
    UI.fillRoundRect(ctx, x, L.tabsY, tw, TAB_H, TAB_H * 0.5, on ? T.goldTint : T.paper);
    UI.strokeRoundRect(ctx, x, L.tabsY, tw, TAB_H, TAB_H * 0.5, on ? T.goldLine : T.line, 1);
    ctx.font = T.serif(12.5, on ? 700 : 400);
    ctx.fillStyle = on ? T.gold : T.ink2;
    UI.drawSpacedText(ctx, tabs[i].text, x + tw * 0.5, L.tabsY + TAB_H * 0.5 + 4.5, 1.5, 'center');
    this.hits.push({ type: 'tab', key: tabs[i].key, x: x, y: L.tabsY, w: tw, h: TAB_H, pk: 'at:' + tabs[i].key });
  }

  /* 二级选项 */
  const subs = this.tab === 'saves'
    ? [{ k: 'auto', t: '自 动' }, { k: 'manual', t: '手 动' }]
    : [{ k: 'recent', t: '最 近' }, { k: 'pinned', t: '存 谱' }];
  let sx = PADX + 4;
  for (let i = 0; i < subs.length; i++) {
    const on = this.sub === subs[i].k;
    ctx.font = T.serif(12, on ? 700 : 400);
    ctx.fillStyle = on ? T.ink : T.ink2;
    UI.drawSpacedText(ctx, subs[i].t, sx, L.subY + 12, 2, 'left');
    if (on) {
      ctx.fillStyle = T.gold;
      ctx.fillRect(sx, L.subY + 18, 26, 2);
    }
    this.hits.push({ type: 'sub', key: subs[i].k, x: sx - 8, y: L.subY - 6, w: 52, h: 30, pk: 'as:' + subs[i].k });
    sx += 58;
  }

  /* 列表 */
  const items = this.items();
  const from = this.page * PER_PAGE;
  const rows = items.slice(from, from + PER_PAGE);
  const y0 = L.listTop;
  for (let i = 0; i < rows.length; i++) {
    const rise = UI.rise(this.born, i);
    ctx.save();
    ctx.globalAlpha *= rise.a;
    ctx.translate(0, rise.dy);
    this._row(ctx, W, rows[i], y0 + i * (ROW_H + ROW_GAP), i + from);
    ctx.restore();
  }
  if (!rows.length) this._empty(ctx, W, L);

  /* 页脚：居中对称；空页不挂分页器 */
  const pages = Math.max(1, Math.ceil(items.length / PER_PAGE));
  const cx = W * 0.5;
  if (items.length) {
    const pageTxt = '共 ' + items.length + ' 局 · 第 ' + (this.page + 1) + ' / ' + pages + ' 页';
    ctx.textAlign = 'center';
    ctx.font = T.serif(11, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, pageTxt, cx, L.pagerY + 4, 0.6, 'center');
    const prevOn = this.page > 0, nextOn = this.page < pages - 1;
    const txtW = UI.measureSpaced(ctx, pageTxt, 0.6);
    this._arrow(ctx, cx - txtW * 0.5 - 27, L.pagerY, -1, prevOn, 'ap:prev');
    this._arrow(ctx, cx + txtW * 0.5 + 27, L.pagerY, 1, nextOn, 'ap:next');
  }

  P.foot(ctx, W, L.foot.lineTop, {
    sealTop: L.foot.sealTop, verY: L.foot.verTop,
    poem: '续 弈 如 初 · 终 局 成 谱'
  });

  if (this.confirm.on()) this.confirm.draw(ctx, W, H);
};

Archive.prototype._emptyText = function () {
  if (this.tab === 'saves') return this.sub === 'manual' ? '尚无手动存档' : '尚无自动存档';
  return this.sub === 'pinned' ? '尚无存谱' : '尚无最近对局';
};

/* 空态：一枚素圈 + 一个「弈」字 + 一行说明，居中落在列表区 */
Archive.prototype._empty = function (ctx, W, L) {
  const cx = W * 0.5;
  const cy = (L.listTop + L.listBottom) * 0.5 - 22;
  ctx.save();
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, 27, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = T.goldLine;
  ctx.beginPath();
  ctx.arc(cx, cy, 21, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  ctx.font = T.kai(18, 400);
  ctx.fillStyle = T.gold;
  ctx.fillText('弈', cx, cy + 6.5);

  ctx.font = T.serif(12, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, this._emptyText(), cx, cy + 56, 2, 'center');
  ctx.textAlign = 'left';
  ctx.restore();
};

Archive.prototype._arrow = function (ctx, x, y, dir, on, pk) {
  ctx.save();
  if (!on) ctx.globalAlpha = 0.32;
  /* 同设计图：26 圆、纸底、细线、极浅投影 */
  ctx.shadowColor = 'rgba(70,58,35,.06)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  UI.fillRoundRect(ctx, x - 13, y - 13, 26, 26, 13, T.card);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  UI.strokeRoundRect(ctx, x - 13, y - 13, 26, 26, 13, T.line, 1);
  ctx.strokeStyle = T.gold;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  if (dir < 0) {
    ctx.moveTo(x + 2, y - 3.4);
    ctx.lineTo(x - 3, y);
    ctx.lineTo(x + 2, y + 3.4);
  } else {
    ctx.moveTo(x - 2, y - 3.4);
    ctx.lineTo(x + 3, y);
    ctx.lineTo(x - 2, y + 3.4);
  }
  ctx.stroke();
  ctx.restore();
  if (on) this.hits.push({ type: 'page', d: dir, x: x - 16, y: y - 16, w: 32, h: 32, pk: pk });
};

Archive.prototype._row = function (ctx, W, item, y, idx) {
  const x = PADX, w = W - PADX * 2;
  const isSave = this.tab === 'saves';
  const bar = this.tab === 'saves'
    ? (this.sub === 'manual' ? BAR.manual : BAR.auto)
    : (this.sub === 'pinned' || item.pinned ? BAR.pinned : BAR.recent);
  P.cardRow(ctx, x, y, w, ROW_H, { leftBar: bar });

  let acts;
  if (isSave) acts = ['继续', '删除'];
  else if (this.sub === 'pinned') acts = ['复盘', '删除'];
  else acts = item.pinned ? ['复盘', '删除'] : ['复盘', '存谱', '删除'];

  const totalW = acts.length * 40 + (acts.length - 1) * 6;
  const bx0 = x + w - 15 - totalW;
  /* 按钮与棋种名同一行（不再垂直居中），把整行宽度让给下面那行
     胜负 / 执子 / 手数 / 境界 / 时间，避免日期压到按钮上 */
  const py = y + 9;
  for (let i = 0; i < acts.length; i++) {
    const label = acts[i];
    const tone = label === '删除' ? 'danger' : (label === '存谱' || label === '继续' ? 'jade' : 'neutral');
    const bx = bx0 + i * 46;
    const pk = 'ar:' + this.tab + ':' + this.sub + ':' + idx + ':' + i;
    this._pill(ctx, bx, py, 40, 24, label, tone, pk);
    this.hits.push({
      type: 'act', act: label, item: item,
      x: bx, y: py, w: 40, h: 24, pk: pk
    });
  }

  const meta = MOD.meta(item.game) || { name: '对局' };
  ctx.font = T.kai(18, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, meta.name, x + 22, P.baseline(y + 12, 18), 2, 'left');

  let line;
  const sd = sideNameOf(item);
  if (isSave) {
    line = (sd ? sd + ' · ' : '') + (item.mv | 0) + ' 手 · ' + Rank.nameOf(item.lv) + '境 · ' + when(item.ts);
  } else {
    /* 存谱页显示存谱时刻，最近页显示终局时刻，两者分开；执子跟在胜负后面 */
    const at = this.sub === 'pinned' ? (item.pinTs || item.ts) : item.ts;
    line = (VERDICT[item.res] || '—') + (sd ? ' · ' + sd : '') + ' · ' + (item.n | 0) + ' 手 · ' +
      Rank.nameOf(item.lv) + '境 · ' + when(at);
  }
  /* 按钮已经上移，这一行可用整卡宽；极窄屏仍放不下时缩一档字号 */
  const lineX = x + 22;
  const lineMax = x + w - 22 - lineX;
  let fs = 10.5;
  ctx.font = T.sans(fs, 400);
  while (fs > 9 && UI.measureSpaced(ctx, line, 0.4) > lineMax) {
    fs -= 0.25;
    ctx.font = T.sans(fs, 400);
  }
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, line, lineX, P.baseline(y + 38, fs), 0.4, 'left');

  this.hits.push({ type: 'row', item: item, x: x, y: y, w: w, h: ROW_H });
};

Archive.prototype._pill = function (ctx, x, y, w, h, label, tone, pk) {
  const bg = tone === 'danger' ? T.accentSoft : (tone === 'jade' ? T.jadeSoft : T.paper);
  const ln = tone === 'danger' ? T.accentLine : (tone === 'jade' ? T.jadeLine : T.line);
  const fg = tone === 'danger' ? T.accent : (tone === 'jade' ? T.jade : T.ink2);
  UI.fillRoundRect(ctx, x, y, w, h, h * 0.5, bg);
  const a = UI.press.amt(pk);
  if (a > 0) UI.fillRoundRect(ctx, x, y, w, h, h * 0.5, 'rgba(0,0,0,' + (0.04 * a).toFixed(4) + ')');
  UI.strokeRoundRect(ctx, x, y, w, h, h * 0.5, ln, 1);
  ctx.font = T.serif(11.5, 400);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
};

/* ---------- 交互 ---------- */
Archive.prototype.pressAt = function (x, y) {
  if (this.confirm.on()) return null;
  return UI.press.pick(this.hits, x, y, 0);
};

Archive.prototype.onTap = function (x, y) {
  if (this.confirm.on()) {
    this.confirm.tap(x, y);
    this.app.invalidate();
    return;
  }
  for (let i = 0; i < this.hits.length; i++) {
    const h = this.hits[i];
    if (x < h.x || x > h.x + h.w || y < h.y || y > h.y + h.h) continue;
    if (h.type === 'back') { this.app.back(); return; }
    if (h.type === 'tab') { this._setTab(h.key); return; }
    if (h.type === 'sub') { this._setSub(h.key); return; }
    if (h.type === 'page') { this._turn(h.d); return; }
    if (h.type === 'act') { this._act(h); return; }
  }
};

Archive.prototype._setTab = function (key) {
  if (this.tab === key) return;
  this.tab = key;
  this.sub = key === 'saves' ? 'auto' : 'recent';
  this.page = 0;
  this.born = Date.now();
  this.app.invalidate();
};

Archive.prototype._setSub = function (key) {
  if (this.sub === key) return;
  this.sub = key;
  this.page = 0;
  this.born = Date.now();
  this.app.invalidate();
};

Archive.prototype._turn = function (d) {
  const n = Math.max(0, Math.min(this.maxPage(), this.page + d));
  if (n === this.page) return;
  this.page = n;
  this.app.invalidate();
};

Archive.prototype._act = function (h) {
  const it = h.item;
  if (h.act === '继续') {
    this.app.openPlay(it.game, it.lv, it.side, { resume: true, snap: it.snap });
    return;
  }
  if (h.act === '复盘') {
    this.app.openReplay(this.uid, it.id);
    return;
  }
  if (h.act === '存谱') {
    const r = Replay.pin(this.uid, it.id);
    if (!r.ok) { this.app.toast(r.msg || '存谱未成'); return; }
    this.app.toast('已存入存谱');
    this.refresh();
    return;
  }
  if (h.act === '删除') this._askDelete(it);
};

Archive.prototype._askDelete = function (it) {
  const self = this;
  const meta = MOD.meta(it.game) || { name: '对局' };
  const isSave = this.tab === 'saves';
  const inPinned = !isSave && this.sub === 'pinned';
  /* 另一处还留着，就是「移除」；两处都没了，才是真删 */
  const keepOther = inPinned ? !!it.inRecent : !!it.pinned;
  /* 括号里除时间外全带上：棋种 · 胜负 · 执子 · 手数 · 境界 */
  const sd = sideNameOf(it);
  const detail = (isSave
    ? [meta.name, sd, '第 ' + (it.mv | 0) + ' 手', Rank.nameOf(it.lv) + '境']
    : [meta.name, VERDICT[it.res] || '—', sd, (it.n | 0) + ' 手', Rank.nameOf(it.lv) + '境'])
    .filter(Boolean).join(' · ');
  const name = '「' + detail + '」';
  let msg;
  if (isSave) {
    msg = name + '的存档将删除，此局不可再续。';
  } else if (keepOther) {
    msg = name + (inPinned
      ? '将从存谱移除，最近对局中仍保留。'
      : '将从最近移除，存谱中仍保留。');
  } else {
    msg = name + '的' + (inPinned ? '存谱' : '棋谱') + '将删除，不可恢复。';
  }
  this.confirm.open({
    title: isSave
      ? '删 除 存 档'
      : (inPinned ? (keepOther ? '取 消 存 谱' : '删 除 存 谱') : (keepOther ? '移 出 最 近' : '删 除 棋 谱')),
    msg: msg,
    okText: isSave || !keepOther ? '删除' : '移除',
    cancelText: '取消',
    danger: isSave || !keepOther,
    onOk: function () {
      if (isSave) {
        if (self.sub === 'manual') Saves.removeManual(self.uid, it.id);
        else Saves.clearAuto(self.uid, it.game, it.side);
      } else if (inPinned) {
        Replay.unpin(self.uid, it.id);
      } else {
        Replay.removeRecent(self.uid, it.id);
      }
      self.refresh();
    }
  });
  this.app.invalidate();
};

/* 横向翻页；竖向不滚（一页五条本就一屏放得下） */
Archive.prototype.onDrag = function (dy, app, dx) {
  if (this.confirm.on()) return;
  this._gx = (this._gx || 0) + (dx || 0);
  this._gy = (this._gy || 0) + (dy || 0);
  if (Math.abs(this._gx) > 36 && Math.abs(this._gx) > Math.abs(this._gy) * 1.4) {
    this._turn(this._gx < 0 ? 1 : -1);
    this._gx = 0;
    this._gy = 0;
  }
};

module.exports = Archive;
