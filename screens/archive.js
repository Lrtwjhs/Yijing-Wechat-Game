/* 弈境 · 存档 › 棋局
   入口在用户页账号行的「存档」小钮。页头题名「存档」，下面与账户页同构：
   大标题「棋 局」（京华老宋体）+ 副题，再下面两枚选项「存档中 / 已终局」。
   页头、标题、副题与选项都固定不动，只换中间列表 —— 切页签时视线不跳。

   存档中：该账号未终了的对局，可继续 / 删除。
   已终局：分两段——
     · 最近：未收藏的棋谱，最新 10 局；
     · 存谱：用户存过的，最多 100 局，一页 10 条，左右滑动或点箭头翻页。
   同一局只有一条记录，「存谱」是就地置 pinned，从最近移入存谱，不复制。

   存档中不靠 wx.getStorageInfoSync 枚举，而是按「棋种 × 五档 × 双方的
   五十个存档键」直接读：键名口径与 screens/play.js 的 saveKey 同源。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const P = require('../core/page.js');
const Replay = require('../core/replay.js');
const MOD = require('../core/games.js');
const Rank = require('../engine/rank.js');
const Confirm = require('../core/confirm.js');
const Weave = require('../core/weave.js');

const SAVE_PREFIX = 'yj_save_v1_';
const PADX = 18;
const ROW_H = 74;
const ROW_GAP = 10;
const SEC_H = 32;
const TAB_H = 34;
const PIN_PAGE = 10;          /* 存谱一页十条 */
const VERDICT = { win: '胜', draw: '和', lose: '负' };

function pad2(n) { return n < 10 ? '0' + n : String(n); }

function stamp(ts) {
  const d = new Date(ts || 0);
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

/* 存档中：按五十个存档键逐个读，只认「带引擎快照且已落过手」的 */
function listSaves(uid) {
  const out = [];
  if (!uid) return out;
  for (let i = 0; i < MOD.META.length; i++) {
    const gid = MOD.META[i].id;
    const sides = MOD.sides(gid);
    for (let lv = 1; lv <= 5; lv++) {
      for (let s = 0; s < sides.length; s++) {
        const key = SAVE_PREFIX + uid + '|' + gid + '|' + lv + '|' + sides[s].id;
        let st = null;
        try { st = wx.getStorageSync(key); } catch (e) { st = null; }
        if (!st || !st.e || !(st.mv | 0)) continue;
        out.push({
          key: key, game: gid, lv: lv, side: sides[s].id, sideName: sides[s].name,
          mv: st.mv | 0, ts: st.ts || st.t || 0
        });
      }
    }
  }
  out.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  return out;
}

function Archive(app, uid) {
  this.app = app;
  this.uid = uid;
  this.tab = 'saves';          /* saves | done */
  this.page = 0;
  this.confirm = new Confirm();
  this.scroll = 0;
  this.born = Date.now();
  this.hits = [];
  this.rebuild();
}

Archive.prototype.rebuild = function () {
  this.saves = listSaves(this.uid);
  this.recent = Replay.recent(this.uid);
  this.manual = Replay.pinned(this.uid);
};

/* 从对局页返回时重算：终局会清掉存档、删谱会改条数 */
Archive.prototype.refresh = function () {
  this.rebuild();
  this.app.invalidate();
};

Archive.prototype.animating = function () {
  if (this.confirm.on() && Date.now() < this.ovBorn + 240) return true;
  return UI.rising(this.born, (this.L && this.L.itemCount) || 0);
};

Archive.prototype.maxPage = function () {
  return Math.max(0, Math.ceil(this.manual.length / PIN_PAGE) - 1);
};

Archive.prototype.layout = function (W, H, safeTop, safeBottom) {
  const top = safeTop || 0;
  const headBottom = P.headBottom(W, top);
  const hy = headBottom + 22;                 /* 大标题字顶 */
  const heroBottom = hy + 30 + 12 + 16;       /* 题 / 隔 12 / 副题 / 下 16 */
  const tabsY = heroBottom + 8;
  const listTop = tabsY + TAB_H + 12;
  /* 落款贴底且固定：列表在它上方滚动 */
  const foot = P.footPin(0, H, safeBottom, {});
  const listBottom = foot.lineTop - 10;

  const items = [];
  let cy = 0;
  let n = 0;
  if (this.tab === 'saves') {
    for (let i = 0; i < this.saves.length; i++) {
      items.push({ kind: 'row', group: 'saves', item: this.saves[i], i: i, y: cy, h: ROW_H, rise: n++ });
      cy += ROW_H + ROW_GAP;
    }
    if (!this.saves.length) { items.push({ kind: 'empty', text: '尚无存档中的对局', y: 0, h: 34 }); cy = 34; }
  } else {
    items.push({ kind: 'sec', text: '最 近 · ' + this.recent.length, y: cy, h: SEC_H, jade: false });
    cy += SEC_H;
    if (!this.recent.length) { items.push({ kind: 'empty', text: '尚无最近对局', y: cy, h: 30 }); cy += 30; }
    for (let i = 0; i < this.recent.length; i++) {
      items.push({ kind: 'row', group: 'recent', item: this.recent[i], i: i, y: cy, h: ROW_H, rise: n++ });
      cy += ROW_H + ROW_GAP;
    }
    items.push({ kind: 'sec', text: '存 谱 · ' + this.manual.length, y: cy + 6, h: SEC_H, jade: true });
    cy += 6 + SEC_H;
    if (!this.manual.length) { items.push({ kind: 'empty', text: '尚无存谱', y: cy, h: 30 }); cy += 30; }
    const from = this.page * PIN_PAGE;
    const pageRows = this.manual.slice(from, from + PIN_PAGE);
    for (let i = 0; i < pageRows.length; i++) {
      items.push({ kind: 'row', group: 'manual', item: pageRows[i], i: from + i, y: cy, h: ROW_H, rise: n++ });
      cy += ROW_H + ROW_GAP;
    }
    if (this.manual.length > PIN_PAGE) {
      items.push({ kind: 'pager', y: cy - 2, h: 34, pages: this.maxPage() + 1 });
      cy += 34;
    }
  }

  const viewH = Math.max(0, listBottom - listTop);
  return {
    W: W, H: H, headBottom: headBottom,
    hy: hy, heroBottom: heroBottom, tabsY: tabsY, tabH: TAB_H,
    listTop: listTop, listBottom: listBottom,
    items: items, contentH: cy, itemCount: n,
    foot: foot, maxScroll: Math.max(0, cy - viewH)
  };
};

Archive.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
  const L = this.layout(W, H, safeTop || 0, safeBottom || 0);
  this.L = L;
  this.hits = [];

  if (this.page > this.maxPage()) this.page = this.maxPage();
  if (this.scroll > L.maxScroll) this.scroll = L.maxScroll;
  if (this.scroll < 0) this.scroll = 0;

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);
  Weave.draw(ctx, W, H, T.id);

  /* 页头：返回 + 「存档」。题名与账户页同一套字，让两页像同一个柜子的两层 */
  const hd = P.head(ctx, W, safeTop || 0, { title: '存 档', en: 'ARCHIVE' });
  this.hits.push({ type: 'back', fixed: true, x: hd.backRect.x, y: hd.backRect.y, w: hd.backRect.w, h: hd.backRect.h, pk: 'back' });

  /* 大标题 + 副题：与「创建账号」同版式 */
  ctx.font = T.title(23, 400);
  ctx.fillStyle = T.ink;
  ctx.strokeStyle = T.ink;
  ctx.lineWidth = T.STAKE * 0.6;
  UI.drawSpacedText(ctx, '棋 局', W * 0.5, P.baseline(L.hy, 23), 7, 'center');
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '未 终 之 局 · 已 定 之 谱', W * 0.5,
    P.baseline(L.hy + 30 + 12, 12.5), 2.5, 'center');

  /* 两枚选项：选中实底朱边，未选纸底 */
  const tw = (W - PADX * 2 - 8) * 0.5;
  const tabs = [
    { key: 'saves', text: '存 档 中', n: this.saves.length },
    { key: 'done', text: '已 终 局', n: this.recent.length + this.manual.length }
  ];
  for (let i = 0; i < tabs.length; i++) {
    const x = PADX + i * (tw + 8);
    const on = this.tab === tabs[i].key;
    UI.fillRoundRect(ctx, x, L.tabsY, tw, TAB_H, TAB_H * 0.5, on ? T.accentSoft : T.paper);
    UI.strokeRoundRect(ctx, x, L.tabsY, tw, TAB_H, TAB_H * 0.5, on ? T.accentLine : T.line, 1);
    ctx.font = T.serif(12.5, on ? 700 : 400);
    ctx.fillStyle = on ? T.accent : T.ink2;
    UI.drawSpacedText(ctx, tabs[i].text + '  ' + tabs[i].n, x + tw * 0.5,
      L.tabsY + TAB_H * 0.5 + 4.5, 1.5, 'center');
    this.hits.push({ type: 'tab', key: tabs[i].key, x: x, y: L.tabsY, w: tw, h: TAB_H, pk: 'at:' + tabs[i].key });
  }

  /* 列表：裁在页签与落款之间，只有中间这一段滚 */
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, L.listTop, W, Math.max(0, L.listBottom - L.listTop));
  ctx.clip();
  ctx.translate(0, L.listTop - this.scroll);

  for (let i = 0; i < L.items.length; i++) {
    const it = L.items[i];
    if (it.kind === 'sec') {
      P.section(ctx, 22, it.y + 20, W - 44, it.text, it.jade);
      continue;
    }
    if (it.kind === 'empty') {
      this._empty(ctx, it);
      continue;
    }
    if (it.kind === 'pager') {
      this._pager(ctx, W, it);
      continue;
    }
    const rise = UI.rise(this.born, it.rise);
    ctx.save();
    ctx.globalAlpha *= rise.a;
    ctx.translate(0, rise.dy);
    this._row(ctx, W, it);
    ctx.restore();
  }
  ctx.restore();

  P.foot(ctx, W, L.foot.lineTop, { sealTop: L.foot.sealTop, verY: L.foot.verTop });

  if (this.confirm.on()) {
    if (!this.ovBorn) this.ovBorn = Date.now();
    const a = this._ovT();
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(0, (1 - a) * 10);
    this.confirm.draw(ctx, W, H);
    ctx.restore();
  } else {
    this.ovBorn = 0;
  }
};

Archive.prototype._ovT = function () {
  if (!this.ovBorn) return 1;
  const t = (Date.now() - this.ovBorn) / 220;
  if (t >= 1) return 1;
  if (t <= 0) return 0;
  return 1 - Math.pow(1 - t, 3);
};

Archive.prototype._empty = function (ctx, it) {
  ctx.font = T.sans(11.5, 400);
  ctx.fillStyle = T.ink2;
  ctx.globalAlpha = 0.7;
  UI.drawSpacedText(ctx, it.text, PADX + 24, it.y + 18, 1, 'left');
  ctx.globalAlpha = 1;
};

Archive.prototype._pager = function (ctx, W, it) {
  const cy = it.y + 17;
  const cx = W * 0.5;
  ctx.font = T.serif(11.5, 400);
  ctx.fillStyle = T.ink;
  ctx.textAlign = 'center';
  UI.drawSpacedText(ctx, '第 ' + (this.page + 1) + ' / ' + it.pages + ' 页', cx, cy + 4, 1.2, 'center');
  ctx.textAlign = 'left';
  const half = 38;
  const prevOn = this.page > 0;
  const nextOn = this.page < it.pages - 1;
  this._arrow(ctx, cx - half - 16, cy, -1, prevOn, 'ap:prev');
  this._arrow(ctx, cx + half + 16, cy, 1, nextOn, 'ap:next');
};

Archive.prototype._arrow = function (ctx, x, y, dir, on, pk) {
  ctx.save();
  if (!on) ctx.globalAlpha = 0.3;
  UI.strokeRoundRect(ctx, x - 13, y - 13, 26, 26, 13, T.line, 1);
  const a = on ? UI.press.amt(pk) : 0;
  if (a > 0) UI.fillRoundRect(ctx, x - 13, y - 13, 26, 26, 13, T.paper);
  ctx.strokeStyle = T.ink2;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x + dir * 3, y - 5);
  ctx.lineTo(x - dir * 3, y);
  ctx.lineTo(x + dir * 3, y + 5);
  ctx.stroke();
  ctx.restore();
  if (on) this.hits.push({ type: 'page', d: dir, x: x - 16, y: y - 16, w: 32, h: 32, pk: pk });
};

Archive.prototype._row = function (ctx, W, r) {
  const x = PADX, w = W - PADX * 2, y = r.y, h = r.h;
  const item = r.item;
  const bar = r.group === 'saves' ? T.gold : (r.group === 'manual' ? T.jade : T.accent);
  P.cardRow(ctx, x, y, w, h, { leftBar: bar });

  const acts = r.group === 'saves' ? ['继续', '删除']
    : (r.group === 'manual' ? ['复盘', '删除'] : ['复盘', '存谱', '删除']);
  const totalW = acts.length * 40 + (acts.length - 1) * 6;
  const bx0 = x + w - 16 - totalW;
  for (let i = 0; i < acts.length; i++) {
    const label = acts[i];
    const tone = label === '删除' ? 'danger' : (label === '存谱' || label === '继续' ? 'jade' : 'neutral');
    const bx = bx0 + i * 46;
    const pk = 'ar:' + r.group + ':' + r.i + ':' + i;
    this._pill(ctx, bx, y + (h - 24) * 0.5, 40, 24, label, tone, pk);
    this.hits.push({ type: 'act', act: label, group: r.group, item: item, x: bx, y: y + (h - 24) * 0.5, w: 40, h: 24, pk: pk });
  }

  const meta = MOD.meta(item.game) || { name: '对局' };
  ctx.font = T.kai(20, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, meta.name, x + 22, P.baseline(y + 15, 20), 2, 'left');

  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  let line, tail;
  if (r.group === 'saves') {
    line = '第 ' + item.mv + ' 手 · ' + (item.sideName || '') + ' · ' + Rank.nameOf(item.lv) + '境';
    tail = stamp(item.ts);
  } else {
    line = (VERDICT[item.res] || '—') + ' · ' + (item.n | 0) + ' 手 · ' + Rank.nameOf(item.lv) + '境';
    tail = stamp(item.ts);
  }
  UI.drawSpacedText(ctx, line, x + 22, P.baseline(y + 15 + 27 + 4, 11), 0.8, 'left');

  const lineW = UI.measureSpaced(ctx, line, 0.8);
  const tailW = UI.measureSpaced(ctx, tail, 0.5);
  if (x + 22 + lineW + 12 + tailW <= bx0 - 8) {
    ctx.textAlign = 'right';
    ctx.font = T.sans(10, 400);
    ctx.fillStyle = T.ink2;
    ctx.fillText(tail, bx0 - 10, P.baseline(y + 15 + 27 + 4, 10));
    ctx.textAlign = 'left';
  }

  this.hits.push({ type: 'row', group: r.group, item: item, x: x, y: y, w: w, h: h });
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
  this._gx = 0;
  this._gy = 0;
  if (this.confirm.on()) return null;
  return UI.press.pick(this.hits, x, y, 0);
};

Archive.prototype.onTap = function (x, y) {
  if (this.confirm.on()) {
    this.confirm.tap(x, y);
    this.app.invalidate();
    return;
  }
  const L = this.L;
  const inContent = y >= L.listTop && y <= L.listBottom;
  const cy = y - L.listTop + this.scroll;
  for (let i = 0; i < this.hits.length; i++) {
    const h = this.hits[i];
    if (x < h.x || x > h.x + h.w) continue;
    if (h.type === 'back') {
      if (y >= h.y && y <= h.y + h.h) { this.app.back(); return; }
      continue;
    }
    if (h.type === 'tab') {
      if (y >= h.y && y <= h.y + h.h) { this._setTab(h.key); return; }
      continue;
    }
    if (!inContent) continue;
    if (cy < h.y || cy > h.y + h.h) continue;
    if (h.type === 'act') { this._act(h); return; }
    if (h.type === 'page') { this._turnPage(h.d); return; }
  }
};

Archive.prototype._setTab = function (key) {
  if (this.tab === key) return;
  this.tab = key;
  this.page = 0;
  this.scroll = 0;
  this.born = Date.now();
  this.app.invalidate();
};

Archive.prototype._turnPage = function (d) {
  const n = Math.max(0, Math.min(this.maxPage(), this.page + d));
  if (n === this.page) return;
  this.page = n;
  this.scroll = 0;
  this.app.invalidate();
};

Archive.prototype._act = function (h) {
  if (h.act === '继续') {
    this.app.openPlay(h.item.game, h.item.lv, h.item.side, { resume: true });
    return;
  }
  if (h.act === '复盘') {
    this.app.openReplay(this.uid, h.item.id);
    return;
  }
  if (h.act === '存谱') {
    const r = Replay.pin(this.uid, h.item.id);
    if (!r.ok) { this.app.toast(r.msg || '存谱未成'); return; }
    this.app.toast('已存入手动棋谱');
    this.refresh();
    return;
  }
  if (h.act === '删除') this._confirmDelete(h.group, h.item);
};

Archive.prototype._confirmDelete = function (group, item) {
  const self = this;
  const meta = MOD.meta(item.game) || { name: '对局' };
  let msg;
  if (group === 'saves') {
    msg = '「' + meta.name + ' · ' + Rank.nameOf(item.lv) + '境 · ' + (item.sideName || '') +
      '」的第 ' + item.mv + ' 手存档将删除，此局不可再续。';
  } else {
    msg = '「' + meta.name + ' · ' + (VERDICT[item.res] || '—') + ' · ' + (item.n | 0) + ' 手」的棋谱将删除，不可恢复。';
  }
  this.confirm.open({
    title: group === 'saves' ? '删 除 存 档' : '删 除 棋 谱',
    msg: msg,
    okText: '删除',
    cancelText: '取消',
    danger: true,
    onOk: function () {
      if (group === 'saves') {
        try { wx.removeStorageSync(item.key); } catch (e) {}
      } else {
        Replay.remove(self.uid, item.id);
      }
      self.refresh();
    }
  });
  this.app.invalidate();
};

/* 竖向滚列表；横向够长才翻存谱页，竖向手势不误触 */
Archive.prototype.onDrag = function (dy, app, dx) {
  if (this.confirm.on()) return;
  this._gx = (this._gx || 0) + (dx || 0);
  this._gy = (this._gy || 0) + (dy || 0);
  if (this.tab === 'done' && Math.abs(this._gx) > 36 &&
      Math.abs(this._gx) > Math.abs(this._gy) * 1.4) {
    this._turnPage(this._gx < 0 ? 1 : -1);
    this._gx = 0;
    this._gy = 0;
    return;
  }
  const max = this.L ? this.L.maxScroll : 0;
  this.scroll = UI.clamp(this.scroll - dy, 0, max);
  this.app.invalidate();
};

module.exports = Archive;
