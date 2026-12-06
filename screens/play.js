/* 弈境 · 通用对局屏（小游戏 Canvas 版）
   五种棋共用这一层：顶栏、信息条、棋盘区域、状态行、底部按钮、结果浮层、二次确认、存档。
   各棋种只提供 engine/*.js 的 create()，自己负责「画棋盘 + 处理点到棋盘」。 */

const T = require('../theme.js');
const UI = require('../core/ui.js');
const P = require('../core/page.js');
const Sound = require('../core/sound.js');
const Rank = require('../engine/rank.js');
const Persona = require('../engine/persona.js');
const Respond = require('../engine/respond.js');
const Store = require('../core/store.js');
const Hist = require('../core/hist.js');
const Replay = require('../core/replay.js');
const Saves = require('../core/saves.js');
const ShareCard = require('../core/sharecard.js');
const GAMES = require('../core/games.js').GAMES;
const Weave = require('../core/weave.js');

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
  this.overBorn = 0;       /* 结算卡入场动效起点 */
  this.askBox = null;      /* { title, msg, okText, onOk, cancelText } */
  this.full = null;        /* 存储已满弹窗：{ ctx:'saves'|'done', tab, page, retry, after } */
  this.askBorn = 0;        /* 浮层入场动效起点（遮罩淡入 + 卡片上浮） */
  this.pendingAsk = null;  /* 礼数面板开着时，对手已定的礼数先挂起，收面板后再露窗 */
  this.mood = { m: 0, s: null, still: 0, play: 2 };
  /* 礼数：每局各类三次，同类再次发起须过冷却（短局 30 秒、长局 60 秒，同 App 版） */
  this.offerLeft = { resign: 3, draw: 3, surrender: 3 };
  this.offerLast = { resign: 0, draw: 0, surrender: 0 };
  /* 对手自己的礼数余量：与玩家那套分开计数，只用于展示与对手主动发起 */
  this.aiOfferLeft = { resign: 3, draw: 3, surrender: 3 };
  /* 对手台词气泡：单行胶囊 + 甩向 AI 名的尾巴，展示时长按字数 1.9~4.3 秒 */
  this.say = null;
  this.sayTimer = null;
  this.sayTicker = null;
  this.offerTick = null;       /* 礼数面板打开时的每秒刷新 */
  this.lastStrengthSeen = null;
  this.lastTurnAt = 0;
  this.keySaid = false;
  this.lastFlatAt = 0;
  this.thinkTimer = null;
  this.thinkOn = false;
  this.thinkSent = 0;
  this.waitTimer = null;
  this.waitOn = false;
  this.waitSent = 0;
  this.waitMv = -1;
  this.leaveLocked = false;
  this.leaveLockMsg = '';
  this.offerLocked = false;    /* 礼数入口临时锁定：围棋数棋中 */
  this.recorded = false;       /* 本局是否已记账 */
  this.startedAt = Date.now(); /* 本局起算时刻：终局流水记时长用 */
  this.lastSaveMoves = -1;     /* 上次落盘的手数：悔棋靠它认出来 */
  this.freshGame = true;       /* 新局刚开，首存档不算悔棋 */
  this.steps = [];             /* 复盘棋谱：逐手快照（紧凑格式，见 core/replay.js） */
  this.stepBase = 0;           /* steps[0] 对应的手数：旧档续弈从半途起记，故需基线 */
  this.replayId = '';          /* 本局棋谱入库后的 id：结算卡的「棋谱存档」认它 */
  this.overPinned = false;     /* 本局棋谱是否已存入手动 */
  this.overClosed = false;     /* 点过「查看战局」：收起结算卡，棋面冻结 */
  this.resumeDirect = !!(opts && opts.resume);   /* 从棋局页「继续」进：不再问续弈 */
  this.loadSnap = (opts && opts.snap) || null;    /* 从「读取存档」进：直接接这一册 */
  if (this.loadSnap) this.resumeDirect = true;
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

  /* 玩家称呼：登录后信息条显示账号名，访客一律「你」（同 App 版 ctx.you / youCap） */
  let youName = '';
  try {
    const uid = Store.active();
    const u = uid ? Store.find(uid) : null;
    youName = u ? Store.short(u.name) : '';
  } catch (e) { youName = ''; }
  this.you = youName || '你';
  this.youCap = this.you;      /* 信息条用：全名交渲染层按可用宽度取舍 */

  this.boot();
}

/* 礼数冷却秒数：五子棋与黑白棋 30 秒，围棋/象棋/国际象棋 60 秒 */
Play.prototype.offerCool = function () {
  return (this.gameId === 'gomoku' || this.gameId === 'reversi') ? 30 : 60;
};
Play.prototype.offerWait = function (k) {
  const last = this.offerLast[k] || 0;
  if (!last) return 0;
  const left = Math.ceil((last + this.offerCool() * 1000 - Date.now()) / 1000);
  return left > 0 ? left : 0;
};
Play.prototype.resetOffers = function () {
  this.offerLeft = { resign: 3, draw: 3, surrender: 3 };
  this.offerLast = { resign: 0, draw: 0, surrender: 0 };
  this.aiOfferLeft = { resign: 3, draw: 3, surrender: 3 };
  this.pendingAsk = null;
};

/* 自动存档：每棋种 × 每档境界 × 执子一格，共五十格；换档、换执子都不挤别人 */
Play.prototype.saveKey = function () {
  let uid = 'guest';
  try { uid = Store.active() || 'guest'; } catch (e) { uid = 'guest'; }
  return Saves.autoKey(uid, this.gameId, this.levelN, this.side);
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
    you: this.you,
    youCap: this.youCap,
    thinking: function (on) {
      self.thinking = !!on;
      self.armThink(!!on);       /* 单次思考超 3 秒才开口，收子即收声 */
      self.app.invalidate();
    },
    status: function (t) {
      const txt = String(t == null ? '' : t);
      /* 长考计时只在明确的回合文案上切换（同 App 版）：轮到玩家（含被将军、
         献计之后）开始；明确轮到 AI / 正在筹谋 时收声；其它文案保持原状，
         免得被重绘打断。 */
      if (txt.indexOf('轮到你') >= 0 || txt.indexOf('被将军') >= 0 || txt.indexOf('请自斟酌') >= 0) {
        self.waitRun(true);
      } else if (txt.indexOf('AI 思考中') >= 0 || txt.indexOf('正在筹谋') >= 0
          || txt.indexOf('轮到 AI') >= 0 || txt.indexOf('轮到我') >= 0) {
        self.waitRun(false);
      }
      /* 登录后把文案里的「你」换成账号名，与 App 版信息条一致 */
      self.tip = (self.you === '你') ? txt : txt.split('你').join(self.you);
      self.app.invalidate();
    },
    gameOver: function (title, sub, result, why) {
      self.overBorn = Date.now();     /* 结算卡入场动效起点 */
      self.over = {
        title: title, sub: sub, result: result, why: why,
        line: pickLine(result === 'win' ? WIN_LINES : (result === 'draw' ? DRAW_LINES : LOSE_LINES))
      };
      /* 记账只记一次：再来一局会复位。访客不累计，由 Store.record 自己判。
         记账是次要功能，绝不允许它挡住结算卡 —— 异常在这里兜住。 */
      if (!self.recorded) {
        self.recorded = true;
        try { Store.record(self.gameId, self.side, self.levelN, result); } catch (e) {}
        /* 终局流水：只写不读，为将来复盘留底（字段与 App 版 Hist 一致） */
        try {
          let n = 0;
          try { n = (self.engine && self.engine.moves) ? (self.engine.moves() | 0) : 0; } catch (e) { n = 0; }
          Hist.push({
            ts: Date.now(),
            game: self.gameId,
            side: self.side,
            lv: self.levelN,
            res: result,
            why: why || '终局',
            n: n,
            dur: self.startedAt ? Math.max(0, Math.round((Date.now() - self.startedAt) / 1000)) : 0
          }, Store.active());
        } catch (e) {}
      }
      self.clearSave();
      self.thinkStop();          /* 结算一出，长考与陪话都立刻收 */
      self.waitStop();
      /* 终局重出分享卡：棋面停在终局，小字换成胜负、手数与用时 */
      self.shareCard(result === 'win' ? '胜' : (result === 'draw' ? '和棋' : '惜败'));
      /* 棋谱入库：与流水同一次终局写盘，访客由 Replay.push 自己判掉 */
      self.replaySave();
      /* 终局一句：等结算卡落定后再说，不与胜败文案抢注意力（同 App 版 900ms）。
         挂 sayTimer 上，出栈时一并取消。 */
      const bye = Persona.bye(result);
      if (bye) {
        self.sayTimer = setTimeout(function () {
          self.sayTimer = null;
          self.speak(bye);
        }, 900);
      }
      self.app.invalidate();
    },
    note: function (text, ms) {
      self.app.toast(text, ms);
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
    /* 棋种只在两种时机调它：落子（'place'）与终局（'win'/'lose'），
       与 App 版 shell.js 的 tap 同义——既出声，也落盘存档 */
    tap: function (kind) {
      if (kind === 'place' || kind === 'win' || kind === 'lose') Sound.play(kind);
      if (kind === 'place') self.waitStop();   /* 玩家一落子就不再陪话 */
      /* 先抓快照再落盘：存档里的 steps 要含刚落的这一手 */
      if (kind === 'place') self.replaySnap();
      self.saveNow();
    },
    save: function () {
      /* 悔棋调侃（同 App 版 shell.js 的 save 回调）：手数比上次落盘少，说明这一下
         是悔棋回退 —— 各棋 doUndo 回退后都调 ctx.save。新局刚开时手数为 0，
         freshGame 为真，不调侃。taunt 自带 20 秒防连发，悔棋连点不会刷屏。 */
      let mv = 0;
      try { mv = (self.engine && self.engine.moves) ? (self.engine.moves() | 0) : 0; } catch (e) { mv = 0; }
      self.trimSteps(mv);      /* 悔棋回退：过程也要跟着退回，别留多出来的那几手 */
      self.saveNow();
      if (!self.freshGame && self.lastSaveMoves >= 0 && mv < self.lastSaveMoves) {
        const q = Persona.taunt('undo');
        if (q) self.speak(q);
      }
      self.freshGame = false;
      self.lastSaveMoves = mv;
    },
    newGame: function () {
      self.resetOffers();     /* 新的一局：余量给满、冷却归零 */
      self.recorded = false;  /* 也重新记账 */
      self.startedAt = Date.now();   /* 用时从头算（同 App 版 ctx.newGame） */
      self.freshGame = true;         /* 新局首存档不算悔棋 */
      self.lastSaveMoves = -1;
      self.clearSave();
      self.saveNow();
      self.replayId = '';
      self.overPinned = false;
      self.replayReset();
    },
    /* 礼数入口临时锁定（围棋数棋中）：入口置灰且点不开，同 App 版 offerLocked */
    lockOffer: function (on) {
      self.offerLocked = !!on;
      self.app.invalidate();
    },
    /* 数棋等场景临时禁足：离场时先给一句提示，不弹确认 */
    lockLeave: function (on, msg) {
      self.leaveLocked = !!on;
      self.leaveLockMsg = msg || '';
    },
    aiAsk: function (kind) { self.aiAsk(kind); },
    /* 围棋形势判断：棋种把结论交上来，由壳画专用卡（同 APK 的 ga-card） */
    analysis: function (data) {
      self.analysis = data || {};
      self.analysisBorn = Date.now();
      self.app.invalidate();
    },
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
  /* 先把存档提到内存：引擎建局会走 ctx.newGame 清档重开，晚读就只剩空局 */
  this.pending = this.loadSnap || this.readSave();
  const ctx = this.makeCtx();
  this.ctx = ctx;
  try {
    this.engine = this.mod.create({
      ctx: ctx,
      invalidate: function () { self.app.invalidate(); }
    });
  } catch (e) {
    /* 引擎起不来也别让整屏空着：照 App 版给一句，其余入口仍可退 */
    this.engine = null;
    this.tip = '模块加载失败';
    Persona.attach({ levelN: this.levelN, mood: this.mood, gameId: this.gameId });
    return;
  }
  this.thinking = false;
  this.tip = this.tip || ('轮到' + this.you + '落子');
  /* 起手局面进棋谱：引擎建局时 ctx.newGame 已先清过一册（那时 engine 还没赋值），
     这里补抓真正的空盘/开局快照 */
  this.replayReset();

  /* 有上回未终了的存档：先问续弈，答「新局」才真正弃档。
     从棋局页的「继续」进来则不再问，直接接上。 */
  if (this.pending && !this.resumeDirect) {
    this.askBox = {
      title: '续 弈 前 局',
      msg: '此局尚未终了 · 是否接着上回的手数继续？',
      okText: '续弈',
      cancelText: '新局',
      primary: true,
      onOk: function () {
        if (self.resume()) {
          self.say = null;
          self.greet(true);
          self.app.invalidate();
        } else {
          self.app.toast('存档不可用 · 已开新局');
          self.pending = null;
          self.saveNow();
          self.greet(false);
        }
      },
      onCancel: function () {
        self.pending = null;
        self.clearSave();
        self.saveNow();
        self.greet(false);
      }
    };
  } else if (!this.pending) {
    this.saveNow();
  }

  /* 对手性情：把本局的档位、情绪、棋种交给台词层，开局先说一句。
     同 App 版 greet：续弈用「again」那套口吻；续弈浮层挂着时先不开口，
     免得台词压在浮层底下说完，等玩家选完再补。 */
  Persona.attach({ levelN: this.levelN, mood: this.mood, gameId: this.gameId });
  const self2 = this;
  this.greet = function (resume) {
    setTimeout(function () { self2.speak(Persona.hello(!!resume)); }, 520);   /* 等首帧铺好再开口 */
  };
  if (this.pending && this.resumeDirect) {
    /* 「继续」：直接接上上一手；接不上才退回新局 */
    if (this.resume()) {
      this.say = null;
      this.greet(true);
    } else {
      this.app.toast('存档不可用 · 已开新局');
      this.pending = null;
      this.saveNow();
      this.greet(false);
    }
  } else if (!this.pending) {
    this.greet(false);
  }
  this.startTicker();
  this.shareCard('');
};

/* 预生成分享卡：进对局、续弈、终局各出一次（微信只收同步返回值，图必须先出好）。
   没有离屏画布时 ShareCard.make 自己放弃，分享退回「微信截图」，与改动前一致。 */
Play.prototype.shareCard = function (verdict) {
  if (!this.engine) return;
  let n = 0;
  try { n = this.engine.moves ? (this.engine.moves() | 0) : 0; } catch (e) { n = 0; }
  const rank = Rank.nameOf(this.levelN) + '境';
  let line;
  if (verdict) {
    const dur = this.startedAt ? Math.max(0, Math.round((Date.now() - this.startedAt) / 1000)) : 0;
    const m = Math.floor(dur / 60);
    const durText = m > 0 ? (m + ' 分 ' + (dur % 60) + ' 秒') : (dur + ' 秒');
    line = rank + ' · ' + verdict + ' · ' + n + ' 手 · ' + durText;
  } else {
    line = rank + (n > 0 ? ' · 第 ' + n + ' 手' : ' · 尚未落子');
  }
  ShareCard.make({ engine: this.engine, game: this.mod.name, line: line });
};

/* ---------- 复盘棋谱（core/replay.js） ----------
   每落一手抓一张快照；新局、续弈各重开一册。终局连同流水一起入库。 */
Play.prototype.replayReset = function () {
  this.steps = [];
  /* 基线：新局为 0；旧档无过程续弈时是从当前手数起记 */
  let mv = 0;
  try { mv = (this.engine && this.engine.moves) ? (this.engine.moves() | 0) : 0; } catch (e) { mv = 0; }
  this.stepBase = mv;
  this.replaySnap();
};
Play.prototype.replaySnap = function () {
  if (!this.engine || !this.engine.snapshot) return;
  if (this.steps.length >= 500) return;      /* 长局兜底，防单局把存储写爆 */
  try { this.steps.push(Replay.pack(this.engine.snapshot())); } catch (e) {}
};
/* 手数回退（悔棋）后把过程裁到对应长度；比应有长度还短就补一张当前局面 */
Play.prototype.trimSteps = function (mv) {
  if (typeof mv !== 'number') {
    try { mv = (this.engine && this.engine.moves) ? (this.engine.moves() | 0) : 0; } catch (e) { mv = 0; }
  }
  const want = mv - (this.stepBase | 0) + 1;
  if (want < 1) { this.replayReset(); return; }
  if (this.steps.length > want) this.steps.length = want;
  else if (this.steps.length < want) this.replaySnap();
};
/* 一局的棋谱记录：重试时沿用同一份（push 会把 id 回写到 rec 上，重复推是覆盖不是新增） */
Play.prototype._replayRec = function () {
  let n = 0;
  try { n = this.engine && this.engine.moves ? (this.engine.moves() | 0) : 0; } catch (e) { n = 0; }
  return {
    ts: Date.now(),
    game: this.gameId,
    side: this.side,
    lv: this.levelN,
    res: this.over ? this.over.result : '',
    why: (this.over && this.over.why) || '终局',
    n: n,
    dur: this.startedAt ? Math.max(0, Math.round((Date.now() - this.startedAt) / 1000)) : 0,
    sbase: this.stepBase | 0,
    steps: this.steps.slice()
  };
};

Play.prototype._pushReplay = function (rec) {
  rec = rec || this._replayRec();
  const uid = Store.active();
  if (!uid) return false;
  const id = Replay.push(rec, uid);
  if (!id) return false;
  this.replayId = id;
  this.overPinned = false;
  return true;
};

/* 终局入库；写不下（配额或写盘异常）都开「存储已满」 */
Play.prototype.replaySave = function () {
  try {
    const rec = this._replayRec();
    if (this._pushReplay(rec)) return true;
    if (!Store.active()) return false;
    const self = this;
    this.openFull('done', 'recent', function () {
      const ok = self._pushReplay(rec) === true;
      self._fullIO = !ok && Replay.error() === 'io';
      return ok;
    });
    return false;
  } catch (e) {
    this.replayId = '';
    return false;
  }
};

/* 读存档：要带引擎快照、且已经下过手，空局不打扰 */
Play.prototype.readSave = function () {
  try {
    const st = wx.getStorageSync(this.saveKey());
    if (st && st.e && (st.mv | 0) > 0) return st;
  } catch (e) {}
  return null;
};
Play.prototype.hasSave = function () {
  return !!(this.pending || this.readSave());
};

/* ---------- 存档 ---------- */
/* 真正写盘：失败时记下是不是微信写盘异常（异常我们解决不了，只提示后照常走）。
   正文与自动索引一起写；steps 是从第 0 手到此刻的过程，续弈接回整局。 */
Play.prototype._writeSave = function () {
  if (!this.engine || !this.engine.snapshot) return false;
  try {
    let uid = '';
    try { uid = Store.active() || ''; } catch (e) { uid = ''; }
    const err = {};
    const ok = Saves.writeAuto(uid, this.gameId, this.levelN, this.side, {
      e: this.engine.snapshot(),
      lv: this.levelN,
      mv: this.engine.moves ? this.engine.moves() : 0,   /* 手数：空局不弹续弈 */
      o: { p: this.offerLeft, a: this.aiOfferLeft },   /* 双方礼数余量随局存档 */
      m: { m: this.mood.m, s: this.mood.s, still: this.mood.still, play: this.mood.play },
      t: this.startedAt,       /* 起手时刻：续弈后流水时长接着算（同 App 版存档的 t） */
      ts: Date.now(),          /* 落档时刻，与 t 语义不同，别混 */
      sbase: this.stepBase | 0,
      steps: this.steps.slice()
    }, err);
    /* 配额不足与写盘异常都开「存储已满」，但收尾提示要分得清 */
    this._saveIO = !ok && err.code === 'io';
    return ok;
  } catch (e) {
    this._saveIO = true;
    return false;
  }
};

/* 自动存档：每落一手都写。
   写不下（配额或微信写盘异常）一律开「存储已满」：删旧局往往正是解药；
   删完重试仍失败，才按异常提示一句。after 挂在重试成功后执行。 */
Play.prototype.saveNow = function (after) {
  if (!this.engine || !this.engine.snapshot) return false;
  if (this._writeSave()) {
    if (after) after();
    return true;
  }
  if (!Store.active()) {          /* 访客不落档，也没什么可删，照常往下走 */
    if (after) after();
    return false;
  }
  const self = this;
  this.openFull('saves', 'auto', function () {
    const ok = self._writeSave();
    self._fullIO = !ok && self._saveIO;
    return ok;
  }, after);
  return false;
};

Play.prototype.clearSave = function () {
  let uid = '';
  try { uid = Store.active() || ''; } catch (e) { uid = ''; }
  Saves.clearAuto(uid, this.gameId, this.levelN, this.side);
};

Play.prototype.resume = function () {
  try {
    const st = this.pending || this.readSave();
    if (!st || !this.engine || !this.engine.restore) return false;
    if (st.lv) this.levelN = st.lv;
    /* 旧存档没有 o 字段：礼数余量按满额处理，与当时行为一致 */
    if (st.o) {
      if (st.o.p) this.offerLeft = { resign: st.o.p.resign | 0, draw: st.o.p.draw | 0, surrender: st.o.p.surrender | 0 };
      if (st.o.a) this.aiOfferLeft = { resign: st.o.a.resign | 0, draw: st.o.a.draw | 0, surrender: st.o.a.surrender | 0 };
    }
    /* 情绪：接回上回的心绪，旧档无此字段则保持新局默认 */
    if (st.m) {
      const mm = st.m;
      if (typeof mm.m === 'number') this.mood.m = Math.max(-1, Math.min(1, mm.m));
      this.mood.s = (mm.s === null || mm.s === undefined) ? null : (Number(mm.s) || 0);
      if (typeof mm.still === 'number') this.mood.still = Math.max(0, mm.still | 0);
      if (typeof mm.play === 'number') this.mood.play = Math.max(0, mm.play | 0);
    }
    const ok = this.engine.restore(st.e) !== false;
    this.pending = null;
    /* 起手时刻：续弈接回上回落档时记的那一个，终局流水的 dur 才是整局用时。
       旧档没有该字段，保持构造时的 now —— 与补此字段之前的行为一致。 */
    if (st.t) {
      const t0 = Number(st.t);
      if (isFinite(t0) && t0 > 0 && t0 <= Date.now()) this.startedAt = t0;
    }
    if (ok) {
      /* 过程接回：存档自带这一局从第 0 手到落档点的 steps，续弈后接着记；
         旧档没有 steps，就从续上的这一手起记。 */
      let mv = 0;
      try { mv = this.engine.moves ? (this.engine.moves() | 0) : 0; } catch (e) { mv = 0; }
      if (st.steps && st.steps.length) {
        this.steps = st.steps.slice();
        this.stepBase = st.sbase | 0;
        /* 首帧与手数对不上（旧版落盘时序）就裁到对应长度，裁不了才退回重记 */
        if (this.steps.length !== mv - this.stepBase + 1) {
          const want = mv - this.stepBase + 1;
          if (want >= 1 && this.steps.length > want) this.steps.length = want;
          else this.replayReset();
        }
      } else {
        this.replayReset();
      }
      this.saveNow();     /* 续上后立刻落一次盘，宁可多写一次也不丢档 */
      /* 手数基线对齐到续上的这一手，免得「续弈后第一次悔棋」认不出来 */
      this.lastSaveMoves = mv;
      this.freshGame = false;
      this.shareCard('');      /* 续弈后棋面不是空盘，重出一张 */
    }
    return ok;
  } catch (e) {
    return false;
  }
};

/* ---------- 布局 ----------
   照 App 版 .gmain 的竖向弹性分配：
     顶栏（38 高）→ 状态区 flex:1 → 棋盘与控制条 flex:0 → 落款区 flex:1.32
   状态区三等分（圆点上方 / 圆点与状态行之间 / 状态行下方），
   故圆点恒居中于「顶栏底 ↔ 状态行顶」，落款区多分 32% 的高度。 */
Play.prototype.layout = function (W, H, safeTop, safeBottom) {
  const padX = 16;
  const headTop = (safeTop || 0) + 12;
  const headBottom = P.headBottom(W, safeTop || 0);
  const mainBottom = H - (safeBottom || 0) - 26;

  /* 棋盘高宽比取引擎声明的逻辑画布（vb），没有则退回落子格数比。
     象棋逻辑画布含外围留白，与 9:10 的格数比并不相同，按格数算会多留白。 */
  const vb = this.mod.vb;
  const k = vb ? vb.h / vb.w : (this.mod.rows || 8) / (this.mod.cols || 8);

  const ctrlTopGap = 14;
  const ctrlH = 44;
  const captionH = 28;                      /* 棋盘上方信息行：18 高 + 下距 8 + 上距 2 */
  /* 路数胶囊条（仅围棋）：胶囊 24 + 下距 10，置于信息行之上 */
  const segs = (this.engine && this.engine.segments) ? this.engine.segments() : [];
  const segH = segs.length ? 34 : 0;
  /* 状态区下限：除圆点(14)与状态行(19)外，还要容下对手台词气泡
     （胶囊 21.5 + 尾巴余量 12），否则气泡只能压住信息行 */
  const statusMin = 44;
  const bubbleNeed = 34;
  /* 落款区实际内容高：归返钮 46 + 诗句 17.5 + 印上距 11 + 印 28 + 版本上距 5 + 版本 13 */
  const footNeed = 46 + 17.5 + 11 + 28 + 5 + 13;

  const availW = W - padX * 2;
  const avail = Math.max(0, mainBottom - headBottom);

  /* free（状态区＋落款区）的下限：状态区 ≥44、落款区容得下全部内容，按 flex 1:1.32 反推 */
  const need = Math.max(statusMin * 2.32, footNeed * 2.32 / 1.32) + bubbleNeed;

  /* 棋盘宽：free = avail − (信息行 + bh + 控条) ≥ need，而 bh = bw × k，
     故 bw ≤ (avail − 控条 − 信息行 − need) / k —— 除以高宽比，不是 1+k */
  let bw = Math.min(availW, (avail - ctrlTopGap - ctrlH - captionH - segH - need) / k);
  bw = Math.max(160, bw);
  let bh = bw * k;
  let ghostH = segH + captionH + bh + ctrlTopGap + ctrlH;

  let free = avail - ghostH;
  if (free < need) {
    bw = Math.max(150, (avail - ctrlTopGap - ctrlH - captionH - segH - need) / k);
    bh = bw * k;
    ghostH = segH + captionH + bh + ctrlTopGap + ctrlH;
    free = Math.max(0, avail - ghostH);
  }

  const statusH = Math.max(statusMin, free / 2.32);
  const footH = Math.max(0, free - statusH);

  const bx = (W - bw) * 0.5;
  const capTop = headBottom + statusH + segH;
  const by = capTop + captionH;

  /* 状态区：圆点(14) + 状态行(19) 之外的三段等分留白 */
  const dotsH = 14;
  const lineH = 19;
  const inner = Math.max(0, statusH - dotsH - lineH);
  const gap = inner / 3;
  const dotsCY = headBottom + gap + dotsH * 0.5;
  const statusBase = headBottom + gap * 2 + dotsH + lineH * 0.78;

  /* 控制条 */
  const defs = this.getBtns();
  const n = defs.length || 4;
  const btnGap = 9;
  const ctrlY = by + bh + ctrlTopGap;
  const btnW = (availW - btnGap * (n - 1)) / n;
  const btns = [];
  for (let i = 0; i < n; i++) {
    btns.push({
      x: padX + i * (btnW + btnGap), y: ctrlY, w: btnW, h: ctrlH,
      id: defs[i] ? defs[i].id : '',
      label: defs[i] ? defs[i].label : '',
      on: defs[i] ? !!defs[i].on : false,
      pill: defs[i] ? !!defs[i].pill : false,
      tone: defs[i] ? defs[i].tone : ''
    });
  }

  /* 落款区：版本行贴底，诗句与作者印自下往上排，归返钮在余下空间居中
     圆钮必须让出诗句行盒（上缘再退 4px），空间不足时贴紧而不重叠 */
  const footTop = ctrlY + ctrlH + 2;
  /* 落款与三页同一口径：版本行贴底（.game-foot 底距 26、印到版本行 5），
     内容再高也不把落款顶出屏幕；归返钮在余下空间居中 */
  const foot = P.footPin(ctrlY + ctrlH, H, safeBottom, { padTop: 2, padBottom: 26, verGap: 5 });
  const lineY = foot.lineTop;
  const sealTop = foot.sealTop;
  const verY = foot.verTop;
  const btnRoom = Math.max(0, (lineY - 4) - footTop - 46);
  const btnCY = footTop + 23 + btnRoom * 0.5;

  this.L = {
    W: W, H: H,
    headTop: headTop, headBottom: headBottom,
    dotsCY: dotsCY, dotsX: W * 0.5 - (14 * 5 + 11 * 4) * 0.5,
    statusBase: statusBase, statusY: statusBase,
    caption: { x: padX + 2, y: capTop + 2 + 14, w: availW - 4 },
    capTop: capTop,
    segs: segs, segY: capTop - segH + 2, segH: 24,
    board: { x: bx, y: by, w: bw, h: bh },
    btns: btns,
    footTop: footTop, footH: footH, foot: foot,
    btnCY: btnCY, lineY: lineY, sealTop: sealTop, verY: verY,
    btnUndo: btns[0],
    btnHint: btns[1],
    btnRe: btns[2],
    btnMore: btns[3]
  };
  return this.L;
};

/* 底部按钮：优先由棋种提供（围棋要「停一手」与「更多」），否则用五棋通用的四项 */
Play.prototype.getBtns = function () {
  /* 看过棋面之后：棋面冻结，控条只留正事——存谱、复盘、重开（围棋另加形势） */
  if (this.over && this.overClosed) {
    const canPin = !!Store.active() && !!this.replayId && !this.overPinned;
    /* 存谱在左、复盘在右：右手拇指最顺的是右下，且存谱成功后置灰，不占右侧常用位 */
    const btns = [
      { id: 'endArchive', label: this.overPinned ? '已存谱' : '棋局存谱', on: canPin, tone: 'jade' }
    ];
    /* 围棋多一枚形势：与对局中的棋种控条同序，列在重开之前 */
    if (this.gameId === 'go') btns.push({ id: 'endAnalysis', label: '形势', on: true });
    btns.push({ id: 'endRestart', label: '重开', on: true });
    btns.push({ id: 'endReplay', label: '复盘回放', on: !!Store.active() && !!this.replayId, tone: 'gold' });
    return btns;
  }
  if (this.engine && this.engine.actions) return this.engine.actions();
  const e = this.engine;
  /* 与 App 版四棋控条一致：只有悔棋 / 提示 / 重开三键；
     礼数在顶栏的 Σ 图标里，不占控条（围棋的停一手与形势由棋种自带 actions） */
  return [
    { id: 'undo', label: '悔棋', on: !!(e && e.canUndo && e.canUndo()) },
    { id: 'hint', label: '提示', on: !!(e && e.canHint && e.canHint()) },
    { id: 'restart', label: '重开', on: !this.thinking }
  ];
};

/* ---------- 绘制 ---------- */
Play.prototype.draw = function (ctx, W, H, safeTop, safeBottom) {
  const L = this.layout(W, H, safeTop, safeBottom);

  ctx.fillStyle = T.paper;
  ctx.fillRect(0, 0, W, H);
  Weave.draw(ctx, W, H, T.id);

  const hits = [];
  this.hits = hits;

  /* ---- 顶栏：返回 + 棋名 + 档位胶囊 + 音效 + 礼数 ---- */
  const hd = P.head(ctx, W, safeTop || 0, {
    title: this.mod.name,
    pill: Rank.nameOf(this.levelN) + '境',
    btns: [
      { type: 'persona', on: Persona.isOn() },
      { type: 'snd', off: Sound.isMuted() },
      /* 终局后仍可开面板查看，故只按 offerLocked（数棋中）置灰，同 App 版 */
      { type: 'offer', off: !!this.offerLocked }
    ]
  });
  hits.push({ type: 'back', x: hd.backRect.x, y: hd.backRect.y, w: hd.backRect.w, h: hd.backRect.h, pk: 'back' });
  for (let i = 0; i < hd.btns.length; i++) {
    hits.push({ type: hd.btns[i].type, x: hd.btns[i].x, y: hd.btns[i].y, w: hd.btns[i].w, h: hd.btns[i].h, pk: hd.btns[i].pk });
  }

  /* ---- 状态区：主题圆点（上三分之一留白处） ---- */
  this._themeDots(ctx, L, hits);

  /* ---- 状态行 ---- */
  const tip = this.over ? (this.over.title || '') : (this.tip || '');
  const tw = this._drawStatus(ctx, W, tip, L.statusBase);

  /* 思考中：文字右侧三颗 5px 点，逐颗上浮 */
  if (this.thinking) {
    const ph = (Date.now() % 1000) / 1000;
    for (let i = 0; i < 3; i++) {
      const p = (ph + i * 0.16) % 1;
      const lift = Math.sin(p * Math.PI) * 3;
      ctx.beginPath();
      ctx.arc(W * 0.5 + tw * 0.5 + 9 + i * 9, L.statusBase - 5 - lift, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = T.ink2;
      ctx.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(p * Math.PI));
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.textAlign = 'left';

  /* ---- 路数胶囊条（围棋）：居中一排，按 App 版 .ctrl-bar.seg ---- */
  if (L.segs.length) {
    ctx.font = T.sans(12, 400);
    const padX2 = 15;
    const gap2 = 7;
    const ws = [];
    let total = 0;
    for (let i = 0; i < L.segs.length; i++) {
      const w = UI.measureSpaced(ctx, L.segs[i].label, 1) + padX2 * 2;
      ws.push(w);
      total += w + (i ? gap2 : 0);
    }
    let sx = (W - total) * 0.5;
    for (let i = 0; i < L.segs.length; i++) {
      const sg = L.segs[i];
      const r = { x: sx, y: L.segY, w: ws[i], h: L.segH };
      if (sg.on) {
        UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, r.h * 0.5, T.card);
        UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, r.h * 0.5, T.accentLine, 1);
        ctx.fillStyle = T.accent;
      } else {
        UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, r.h * 0.5, T.line, 1);
        ctx.fillStyle = T.ink2;
      }
      UI.drawSpacedText(ctx, sg.label, r.x + r.w * 0.5, r.y + r.h * 0.5 + 4.5, 1, 'center');
      hits.push({ type: 'seg', id: sg.id, x: r.x, y: r.y, w: r.w, h: r.h });
      sx += ws[i] + gap2;
    }
  }

  /* ---- 棋盘上方信息行：黑方·你 / 第 N 手 / 白方·AI ---- */
  const cap = L.caption;
  const sideId = this.side;
  const otherSide = (this.mod.sides || []).filter(function (s) { return s.id !== sideId; })[0];
  const meW = sideWord(this.sideName);
  const oppW = otherSide ? sideWord(otherSide.name) : '对方';
  const capL = meW + ' · ' + this.youCap;
  const capR = oppW + ' · AI';
  const capM = (this.engine && this.engine.hud) ? this.engine.hud() : '';

  ctx.font = T.sans(12, 400);
  ctx.fillStyle = T.ink2;

  /* 中段是较量数据，居中且永不省略；两侧让位。左槽超宽时按字裁切、
     自绘三点（原生省略号字形随字体漂移，App 版也是自绘的） */
  const midW = capM ? UI.measureSpaced(ctx, capM, 1) : 0;
  const rw = UI.measureSpaced(ctx, capR, 1);
  const leftMax = Math.max(36, cap.w - rw - midW - 24);

  let lt = capL;
  let cut = false;
  if (UI.measureSpaced(ctx, lt, 1) > leftMax) {
    cut = true;
    while (lt.length > 1 && UI.measureSpaced(ctx, lt, 1) > leftMax - 13) lt = lt.slice(0, lt.length - 1);
  }

  UI.drawSpacedText(ctx, lt, cap.x, cap.y, 1, 'left');
  if (cut) {
    const ex = cap.x + UI.measureSpaced(ctx, lt, 1) + 1;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(ex + 3 + i * 4.5, cap.y - 4, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  UI.drawSpacedText(ctx, capR, cap.x + cap.w, cap.y, 1, 'right');

  if (capM) {
    ctx.fillStyle = T.paper;
    ctx.fillRect(W * 0.5 - midW * 0.5 - 6, cap.y - 12, midW + 12, 17);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, capM, W * 0.5, cap.y, 1, 'center');
  }

  /* ---- 棋盘 ---- */
  if (this.engine) this.engine.draw(ctx, L.board);

  /* ---- 控制条 ---- */
  for (let i = 0; i < L.btns.length; i++) {
    this.drawBtn(ctx, L.btns[i]);
  }

  /* ---- 落款区：归返钮 + 诗句 + 作者印 + 版本行 ---- */
  P.homeBtn(ctx, W * 0.5, L.btnCY);
  hits.push({ type: 'home', x: W * 0.5 - 23, y: L.btnCY - 23, w: 46, h: 46, pk: 'homebtn' });
  P.foot(ctx, W, L.lineY, { poem: '人 生 如 棋 · 落 子 慎 悔', sealTop: L.sealTop, verY: L.verY });

  /* ---- 对手台词气泡：压在棋盘之上、浮层之下 ---- */
  this.drawSay(ctx, W, L);

  /* ---- 浮层：结算在下、礼数与确认在上（终局后仍可开礼数） ---- */
  if (this.over && !this.overClosed) this.drawOver(ctx, W, H);
  if (this.analysis) this.drawAnalysis(ctx, W, H);
  if (this.reader) this.drawReader(ctx, W, H);
  if (this.full) this.drawFull(ctx, W, H);
  if (this.askBox) {
    if (!this.askBorn) this.askBorn = Date.now();   /* 入场动效起点：关掉即清零，下次重起 */
    if (this.askBox.menu) this.drawSheet(ctx, W, H);
    else this.drawAsk(ctx, W, H);
  } else {
    this.askBorn = 0;
  }
};

/* 状态行：App 版把文案里的「你」换成 `—用户名—`（.uname，楷体朱红、左右各一根 10×1 短横），
   把「AI」包成 `AI—`（.ainame，楷体竹青、只留右短横）；访客（YOU==='你'）两者都不包装。
   Canvas 一次 fillText 画不了混排，故按名字切段逐段绘制，整行仍在中线居中。
   返回整行宽度，供右侧三颗思考点定位。 */
Play.prototype._statusSegs = function (tip) {
  if (!this.you || this.you === '你') return null;      /* 访客：原样一行 */
  const s = String(tip);
  /* 文案有两种写法：引擎写「轮到你落子」（App 口径，渲染时把「你」换成人名），
     本层构造时直接拼了名字（「轮到林砚秋落子」）。先找名字，找不到再找「你」。 */
  let token = '';
  if (s.indexOf(this.you) >= 0) token = this.you;
  else if (s.indexOf('你') >= 0) token = '你';
  const segs = [];
  const parts = token ? s.split(token) : [s];
  for (let i = 0; i < parts.length; i++) {
    if (i) segs.push({ name: 'me' });
    const sub = parts[i].split('AI');
    for (let j = 0; j < sub.length; j++) {
      if (j) segs.push({ name: 'ai' });
      if (sub[j]) segs.push({ t: sub[j] });
    }
  }
  return segs;
};

Play.prototype._drawStatus = function (ctx, W, tip, base) {
  const segs = this._statusSegs(tip);
  let painted = false;
  for (let i = 0; segs && i < segs.length; i++) if (segs[i].name) painted = true;

  if (!painted) {
    ctx.font = T.serif(13.5, 400);
    ctx.fillStyle = T.ink2;
    ctx.textAlign = 'center';
    ctx.fillText(tip, W * 0.5, base);
    ctx.textAlign = 'left';
    return UI.measureSpaced(ctx, tip, 1);
  }

  const DASH = 10, DM = 4, KS = 1.5;    /* 短横 10×1、留白 4、名字字距 1.5（同 App 的 letter-spacing） */
  const NAME = 13.5;
  const nameOf = function (s) { return s.name === 'me' ? this.you : 'AI'; };

  /* 先量后画：普通段 serif 字距 1，名字段楷体字距 1.5，me 段另有左短横 */
  const widths = [];
  let total = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    let w;
    if (s.name) {
      ctx.font = T.kai(NAME, 400);
      w = UI.measureSpaced(ctx, nameOf.call(this, s), KS) + DM + DASH + DM;
      if (s.name === 'me') w += DM + DASH + DM;
    } else {
      ctx.font = T.serif(NAME, 400);
      w = UI.measureSpaced(ctx, s.t, 1);
    }
    widths.push(w);
    total += w;
  }

  let x = W * 0.5 - total * 0.5;
  ctx.textAlign = 'left';
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (!s.name) {
      ctx.font = T.serif(NAME, 400);
      ctx.fillStyle = T.ink2;
      UI.drawSpacedText(ctx, s.t, x, base, 1, 'left');
      x += widths[i];
      continue;
    }
    const me = (s.name === 'me');
    const nm = nameOf.call(this, s);
    ctx.font = T.kai(NAME, 400);
    if (me) {
      ctx.fillStyle = T.accentLine || 'rgba(176,58,46,.3)';
      ctx.fillRect(x + DM, base - 5, DASH, 1);
      x += DM + DASH + DM;
    }
    ctx.fillStyle = me ? T.accent : T.jade;
    UI.drawSpacedText(ctx, nm, x, base, KS, 'left');
    x += UI.measureSpaced(ctx, nm, KS) + DM;
    ctx.fillStyle = me ? (T.accentLine || 'rgba(176,58,46,.3)') : T.ink2;
    ctx.fillRect(x, base - 5, DASH, 1);
    x += DASH + DM;
  }
  return total;
};

/* 主题圆点：五枚 14px，gap 11，居中于状态区上三分之一 */
Play.prototype._themeDots = function (ctx, L, hits) {
  const list = T.list();
  const r = 7;
  for (let i = 0; i < list.length; i++) {
    const th = list[i];
    const x = L.dotsX + i * 25 + r;
    const y = L.dotsCY;

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = th.bar;
    ctx.fill();
    ctx.strokeStyle = th.id === 'moyu' ? 'rgba(255,255,255,.32)' : 'rgba(0,0,0,.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (th.id === T.id) {
      ctx.beginPath();
      ctx.arc(x, y, r + 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#D6321F';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    hits.push({ type: 'theme', id: th.id, x: x - r - 6, y: y - r - 6, w: 26, h: 26 });
  }
};

/* 控制按钮：1px 描边、card 底、13.5px sans 字距 2、圆角 12，禁用淡化到 38% */
Play.prototype.drawBtn = function (ctx, r) {
  const on = r.on;
  const key = 'cbtn:' + r.id;
  /* 置灰键不响应按压：App 版 `.cbtn[disabled]{pointer-events:none}` 连 :active 都点不出来 */
  const amt = on ? UI.press.amt(key) : 0;
  ctx.save();
  if (!on) ctx.globalAlpha = 0.38;

  if (r.tone === 'gold') {
    /* 复盘回放：淡金底 + 金线，与结算卡上的「查看战局」同色 */
    UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.card2);
    if (amt > 0) {
      ctx.save();
      ctx.globalAlpha *= amt;
      UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, 'rgba(0,0,0,.03)');
      ctx.restore();
    }
    UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.goldLine, 1);
  } else if (r.tone === 'jade') {
    /* 棋谱存档：竹青实心，已存/访客时走置灰 */
    UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.jade);
    if (amt > 0) {
      ctx.save();
      ctx.globalAlpha *= amt;
      UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, 'rgba(255,255,255,.1)');
      ctx.restore();
    }
  } else {
    UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.card);
    /* 按下底色收到纸色：`.cbtn:active{background:var(--paper)}` */
    if (amt > 0) {
      ctx.save();
      ctx.globalAlpha *= amt;
      UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.paper);
      ctx.restore();
    }
    UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 12, T.line, 1);
  }

  ctx.font = T.sans(13.5, 400);
  ctx.fillStyle = r.tone === 'gold' ? T.gold : (r.tone === 'jade' ? T.jadeInk : T.ink);
  ctx.textAlign = 'center';
  UI.drawSpacedText(ctx, r.label, r.x + r.w * 0.5, r.y + r.h * 0.5 + 5, 2, 'center');
  ctx.textAlign = 'left';
  ctx.restore();
};

/* 礼数面板：对自 App 版 .ocard（宽 min(84vw,340)、圆角 20、内边距 24/18/18）
   标题「策 略」字距 5，副题一行；每项一行「名称 / 说明 / 余量」，末枚「收 起」描边键 */
/* 浮层入场：遮罩 0.2s 淡入、卡片 0.22s 自下浮起 10px（App 版 .2s / .22s ease） */
Play.prototype.askT = function () {
  if (!this.askBorn) return 1;
  const t = (Date.now() - this.askBorn) / 220;
  if (t >= 1) return 1;
  if (t <= 0) return 0;
  return 1 - Math.pow(1 - t, 3);        /* easeOutCubic 近似 CSS 的 ease */
};

Play.prototype.drawSheet = function (ctx, W, H) {
  const b = this.askBox;
  const a = this.askT();
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(36,32,26,.34)';
  ctx.fillRect(0, 0, W, H);
  ctx.translate(0, (1 - a) * 10);

  /* 逐条对 .ocard / .ot / .osub / .olist / .orow / .oc / .oai / .oback：
     宽 min(84vw,340)、圆角 20、内边距 24/18/18 */
  const cw = Math.min(W * 0.84, 340);
  const padTop = 24, padX = 18, padBottom = 18;
  /* 行盒按浏览器的 line-height:normal 取 1.4（.ot/.orow/.oai 都未另设行高） */
  const LH = 1.4;
  const titleH = 19 * LH;                  /* .ot 19/700 字距 5 */
  const subH = 7 + 12 * LH;                /* .osub margin-top 7，12px 字距 1 */
  const rowH = 13 * 2 + 2 + 12 * LH + 4;   /* 内边距 13×2 + 边 1×2 + .oc 行盒 12×1.4 + 胶囊上下 2+2 */
  const rowGap = 9;
  const btnH = 12 * 2 + 2 + 14 * LH;       /* .cbtn2 内边距 12×2 + 边 1×2 + 14px 行盒 */
  const listTop = 16;                      /* .olist margin-top 16、gap 9 */
  const aiKeys = b.keys || [];
  const aiHeadH = 11 * LH;                 /* .oai-h 11px 行盒 */
  const aiCellH = 13 * LH + 4 + 11 * LH;   /* .oai-c 两行 13/11，gap 4 */
  const aiGap = 8;                         /* .oai-g margin-top 8 */
  const aiBodyH = aiKeys.length ? (12 + aiHeadH + aiGap + aiCellH) : 0;
  /* App 的 .oai margin-top 只有 5，虚线几乎贴着末行；同尺寸画到 Canvas 后
     这条 1px 虚线更实，5px 看着像粘在行底。取 14，与虚线下方 12 的留白相当，
     整卡上下才匀（行距 9 的两倍弱，不抢行间节奏） */
  const aiGapTop = aiKeys.length ? 14 : 0;
  const aiGapBottom = aiKeys.length ? 12 : 14;
  const actH = 40, actGap = 16;
  /* 存档区小标题：同 AI·余策 一套——上缘虚线 + 12 留白 + 11px 标题 + 8 到按钮 */
  const secPad = 12, secGap = 8;
  const actBlock = b.actions && b.actions.length ? (secPad + aiHeadH + secGap + actH + actGap) : 0;
  const listH = b.menu.length * (rowH + rowGap) - rowGap;
  const ch = padTop + titleH + subH + listTop + listH
    + aiGapTop + aiBodyH + aiGapBottom + actBlock + btnH + padBottom;
  const cx = (W - cw) * 0.5;
  const cy = (H - ch) * 0.5;
  const innerW = cw - padX * 2;
  this.sheetRect = { x: cx, y: cy, w: cw, h: ch };   /* 命中：卡外空白收起，卡内不关 */

  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.24)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 20, T.card);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  /* 标题基线：盒顶 24 + 行内偏 18.2；正文 .ot 字距 5 */
  UI.drawSpacedText(ctx, b.title || '策 略', W * 0.5,
    cy + padTop + (titleH - 19) * 0.5 + 19 * 0.86, 5, 'center');

  ctx.font = T.sans(12, 400);
  ctx.fillStyle = T.ink2;
  /* .osub：margin-top 7、12px 字距 1 */
  UI.drawSpacedText(ctx, b.msg || '', W * 0.5,
    cy + padTop + titleH + 7 + (12 * 1.4 - 12) * 0.5 + 12 * 0.86, 1, 'center');

  this.menuRects = [];
  let my = cy + padTop + titleH + subH + listTop;
  for (let i = 0; i < b.menu.length; i++) {
    const it = b.menu[i];
    const r = { x: cx + padX, y: my, w: innerW, h: rowH };
    this.menuRects.push(r);

    const usable = it.on !== false;
    /* App 版 `.orow:active{transform:scale(.982)}`，绕行心微缩 */
    UI.press.around(ctx, 'orow:' + i, r.x + r.w * 0.5, r.y + r.h * 0.5, 0.982, function () {
    ctx.save();
    if (!usable) ctx.globalAlpha = 0.42;
    UI.fillRoundRect(ctx, r.x, r.y, r.w, r.h, 14, T.paper);
    UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 14, T.line, 1);

    ctx.textAlign = 'left';
    ctx.font = T.serif(16, 700);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, it.text, r.x + 15, r.y + rowH * 0.5 + 6, 3, 'left');

    const nameW = UI.measureSpaced(ctx, it.text, 3);
    /* 右侧余量：.oc 胶囊（min-width 46、圆角 99、朱边浅朱底、padding 2/8） */
    let edge = r.x + r.w - 15;
    if (it.extra) {
      ctx.font = T.serif(12, 400);
      const tw = UI.measureSpaced(ctx, it.extra, 0);
      const pw = Math.max(46, tw + 16), ph = 12 * LH + 4;
      const px = edge - pw, py = r.y + (rowH - ph) * 0.5;
      UI.fillRoundRect(ctx, px, py, pw, ph, 99, T.accentSoft);
      UI.strokeRoundRect(ctx, px, py, pw, ph, 99, T.accentLine, 1);
      ctx.fillStyle = T.accent;
      ctx.textAlign = 'center';
      /* App 版 .oc 未设 letter-spacing（默认 0）：「余 3 · 候 27 秒」中间的
         空格与间隔点本身已有留白，再加字距会把点两侧撑得很空 */
      UI.drawSpacedText(ctx, it.extra, px + pw * 0.5, py + ph * 0.5 + 5, 0, 'center');
      edge = px - 12;
    }
    /* 说明：.od1 margin-left auto，贴右并省略；左侧与名称之间留 12 */
    if (it.desc) {
      ctx.font = T.sans(12, 400);
      ctx.fillStyle = T.ink2;
      const avail = edge - (r.x + 15 + nameW + 12);
      let d = it.desc;
      if (avail > 0) {
        if (UI.measureSpaced(ctx, d, 0.5) > avail) {
          while (d.length > 1 && UI.measureSpaced(ctx, d + '…', 0.5) > avail) d = d.slice(0, -1);
          d += '…';
        }
        ctx.textAlign = 'right';
        UI.drawSpacedText(ctx, d, edge, r.y + rowH * 0.5 + 5, 0.5, 'right');
      }
    }
    ctx.restore();
    });
    my += rowH + rowGap;
  }

  const listBottom = my - rowGap;
  const btnY = cy + ch - padBottom - btnH;

  /* 对手余策：对自 .oai（margin-top 5、上缘虚线、标题 11px 字距 3、
     两侧 18×1 朱线，三列无底卡） */
  if (aiKeys.length) {
    const aiTop = listBottom + aiGapTop;
    ctx.save();
    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1;
    /* 实测 Chrome 的 1px dashed：实 3px、空 1.5px（此前 3/3 空太大，看着像点线） */
    ctx.setLineDash([3, 1.5]);
    ctx.beginPath();
    ctx.moveTo(cx + padX, aiTop + 0.5);
    ctx.lineTo(cx + padX + innerW, aiTop + 0.5);
    ctx.stroke();
    ctx.restore();

    const headBase = aiTop + 12 + (aiHeadH - 11) * 0.5 + 11 * 0.86;
    ctx.textAlign = 'center';
    ctx.font = T.serif(11, 400);
    ctx.fillStyle = T.ink2;
    /* App 版写法是「AI·余策」加 3px 字距，字间本无空格；照抄，别再补空 */
    const label = 'AI·余策';
    const lw = UI.measureSpaced(ctx, label, 3);
    UI.drawSpacedText(ctx, label, cx + cw * 0.5, headBase, 3, 'center');
    const dashY = headBase - 11 * 0.32;
    const dx = lw * 0.5 + 8;
    ctx.strokeStyle = T.accentLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + cw * 0.5 - dx - 18, dashY);
    ctx.lineTo(cx + cw * 0.5 - dx, dashY);
    ctx.moveTo(cx + cw * 0.5 + dx, dashY);
    ctx.lineTo(cx + cw * 0.5 + dx + 18, dashY);
    ctx.stroke();

    const cellW = (innerW - aiGap * (aiKeys.length - 1)) / aiKeys.length;
    const cellY = aiTop + 12 + aiHeadH + aiGap;
    for (let i = 0; i < aiKeys.length; i++) {
      const k = aiKeys[i];
      const def = OFFER_DEFS.filter(function (d) { return d.k === k; })[0] || { n: k };
      const x = cx + padX + i * (cellW + aiGap);
      ctx.textAlign = 'center';
      ctx.font = T.serif(13, 700);
      ctx.fillStyle = T.ink;
      UI.drawSpacedText(ctx, def.n, x + cellW * 0.5, cellY + 13.8, 2, 'center');
      ctx.font = T.sans(11, 400);
      ctx.fillStyle = T.ink2;
      UI.drawSpacedText(ctx, '余 ' + Math.max(0, this.aiOfferLeft[k] | 0),
        x + cellW * 0.5, cellY + 33.9, 0.5, 'center');
    }
    ctx.textAlign = 'left';
  }

  /* 存档两键：当前存档（竹青）/ 读取存档（赭金），等宽并排压在「收起」之上 */
  this.menuActions = [];
  if (b.actions && b.actions.length) {
    const gap = 10;
    const bw = (innerW - gap * (b.actions.length - 1)) / b.actions.length;
    const ay = btnY - actGap - actH;
    /* 存档区标题：上缘虚线 + 11px 字距 3 的「存 档」+ 两侧 18px 朱线。
       虚线画在区顶（secTop），朱线画在字腰；不可把整条虚线画在字腰上，否则会压住标题 */
    const secTop = ay - secGap - aiHeadH - secPad;
    const headBase2 = secTop + secPad + (aiHeadH - 11) * 0.5 + 11 * 0.86;
    const dashY2 = headBase2 - 11 * 0.32;
    ctx.save();
    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 1.5]);
    ctx.beginPath();
    ctx.moveTo(cx + padX, secTop + 0.5);
    ctx.lineTo(cx + padX + innerW, secTop + 0.5);
    ctx.stroke();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.font = T.serif(11, 400);
    ctx.fillStyle = T.ink2;
    const secLabel = '存 档';
    const slw = UI.measureSpaced(ctx, secLabel, 3);
    UI.drawSpacedText(ctx, secLabel, cx + cw * 0.5, headBase2, 3, 'center');
    const sdx = slw * 0.5 + 8;
    ctx.strokeStyle = T.accentLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + cw * 0.5 - sdx - 18, dashY2);
    ctx.lineTo(cx + cw * 0.5 - sdx, dashY2);
    ctx.moveTo(cx + cw * 0.5 + sdx, dashY2);
    ctx.lineTo(cx + cw * 0.5 + sdx + 18, dashY2);
    ctx.stroke();
    ctx.textAlign = 'left';
    for (let i = 0; i < b.actions.length; i++) {
      const it = b.actions[i];
      const ax = cx + padX + i * (bw + gap);
      const usable = it.on !== false;
      const saveTone = it.k === 'save';
      ctx.save();
      if (!usable) ctx.globalAlpha = 0.34;
      UI.fillRoundRect(ctx, ax, ay, bw, actH, 13, saveTone ? T.jadeSoft : T.goldTint);
      UI.strokeRoundRect(ctx, ax, ay, bw, actH, 13, saveTone ? T.jadeLine : T.goldLine, 1);
      ctx.textAlign = 'center';
      ctx.font = T.serif(12.5, 400);
      ctx.fillStyle = saveTone ? T.jade : T.gold;
      UI.drawSpacedText(ctx, it.text, ax + bw * 0.5, ay + 24, 2, 'center');
      ctx.textAlign = 'left';
      ctx.restore();
      if (usable) this.menuActions.push({ k: it.k, x: ax, y: ay, w: bw, h: actH });
    }
  }

  /* .oback：margin-top 12，.cbtn2 ghost（透明底、灰字、线边） */
  this.menuCancel = { x: cx + padX, y: btnY, w: innerW, h: btnH };
  UI.strokeRoundRect(ctx, this.menuCancel.x, btnY, innerW, btnH, 13, T.line, 1);
  ctx.textAlign = 'center';
  ctx.font = T.sans(14, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, b.cancelText || '收 起', cx + cw * 0.5, btnY + 27, 2, 'center');
  ctx.textAlign = 'left';
  ctx.restore();          /* 对应 drawSheet 开头的 save（入场淡入/上浮） */
};

/* 二次确认浮层：对自 App 版 .ccard / .ct / .cs / .cbtns / .cbtn2
   宽 min(86vw,332)，圆角 22，内边距 26/22/22；
   取消在左、确认在右；默认「取消」实心竹青（防误触），okPrimary 时反转 */
Play.prototype.drawAsk = function (ctx, W, H) {
  const b = this.askBox;
  const a = this.askT();
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = T.overlay;
  ctx.fillRect(0, 0, W, H);
  ctx.translate(0, (1 - a) * 10);

  const cw = Math.min(W * 0.86, 332);
  const padX = 22, padTop = 26, padBottom = 22;
  const innerW = cw - padX * 2;

  ctx.font = T.serif(12.5, 400);
  const msgLines = wrapLines(ctx, b.msg || '', innerW);
  const msgH = msgLines.length * 12.5 * 1.95;
  const titleH = 19 * 1.4;
  const btnH = 44;

  const ch = padTop + titleH + 10 + msgH + 22 + btnH + padBottom;

  const cx = (W - cw) * 0.5;
  const cy = (H - ch) * 0.5;

  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.22)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();

  ctx.textAlign = 'center';

  /* 标题 */
  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  let y = cy + padTop + titleH * 0.5 + 6;
  UI.drawSpacedText(ctx, b.title || '请确认', W * 0.5, y, 1.5, 'center');

  /* 正文 */
  y = cy + padTop + titleH + 10;
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  for (let i = 0; i < msgLines.length; i++) {
    y += 12.5 * 1.95 * 0.72;
    UI.drawSpacedText(ctx, msgLines[i], W * 0.5, y, 0.5, 'center');
    y += 12.5 * 1.95 * 0.28;
  }

  const btnY = cy + ch - padBottom - btnH;
  const bw = (innerW - 10) * 0.5;
  const lx = cx + padX;
  const rx = cx + padX + bw + 10;

  const single = (b.cancelText === null);
  /* 默认取消为主色，防误触；b.primary 或单键时确认为主色 */
  const okPrimary = !!b.primary || single;
  this.askNo = { x: lx, y: btnY, w: bw, h: btnH };
  this.askOk = { x: rx, y: btnY, w: bw, h: btnH };

  if (!single) {
    if (okPrimary) {
      UI.strokeRoundRect(ctx, lx, btnY, bw, btnH, 13, T.line, 1);
      ctx.fillStyle = T.ink2;
    } else {
      UI.fillRoundRect(ctx, lx, btnY, bw, btnH, 13, T.jade);
      ctx.fillStyle = T.jadeInk;
    }
    ctx.font = T.sans(14, 400);
    UI.drawSpacedText(ctx, b.cancelText || '取消', lx + bw * 0.5, btnY + 28, 2, 'center');
  }

  if (okPrimary || single) {
    const ox = single ? lx : rx;
    const ow = single ? innerW : bw;
    this.askOk = { x: ox, y: btnY, w: ow, h: btnH };
    UI.fillRoundRect(ctx, ox, btnY, ow, btnH, 13, b.danger ? T.accent : T.jade);
    ctx.font = T.sans(14, 400);
    ctx.fillStyle = b.danger ? T.card : T.jadeInk;
    UI.drawSpacedText(ctx, b.okText || '确定', ox + ow * 0.5, btnY + 28, 2, 'center');
  } else {
    UI.strokeRoundRect(ctx, rx, btnY, bw, btnH, 13, T.line, 1);
    ctx.font = T.sans(14, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, b.okText || '确定', rx + bw * 0.5, btnY + 28, 2, 'center');
  }
  ctx.textAlign = 'left';
  ctx.restore();          /* 对应 drawAsk 开头的 save */
};

/* 终局题句池：与 App 版一一对应，抽签在结算那刻定下，重绘不再变 */
const WIN_LINES = [
  '妙手连珠，恭喜破局。',
  '遇强更强，棋高一着。',
  '此局已定，执子如神。',
  '胜固欣然，此局称心。',
  '一着既定，满盘皆活。'
];
const LOSE_LINES = [
  '胜负常事，再弈可期。',
  '一着之差，非战之罪。',
  '棋差一着，气韵犹在。',
  '输赢一瞬，风骨长存。',
  '此局虽失，眼力已进。'
];
const DRAW_LINES = [
  '棋逢对手，将遇良才。',
  '两不相让，各得其所。',
  '平分秋色，再弈一局？'
];
function pickLine(arr) { return arr[(Math.random() * arr.length) | 0]; }

/* 结算浮层：对自 App 版 .rcard / .stamp / .rt / .rs / .rline / .rbtn
   印章 66×66 圆角 15，逆时针 4°；胜取朱砂实印、惜败取墨线、和局取玉线。
   三键依 App 版 DOM 顺序：返回大厅（纸底）/ 查看战局（淡金）/ 再来一局（朱红）。
   看过棋面之后，棋谱存档（最左）/ 重开（居中）/ 复盘回放（最右）才在棋面底部出现；
   围棋在重开之前多一枚形势。 */
Play.prototype.drawOver = function (ctx, W, H) {
  const o = this.over;
  ctx.fillStyle = T.overlay;
  ctx.fillRect(0, 0, W, H);

  const cw = Math.min(W * 0.78, 320);
  const padTop = 30, padX = 26, padBottom = 24;
  const stampD = 66;
  const titleH = 25 * 1.4;
  const btnH = 42;

  ctx.font = T.sans(13, 400);
  const subLines = wrapLines(ctx, o.sub || '', cw - padX * 2);
  const subH = Math.max(18, subLines.length * 13 * 1.6);

  ctx.font = T.serif(12.5, 400);
  const lineLines = wrapLines(ctx, o.line || '', cw - padX * 2);
  const lineH = 15 + 15 + lineLines.length * 12.5 * 1.85;

  const ch = padTop + stampD + 17 + titleH + 9 + subH + lineH + 22 + btnH + padBottom;
  const cx = (W - cw) * 0.5;
  const cy = (H - ch) * 0.5;

  /* 卡片：胜局多一圈金色描边 */
  /* 胜局卡片身后一圈金色辉光：2.6 秒淡入并停在半透明（同 App 版 .rcard.win::before） */
  if (o.result === 'win') {
    const gt = Math.max(0, (Date.now() - this.overBorn) / 1000 - 0.18);
    const gp = Math.min(1, gt / 2.6);
    if (gp > 0) {
      const ga = gp < 0.42 ? gp / 0.42 : (1 - (gp - 0.42) / 0.58 * 0.5);
      const gr = Math.max(cw, ch) * (0.55 + 0.45 * Math.min(1, gp / 0.42));
      const grd = ctx.createRadialGradient(W * 0.5, cy + ch * 0.5, 0, W * 0.5, cy + ch * 0.5, gr);
      grd.addColorStop(0, 'rgba(184,147,74,' + (0.17 * ga).toFixed(3) + ')');
      grd.addColorStop(0.62, 'rgba(184,147,74,0)');
      grd.addColorStop(1, 'rgba(184,147,74,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(W * 0.5 - gr, cy + ch * 0.5 - gr, gr * 2, gr * 2);
    }
  }
  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.22)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();
  if (o.result === 'win') UI.strokeRoundRect(ctx, cx, cy, cw, ch, 22, T.goldLine, 1);

  /* 印章：对 App 版 stampIn 0.52s 的缩放与转角曲线 ——
     量起手大一号（1.8、-11°），先收过头到 0.93，再略回弹 1.035，落定 1 与 -4°。 */
  const sx = W * 0.5;
  const scy = cy + padTop + stampD * 0.5;
  const txt = o.result === 'win' ? '胜' : (o.result === 'lose' ? '惜' : '和');

  const st = Math.max(0, Date.now() - this.overBorn - 50) / 520;   /* 0.05s 后起 */
  const SEG = [
    { t: 0.00, s: 1.8,  r: -11,  a: 0 },
    { t: 0.55, s: 0.93, r: -2.6, a: 1 },
    { t: 0.78, s: 1.035, r: -4.6, a: 1 },
    { t: 1.00, s: 1,    r: -4,   a: 1 }
  ];
  let stS = SEG[0].s, stR = SEG[0].r, stA = SEG[0].a;
  for (let i = 0; i < SEG.length - 1; i++) {
    const p0 = SEG[i], p1 = SEG[i + 1];
    if (st >= p0.t && st <= p1.t) {
      const u = (st - p0.t) / (p1.t - p0.t);
      stS = p0.s + (p1.s - p0.s) * u;
      stR = p0.r + (p1.r - p0.r) * u;
      stA = p0.a + (p1.a - p0.a) * u;
      break;
    }
    if (st > p1.t) { stS = p1.s; stR = p1.r; stA = p1.a; }
  }

  /* 光晕两圈：0.36s 起、各 1 秒，从 0.7 倍散到 1.95 倍并淡出 */
  const haloColor = o.result === 'win' ? T.seal : (o.result === 'lose' ? T.ink2 : T.jade);
  for (let k = 0; k < 2; k++) {
    const hp = (Date.now() - this.overBorn) / 1000 - (0.36 + k * 1.0);
    if (hp <= 0 || hp >= 1) continue;
    const hr = stampD * 0.5 * (0.7 + 1.25 * hp);
    ctx.save();
    ctx.globalAlpha = 0.55 * (1 - hp) * stA;
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, scy, hr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = stA;
  ctx.translate(sx, scy);
  ctx.rotate(stR * Math.PI / 180);
  ctx.scale(stS, stS);
  if (o.result === 'win') {
    ctx.shadowColor = T.accentGlow || 'rgba(176,58,46,.34)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 9;
    UI.fillRoundRect(ctx, -stampD * 0.5, -stampD * 0.5, stampD, stampD, 15, T.seal);
    ctx.shadowColor = 'transparent';
    UI.strokeRoundRect(ctx, -stampD * 0.5, -stampD * 0.5, stampD, stampD, 15, 'rgba(251,247,239,.62)', 1.5);
    ctx.fillStyle = T.sealInk;
  } else if (o.result === 'lose') {
    UI.strokeRoundRect(ctx, -stampD * 0.5, -stampD * 0.5, stampD, stampD, 15, T.inkLine, 1.7);
    ctx.fillStyle = T.ink2;
  } else {
    UI.strokeRoundRect(ctx, -stampD * 0.5, -stampD * 0.5, stampD, stampD, 15, T.jadeLine, 1.7);
    ctx.fillStyle = T.jade;
  }
  ctx.font = T.serif(31, 700);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(txt, 0, 1);
  ctx.textBaseline = 'alphabetic';
  ctx.restore();

  /* 标题与副题 */
  let y = cy + padTop + stampD + 17 + titleH * 0.5 + 6;
  ctx.font = T.serif(25, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, o.title || '', W * 0.5, y, 2, 'center');

  y = cy + padTop + stampD + 17 + titleH + 9 + 12;
  ctx.font = T.sans(13, 400);
  ctx.fillStyle = T.ink2;
  for (let i = 0; i < subLines.length; i++) {
    UI.drawSpacedText(ctx, subLines[i], W * 0.5, y + i * 13 * 1.6, 0.5, 'center');
  }

  /* 题句区：上有一条分隔线，字距 1.4、行高 1.85 */
  const lineTop = cy + padTop + stampD + 17 + titleH + 9 + subH;
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx + padX, lineTop + 15);
  ctx.lineTo(cx + cw - padX, lineTop + 15);
  ctx.stroke();

  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  for (let i = 0; i < lineLines.length; i++) {
    UI.drawSpacedText(ctx, lineLines[i], W * 0.5, lineTop + 30 + 12.5 * 0.88 + i * 12.5 * 1.85, 1.4, 'center');
  }

  /* 三键一行：返回大厅 / 查看战局 / 再来一局。
     「查看战局」收起卡片后，棋面底部才出现复盘回放、棋谱存档与重开（见 getBtns）。 */
  const btnY = cy + ch - padBottom - btnH;
  const bw = (cw - padX * 2 - 16) / 3;
  const lx = cx + padX;
  this.overHome = { x: lx, y: btnY, w: bw, h: btnH };
  this.overReview = { x: lx + bw + 8, y: btnY, w: bw, h: btnH };
  this.overAgain = { x: lx + (bw + 8) * 2, y: btnY, w: bw, h: btnH };

  ctx.font = T.serif(13, 400);

  UI.fillRoundRect(ctx, this.overHome.x, btnY, bw, btnH, 13, T.paper);
  UI.strokeRoundRect(ctx, this.overHome.x, btnY, bw, btnH, 13, T.line, 1);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '返回大厅', this.overHome.x + bw * 0.5, btnY + 27, 1, 'center');

  /* 查看战局：淡金，与 App 版 .rbtn.review 同色 */
  const revA = UI.press.amt('rbtn:review');
  UI.fillRoundRect(ctx, this.overReview.x, btnY, bw, btnH, 13, T.card2);
  if (revA > 0) {
    UI.fillRoundRect(ctx, this.overReview.x, btnY, bw, btnH, 13, 'rgba(0,0,0,' + (0.03 * revA).toFixed(4) + ')');
  }
  UI.strokeRoundRect(ctx, this.overReview.x, btnY, bw, btnH, 13, T.goldLine, 1);
  ctx.fillStyle = T.gold;
  UI.drawSpacedText(ctx, '查看战局', this.overReview.x + bw * 0.5, btnY + 27, 1, 'center');

  UI.fillRoundRect(ctx, this.overAgain.x, btnY, bw, btnH, 13, T.accent);
  ctx.fillStyle = T.sealInk;
  UI.drawSpacedText(ctx, '再来一局', this.overAgain.x + bw * 0.5, btnY + 27, 1, 'center');

  ctx.textAlign = 'left';
};

/* 形势判断卡：对自 App 版 .ga-card。标题 → 结论（谁领先 + 大数字 + 标签）
   → 目差条 → 双方目数 → 提子 → 贴目注释 → 确定。好=朱红、差=玉绿、均势=副墨。 */
Play.prototype.drawAnalysis = function (ctx, W, H) {
  const d = this.analysis || {};
  const cw = Math.min(W - 52, 330);
  const inner = cw - 44;
  const hasDiff = d.tone !== 'even';

  /* 先按内容量高，再整卡居中 */
  let y = 0;
  y += 24;
  const titleTop = y; y += 19;
  y += 12;
  const subTop = y; y += 11.5;
  y += 14;
  const ruleY = y; y += 1;
  y += 16;
  const whoTop = y; y += 15;
  let diffTop = 0;
  if (hasDiff) { y += 8; diffTop = y; y += 44; }
  y += 8;
  const tagTop = y; y += 21;
  y += 18;
  const barY = y; y += 9;
  y += 7;
  const labelTop = y; y += 12;
  y += 12;
  const capTop = y; y += 12.5;
  y += 12;
  const noteTop = y; y += 10.5;
  y += 18;
  const okTop = y; y += 42;
  const ch = y + 20;

  const cx = (W - cw) * 0.5;
  const cy = (H - ch) * 0.5;
  const toneColor = d.tone === 'even' ? T.ink2 : T.accent;

  ctx.fillStyle = 'rgba(43,41,36,.36)';
  ctx.fillRect(0, 0, W, H);
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);

  ctx.font = T.serif(19, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '形 势 判 断', cx + cw * 0.5, cy + P.baseline(titleTop, 19), 5, 'center');

  ctx.font = T.serif(11.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '第 ' + (d.n | 0) + ' 手 · 你执' + (d.side || '黑'),
    cx + cw * 0.5, cy + P.baseline(subTop, 11.5), 1.5, 'center');

  ctx.strokeStyle = T.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx + cw * 0.5 - 17, cy + ruleY);
  ctx.lineTo(cx + cw * 0.5 + 17, cy + ruleY);
  ctx.stroke();

  ctx.font = T.serif(15, 400);
  ctx.fillStyle = toneColor;
  UI.drawSpacedText(ctx, d.who || '', cx + cw * 0.5, cy + P.baseline(whoTop, 15), 3, 'center');

  if (hasDiff) {
    const diffTxt = String(d.diff == null ? '' : d.diff);
    ctx.font = T.serif(44, 700);
    const dw = UI.measureSpaced(ctx, diffTxt, 1);
    ctx.font = T.serif(15, 400);
    const uw = UI.measureSpaced(ctx, '目', 0);
    const dx = cx + cw * 0.5 - (dw + 5 + uw) * 0.5;
    ctx.font = T.serif(44, 700);
    ctx.fillStyle = toneColor;
    UI.drawSpacedText(ctx, diffTxt, dx, cy + P.baseline(diffTop, 44), 1, 'left');
    ctx.font = T.serif(15, 400);
    ctx.fillStyle = T.ink2;
    UI.drawSpacedText(ctx, '目', dx + dw + 5, cy + P.baseline(diffTop + 44 - 15, 15), 0, 'left');
  }

  /* 优劣势标签 */
  ctx.font = T.serif(11.5, 400);
  const tw = UI.measureSpaced(ctx, d.tag || '', 2) + 24;
  UI.fillRoundRect(ctx, cx + (cw - tw) * 0.5, cy + tagTop, tw, 21, 99,
    d.tone === 'even' ? T.paper : T.accentSoft);
  ctx.fillStyle = toneColor;
  UI.drawSpacedText(ctx, d.tag || '', cx + cw * 0.5, cy + P.baseline(tagTop, 11.5) + 3.5, 2, 'center');

  /* 目差条：领先方朱红、落后方玉绿、均势副墨 */
  const pct = Math.max(0, Math.min(100, d.mePct == null ? 50 : d.mePct));
  const bx = cx + 22;
  roundPath(ctx, bx, cy + barY, inner, 9, 9);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = T.paper;
  ctx.fillRect(bx, cy + barY, inner, 9);
  ctx.fillStyle = barColorOf(d.meCls);
  ctx.fillRect(bx, cy + barY, inner * pct / 100, 9);
  ctx.fillStyle = barColorOf(d.aiCls);
  ctx.fillRect(bx + inner * pct / 100, cy + barY, inner * (1 - pct / 100), 9);
  ctx.restore();

  ctx.font = T.serif(12, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '你 ' + (d.my || '—') + ' 目', bx, cy + P.baseline(labelTop, 12), 0.5, 'left');
  ctx.fillStyle = T.ink2;
  const aiTxt = '对手 ' + (d.ai || '—') + ' 目';
  const aiW = UI.measureSpaced(ctx, aiTxt, 0.5);
  UI.drawSpacedText(ctx, aiTxt, bx + inner - aiW, cy + P.baseline(labelTop, 12), 0.5, 'left');

  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '提子 · 你 ' + (d.capMe | 0) + ' 子 / 对手 ' + (d.capAI | 0) + ' 子',
    cx + cw * 0.5, cy + P.baseline(capTop, 12.5), 1, 'center');

  ctx.font = T.sans(10.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '含贴目 ' + d.komi + ' 目 · 终局以数子为准',
    cx + cw * 0.5, cy + P.baseline(noteTop, 10.5), 0.5, 'center');

  UI.fillRoundRect(ctx, bx, cy + okTop, inner, 42, 13, T.jade);
  ctx.font = T.sans(14, 400);
  ctx.fillStyle = T.jadeInk;
  UI.drawSpacedText(ctx, '确 定', cx + cw * 0.5, cy + okTop + 27, 3, 'center');

  this.analysisOk = { x: bx, y: cy + okTop, w: inner, h: 42 };
};

function barColorOf(cls) {
  return cls === 'red' ? T.accent : (cls === 'green' ? T.jade : T.ink2);
}

function roundPath(ctx, x, y, w, h, r) {
  r = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* 按宽度折行，返回行数组（供先量后画） */
const NO_LINE_START = '，。、；：！？）」』】》〉…—·,.!?;:)]}';
function wrapLines(ctx, text, maxW) {
  const out = [];
  const src = String(text == null ? '' : text).split('\n');
  for (let n = 0; n < src.length; n++) {
    const chars = Array.from(src[n]);
    let line = '';
    for (let i = 0; i < chars.length; i++) {
      const t = line + chars[i];
      if (ctx.measureText(t).width > maxW && line) {
        /* 避头点：标点不另起一行，跟着上一行悬挂（同浏览器 CJK 折行） */
        if (NO_LINE_START.indexOf(chars[i]) >= 0) {
          out.push(t);
          line = '';
        } else {
          out.push(line);
          line = chars[i];
        }
      } else {
        line = t;
      }
    }
    out.push(line);
  }
  return out;
}

/* 按下命中：分层次序与 onTap 一致（浮层 > 结算卡 > 页头与落款 > 控条 > 棋盘）。
   只回报带 pk 的块；棋盘落子与路数胶囊不加按压态（App 版也没有 :active）。 */
Play.prototype.pressAt = function (x, y) {
  if (this.analysis) return null;   /* 形势卡：模态，不落按下态 */

  if (this.askBox) {
    if (this.askBox.menu) {
      const rows = this.menuRects || [];
      for (let i = 0; i < rows.length; i++) {
        if (inRect(x, y, rows[i])) return { pk: 'orow:' + i };
      }
    }
    return null;      /* 二次确认浮层：App 版 .cbtn2 无 :active，不缩 */
  }

  if (this.full) return null;   /* 存储已满：模态，不给按压态 */

  const hs = this.hits || [];
  if (this.over && !this.overClosed) {
    if (inRect(x, y, this.overReview)) return { pk: 'rbtn:review' };
    /* 结算卡铺满下半屏，但顶栏图标仍可点（同 onTap 的处置）；
       返回钮此时没有动作（App 版 #verdictOverlay 全屏拦截），不给按下态免得空响 */
    for (let i = 0; i < hs.length; i++) {
      const h = hs[i];
      if (!h.pk || h.type === 'back') continue;
      if (x < h.x || x > h.x + h.w || y < h.y || y > h.y + h.h) continue;
      return h;
    }
    return null;
  }

  for (let i = 0; i < hs.length; i++) {
    const h = hs[i];
    if (!h.pk) continue;
    if (x < h.x || x > h.x + h.w || y < h.y || y > h.y + h.h) continue;
    return h;
  }

  const L = this.L;
  if (L && L.btns) {
    for (let i = 0; i < L.btns.length; i++) {
      const b = L.btns[i];
      if (b.on && inRect(x, y, b)) return { pk: 'cbtn:' + b.id };
    }
  }
  return null;
};

Play.prototype.onTap = function (x, y) {
  const L = this.L;
  if (!L) return false;

  /* 读取存档是模态：压在所有浮层之上 */
  if (this.reader) return this.tapReader(x, y);

  /* 形势卡是模态：点「确定」或卡外都收起 */
  if (this.analysis) {
    this.analysis = null;
    this.app.invalidate();
    return true;
  }

  /* 二次确认 / 礼数菜单压在最上层：终局后仍可开礼数，故先于结算卡判定 */
  if (this.askBox) return this.tapAsk(x, y);

  /* 存储已满：删除走二次确认，确认后立刻重试刚才那次写入 */
  if (this.full) return this.tapFull(x, y);

  /* 结算卡优先；收起之后走正常入口，但棋面仍冻结（见末尾） */
  if (this.over && !this.overClosed) {
    if (inRect(x, y, this.overAgain)) {
      this.over = null;
      this.overClosed = false;
      this.recorded = false;      /* 新一局重新记账 */
      this.startedAt = Date.now();/* 用时也从头算 */
      this.replayId = '';         /* 上一局的棋谱 id 不再指给新局 */
      this.overPinned = false;
      this.resetOffers();
      this.engine.restart();
      this.saveNow();
      this.app.invalidate();
      return true;
    }
    if (inRect(x, y, this.overReview)) {
      /* 查看战局：收起卡片，棋面留着细看；底部换成复盘 / 存谱 / 重开 */
      this.overClosed = true;
      this.app.invalidate();
      return true;
    }
    if (inRect(x, y, this.overHome)) {
      this.over = null;
      this.app.home();
      return true;
    }
    const hs0 = this.hits || [];
    for (let i = 0; i < hs0.length; i++) {
      const h = hs0[i];
      if (x < h.x || x > h.x + h.w || y < h.y || y > h.y + h.h) continue;
      if (h.type === 'persona') { this.togglePersona(); return true; }
      if (h.type === 'snd') { Sound.toggleWith(this.app); this.app.invalidate(); return true; }
      if (h.type === 'offer') { this.openMore(); return true; }
      if (h.type === 'theme') { this.applyTheme(h.id); return true; }
    }
    return true;
  }

  /* 页头与落款区的命中：返回、音效、礼数、归返大厅、主题圆点 */
  const hits = this.hits || [];
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (x < h.x || x > h.x + h.w || y < h.y || y > h.y + h.h) continue;

    if (h.type === 'back') { this.askLeave(false); return true; }
    if (h.type === 'snd') {
      Sound.toggleWith(this.app);
      this.app.invalidate();
      return true;
    }
    if (h.type === 'offer') { this.openMore(); return true; }
    if (h.type === 'seg') {
      if (this.engine && this.engine.act) this.engine.act(h.id);
      this.saveNow();
      this.app.invalidate();
      return true;
    }
    if (h.type === 'theme') { this.applyTheme(h.id); return true; }
    if (h.type === 'home') { this.askLeave(true); return true; }
  }

  /* 控制条：按布局里记下的 id 分派 */
  for (let i = 0; i < L.btns.length; i++) {
    if (inRect(x, y, L.btns[i])) {
      this.onBtn(L.btns[i].id);
      return true;
    }
  }

  /* 终局后棋面冻结：顶栏与控制条仍可用，落子不再响应 */
  if (this.over) return true;

  /* 交给棋种处理棋盘内点击 */
  if (this.engine) {
    const r = this.engine.tap(x, y);
    if (r) this.dirty = true;
    return !!r;
  }
  return false;
};

/* 礼数 / 更多：棋种可自带菜单（围棋要放形势、路数、重开），否则用五棋通用的礼数三项 */
/* 礼数三项：文案与余量对自 App 版 OFFERS */
const OFFER_DEFS = [
  { k: 'resign', n: '认输', d: '自认此局已负' },
  { k: 'draw', n: '求和', d: '请对手应允和棋' },
  { k: 'surrender', n: '招降', d: '劝对手认输' }
];

Play.prototype.openMore = function () {
  /* 数棋中入口锁定：App 版把礼数钮直接置 disabled，点了毫无反馈，照抄静默 */
  if (this.offerLocked) return;
  const self = this;
  /* 同 App 版：五种棋一律三行（围棋也保留招降），不按棋种裁项 */
  const keys = OFFER_DEFS.map(function (d) { return d.k; });
  const menu = OFFER_DEFS.map(function (def) {
    const left = self.offerLeft[def.k];
    const wait = self.offerWait(def.k);
    const usable = !self.over && left > 0 && wait <= 0;
    return {
      text: def.n, desc: def.d, k: def.k,
      extra: '余 ' + left + (wait > 0 && !self.over && left > 0 ? ' · 候 ' + wait + ' 秒' : ''),
      on: usable,
      fn: function () { self.doOffer(def.k); }
    };
  });
  /* 访客不留存档：整块存档区不出现，弹窗高度随之收掉 */
  let uid = 'guest';
  try { uid = Store.active() || 'guest'; } catch (e) { uid = 'guest'; }
  const canArchive = uid !== 'guest';
  this.askBox = {
    title: '策 略', msg: '每局最多三次 · 由对手定夺', menu: menu, keys: keys, cancelText: '收 起',
    /* 礼数之下两枚存档键：终局后「当前存档」置灰，「读取存档」仍可翻旧档；访客两键都不给 */
    actions: canArchive ? [
      { k: 'save', text: '当 前 存 档', on: !this.over },
      { k: 'load', text: '读 取 存 档', on: true }
    ] : []
  };
  this.startOfferTick();
  this.app.invalidate();
};

/* 浮层命中：竖排菜单 / 二次确认两态 */
Play.prototype.tapAsk = function (x, y) {
  const b = this.askBox;
  if (b.menu) {
    for (let i = 0; i < b.menu.length; i++) {
      if (inRect(x, y, this.menuRects && this.menuRects[i])) {
        const it = b.menu[i];
        /* 终局 / 余 0 / 冷却中：只刷新读数，不关窗、不动作（同 App 版 orow 的处置） */
        if (!it.on) { this.app.invalidate(); return true; }
        this.askBox = null;
        this.stopOfferTick();
        try { it.fn(); } catch (e) {}
        this.flushPendingAsk();
        this.app.invalidate();
        return true;
      }
    }
    if (this.menuActions && this.menuActions.length) {
      for (let i = 0; i < this.menuActions.length; i++) {
        if (inRect(x, y, this.menuActions[i])) {
          this._sheetAction(this.menuActions[i].k);
          return true;
        }
      }
    }
    if (inRect(x, y, this.menuCancel)) {
      this.askBox = null;
      this.stopOfferTick();
      this.flushPendingAsk();
      this.app.invalidate();
    } else if (this.sheetRect && !inRect(x, y, this.sheetRect)) {
      /* 点卡外空白：收起面板（同 App 版 courtesyOverlay 的遮罩点击），
         卡内空白处不关窗 —— 只有 .orow / #oClose 与遮罩本身有事件 */
      this.askBox = null;
      this.stopOfferTick();
      this.flushPendingAsk();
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
    try { if (b.onCancel) b.onCancel(); } catch (e) {}
    this.app.invalidate();
    return true;
  }
  return true;
};

/* 策略面板的两枚存档键：当前存档写下此刻，读取存档翻旧档 */
Play.prototype._sheetAction = function (k) {
  this.askBox = null;
  this.stopOfferTick();
  if (k === 'save') {
    this.saveManual();
  } else if (k === 'load') {
    this.reader = { tab: 'auto', page: 0, born: Date.now() };
  }
  this.app.invalidate();
};

Play.prototype.saveManual = function () {
  const uid = Store.active();
  if (!uid) { this.app.toast('访客不留存档'); return; }
  if (this.over || !this.engine || !this.engine.snapshot) return;
  const snap = {
    e: this.engine.snapshot(),
    lv: this.levelN,
    mv: this.engine.moves ? (this.engine.moves() | 0) : 0,
    o: { p: this.offerLeft, a: this.aiOfferLeft },
    m: { m: this.mood.m, s: this.mood.s, still: this.mood.still, play: this.mood.play },
    t: this.startedAt,
    ts: Date.now(),
    sbase: this.stepBase | 0,
    steps: this.steps.slice()
  };
  const r = Saves.addManual(uid, snap, { game: this.gameId, side: this.side, lv: this.levelN });
  if (r.ok) {
    this.app.toast('当前已存入手动存档 · ' + r.n + ' / ' + Saves.MAX_MANUAL);
    return;
  }
  this.app.toast(r.msg || '存档未成');
  /* 满 100、超配额或写盘异常：都开「存储已满」，删一册往往就能腾出位置 */
  const self = this;
  this.openFull('saves', 'manual', function () {
    const rr = Saves.addManual(uid, snap, { game: self.gameId, side: self.side, lv: self.levelN });
    self._fullIO = !rr.ok && rr.code === 'io';
    return rr.ok;
  });
};

Play.prototype.readerList = function () {
  const uid = Store.active();
  if (!uid) return [];
  return this.reader.tab === 'man' ? Saves.listManual(uid) : Saves.listAuto(uid);
};

/* 读取存档：与棋局页「存档中」同源，自动 / 手动两页，五条一页 */
Play.prototype.drawReader = function (ctx, W, H) {
  const self = this;
  const items = this.readerList();
  const pages = Math.max(1, Math.ceil(items.length / 5));
  if (this.reader.page > pages - 1) this.reader.page = pages - 1;
  const a = this.askT();
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(36,32,26,.34)';
  ctx.fillRect(0, 0, W, H);

  const cw = Math.min(W * 0.88, 340);
  const from = this.reader.page * 5;
  const rowCount = Math.min(5, Math.max(1, items.length - from));
  const ch = 101 + rowCount * 57 + 91;
  const cx = (W - cw) * 0.5;
  const cy = Math.max(58, (H - ch) * 0.5);
  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.24)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.font = T.serif(18, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '存 档', cx + cw * 0.5, cy + 38, 4, 'center');
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '选 一 局 续 弈', cx + cw * 0.5, cy + 60, 0.8, 'center');

  /* 自动 / 手动 */
  const tabs = [{ k: 'auto', t: '自 动' }, { k: 'man', t: '手 动' }];
  const tabY = cy + 86;
  this.readerRects = { tabs: [], rows: [] };
  let tx = cx + cw * 0.5 - 58;
  for (let i = 0; i < tabs.length; i++) {
    const on = this.reader.tab === tabs[i].k;
    ctx.font = T.serif(11.5, on ? 700 : 400);
    ctx.fillStyle = on ? T.ink : T.ink2;
    UI.drawSpacedText(ctx, tabs[i].t, tx + 28, tabY, 2, 'center');
    if (on) {
      ctx.fillStyle = T.gold;
      ctx.fillRect(tx + 8, tabY + 5, 40, 2);
    }
    this.readerRects.tabs.push({ k: tabs[i].k, x: tx, y: tabY - 14, w: 56, h: 26 });
    tx += 60;
  }

  const rowH = 52, gap = 5;
  let ry = cy + 101;
  const rows = items.slice(from, from + 5);
  for (let i = 0; i < rows.length; i++) {
    const it = rows[i];
    const meta = GAMES[it.game] || { name: '对局' };
    const sides = (GAMES[it.game] && GAMES[it.game].sides) || [];
    let sideName = '';
    for (let s = 0; s < sides.length; s++) if (sides[s].id === it.side) sideName = sides[s].name;
    const bar = this.reader.tab === 'man' ? '#5FB79A' : '#E8B54B';
    ctx.save();
    UI.fillRoundRect(ctx, cx + 16, ry, cw - 32, rowH, 11, '#FFFDF8');
    UI.strokeRoundRect(ctx, cx + 16, ry, cw - 32, rowH, 11, T.line, 1);
    UI.fillRoundRect(ctx, cx + 16, ry + 10, 3, rowH - 20, 1.5, bar);
    ctx.textAlign = 'left';
    ctx.font = T.kai(15, 400);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, meta.name, cx + 30, ry + 21, 1.5, 'left');
    /* 时间行单独画：按基线算，右侧让出「读取」胶囊 */
    ctx.textAlign = 'left';
    ctx.font = T.sans(9.5, 400);
    ctx.fillStyle = T.ink2;
    const line = sideName + ' · ' + (it.mv | 0) + ' 手 · ' + Rank.nameOf(it.lv) + '境 · ' + fmtDay(it.ts);
    let txt = line;
    while (txt.length > 4 && UI.measureSpaced(ctx, txt, 0) > cw - 32 - 20 - 54) txt = txt.slice(0, -1);
    UI.drawSpacedText(ctx, txt, cx + 30, ry + 38, 0, 'left');
    /* 右侧「读档」 */
    const pw = 40, ph = 22;
    const px = cx + cw - 16 - 12 - pw;
    UI.fillRoundRect(ctx, px, ry + (rowH - ph) * 0.5, pw, ph, 11, T.jadeSoft);
    UI.strokeRoundRect(ctx, px, ry + (rowH - ph) * 0.5, pw, ph, 11, T.jadeLine, 1);
    ctx.textAlign = 'center';
    ctx.font = T.serif(11, 400);
    ctx.fillStyle = T.jade;
    ctx.fillText('读档', px + pw * 0.5, ry + rowH * 0.5 + 4);
    ctx.textAlign = 'left';
    ctx.restore();
    this.readerRects.rows.push({ it: it, x: cx + 16, y: ry, w: cw - 32, h: rowH });
    ry += rowH + gap;
  }
  if (!rows.length) {
    ctx.font = T.sans(11, 400);
    ctx.fillStyle = T.ink2;
    ctx.globalAlpha = 0.7;
    UI.drawSpacedText(ctx, this.reader.tab === 'man' ? '尚无手动存档' : '尚无自动存档',
      cx + 30, ry + 20, 1, 'left');
    ctx.globalAlpha = 1;
  }

  /* 页脚：末行下沿 +10 起 24 高的分页行（基线在行中偏下），再 +10 接按钮 */
  const py = ry + 21;
  ctx.textAlign = 'center';
  ctx.font = T.serif(10.5, 400);
  ctx.fillStyle = T.ink2;
  const pageTxt = '共 ' + items.length + ' 局 · 第 ' + (this.reader.page + 1) + ' / ' + pages + ' 页';
  UI.drawSpacedText(ctx, pageTxt, cx + cw * 0.5, py, 0.6, 'center');
  /* 圆钮按文字实际宽度定位：左右各留 12px，圆心再比基线高 4（贴着字的视觉中线），
     这样窄屏和位数变化都不会顶到字 */
  const tw = UI.measureSpaced(ctx, pageTxt, 0.6);
  const rr = 12, gapP = 12;
  const pcx = cx + cw * 0.5 - tw * 0.5 - gapP - rr;
  const ncx = cx + cw * 0.5 + tw * 0.5 + gapP + rr;
  this.readerRects.prev = { x: pcx - rr, y: py - 4 - rr, w: rr * 2, h: rr * 2 };
  this.readerRects.next = { x: ncx - rr, y: py - 4 - rr, w: rr * 2, h: rr * 2 };
  const prevOn = this.reader.page > 0, nextOn = this.reader.page < pages - 1;
  this._readerArrow(ctx, this.readerRects.prev, -1, prevOn);
  this._readerArrow(ctx, this.readerRects.next, 1, nextOn);

  /* 取消：距卡片底部 14 */
  const by = cy + ch - 52;
  UI.strokeRoundRect(ctx, cx + 16, by, cw - 32, 38, 11, T.line, 1);
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx, '取 消', cx + cw * 0.5, by + 24, 3, 'center');
  this.readerRects.cancel = { x: cx + 16, y: by, w: cw - 32, h: 38 };
  this.readerRects.card = { x: cx, y: cy, w: cw, h: ch };
  ctx.textAlign = 'left';
  ctx.restore();
};

Play.prototype._readerArrow = function (ctx, r, dir, on) {
  ctx.save();
  if (!on) ctx.globalAlpha = 0.3;
  UI.strokeRoundRect(ctx, r.x, r.y, r.w, r.h, r.w * 0.5, T.line, 1);
  ctx.strokeStyle = T.gold;
  ctx.lineWidth = 1.4;
  const x = r.x + r.w * 0.5, y = r.y + r.h * 0.5;
  ctx.beginPath();
  /* 尖角落在 dir 的方向上：dir −1 朝左、+1 朝右 */
  ctx.moveTo(x - dir * 3, y - 4);
  ctx.lineTo(x + dir * 3, y);
  ctx.lineTo(x - dir * 3, y + 4);
  ctx.stroke();
  ctx.restore();
};

Play.prototype.tapReader = function (x, y) {
  const R = this.readerRects;
  if (!R) { this.reader = null; return true; }
  for (let i = 0; i < R.tabs.length; i++) {
    if (inRect(x, y, R.tabs[i])) {
      if (this.reader.tab !== R.tabs[i].k) {
        this.reader.tab = R.tabs[i].k;
        this.reader.page = 0;
      }
      this.app.invalidate();
      return true;
    }
  }
  for (let i = 0; i < R.rows.length; i++) {
    if (inRect(x, y, R.rows[i])) {
      this._loadSave(R.rows[i].it);
      return true;
    }
  }
  if (inRect(x, y, R.prev)) {
    if (this.reader.page > 0) this.reader.page--;
    this.app.invalidate();
    return true;
  }
  if (inRect(x, y, R.next)) {
    const n = Math.max(1, Math.ceil(this.readerList().length / 5));
    if (this.reader.page < n - 1) this.reader.page++;
    this.app.invalidate();
    return true;
  }
  if (inRect(x, y, R.cancel) || !inRect(x, y, R.card)) {
    this.reader = null;
    this.app.invalidate();
  }
  return true;
};

/* ---------- 存储已满 ----------
   自动 / 手动存档、终局棋谱、存谱写不下时开这一扇：
   与「读取存档」同几何，两页列表把「读档」换成朱红「删除」。
   删除走二次确认；确认后先把那一条删掉，再立刻重试刚才失败的写入。 */
Play.prototype.openFull = function (ctx, tab, retry, after) {
  if (this.full) return;      /* 已经开着：先让用户处理，不叠第二扇 */
  /* 子页键：man / auto / recent / pinned（外部传 manual 也收成 man） */
  let t = tab || (ctx === 'done' ? 'recent' : 'auto');
  if (t === 'manual') t = 'man';
  this.full = {
    ctx: ctx === 'done' ? 'done' : 'saves',
    tab: t,
    page: 0,
    retry: retry || null,
    after: after || null     /* 重试成功后才执行的后续动作（离开 / 读档） */
  };
  this.app.invalidate();
};

Play.prototype.fullTabs = function () {
  return (this.full && this.full.ctx === 'done')
    ? [{ k: 'recent', t: '最 近' }, { k: 'pinned', t: '存 谱' }]
    : [{ k: 'auto', t: '自 动' }, { k: 'man', t: '手 动' }];
};

Play.prototype.fullList = function () {
  const uid = Store.active();
  if (!uid || !this.full) return [];
  if (this.full.ctx === 'done') {
    return this.full.tab === 'pinned' ? Replay.pinned(uid) : Replay.recent(uid);
  }
  return this.full.tab === 'man' ? Saves.listManual(uid) : Saves.listAuto(uid);
};

Play.prototype.fullName = function (it) {
  const mod = GAMES[it.game];
  return (mod && mod.name) || '对局';
};

Play.prototype.fullSide = function (it) {
  if (it.sideName) return it.sideName;
  const mod = GAMES[it.game];
  const sides = (mod && mod.sides) || [];
  for (let i = 0; i < sides.length; i++) if (sides[i].id === it.side) return sides[i].name;
  return '';
};

Play.prototype.fullLine = function (it) {
  const sd = this.fullSide(it);
  if (this.full.ctx === 'saves') {
    return (sd ? sd + ' · ' : '') + (it.mv | 0) + ' 手 · ' +
      Rank.nameOf(it.lv) + '境 · ' + fmtDay(it.ts);
  }
  const at = this.full.tab === 'pinned' ? (it.pinTs || it.ts) : it.ts;
  const verdict = { win: '胜', draw: '和', lose: '负' }[it.res] || '—';
  return verdict + (sd ? ' · ' + sd : '') + ' · ' + (it.n | 0) + ' 手 · ' +
    Rank.nameOf(it.lv) + '境 · ' + fmtDay(at);
};

Play.prototype.drawFull = function (ctx, W, H) {
  const f = this.full;
  if (!f) return;
  const items = this.fullList();
  const pages = Math.max(1, Math.ceil(items.length / 5));
  if (f.page > pages - 1) f.page = pages - 1;

  const a = this.askT();
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(36,32,26,.34)';
  ctx.fillRect(0, 0, W, H);

  const cw = Math.min(W * 0.88, 340);
  const from = f.page * 5;
  const rowCount = Math.min(5, Math.max(1, items.length - from));
  const ch = 101 + rowCount * 57 + 91;
  const cx = (W - cw) * 0.5;
  const cy = Math.max(58, (H - ch) * 0.5);
  ctx.save();
  ctx.shadowColor = 'rgba(36,32,26,.24)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 14;
  UI.fillRoundRect(ctx, cx, cy, cw, ch, 22, T.card);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.font = T.serif(18, 700);
  ctx.fillStyle = T.ink;
  UI.drawSpacedText(ctx, '存 储 已 满', cx + cw * 0.5, cy + 38, 4, 'center');
  ctx.font = T.sans(11, 400);
  ctx.fillStyle = T.ink2;
  UI.drawSpacedText(ctx,
    f.ctx === 'done' ? '删 几 局 旧 谱 · 腾 出 位 置' : '删 几 局 旧 档 · 腾 出 位 置',
    cx + cw * 0.5, cy + 60, 0.8, 'center');

  /* 两个子页：存档触发是自动 / 手动，终局触发是最近 / 存谱 */
  const tabs = this.fullTabs();
  const tabY = cy + 86;
  this.fullRects = { tabs: [], rows: [], prev: null, next: null, cancel: null, card: null };
  let tx = cx + cw * 0.5 - 58;
  for (let i = 0; i < tabs.length; i++) {
    const on = f.tab === tabs[i].k;
    ctx.font = T.serif(11.5, on ? 700 : 400);
    ctx.fillStyle = on ? T.ink : T.ink2;
    UI.drawSpacedText(ctx, tabs[i].t, tx + 28, tabY, 2, 'center');
    if (on) {
      ctx.fillStyle = T.gold;
      ctx.fillRect(tx + 8, tabY + 5, 40, 2);
    }
    this.fullRects.tabs.push({ k: tabs[i].k, x: tx, y: tabY - 14, w: 56, h: 26 });
    tx += 60;
  }

  const rowH = 52, gap = 5;
  const bar = f.tab === 'man' ? '#5FB79A'
    : (f.tab === 'pinned' ? '#6FA9D6' : (f.ctx === 'done' ? '#E98F7A' : '#E8B54B'));
  let ry = cy + 101;
  const rows = items.slice(from, from + 5);
  for (let i = 0; i < rows.length; i++) {
    const it = rows[i];
    UI.fillRoundRect(ctx, cx + 16, ry, cw - 32, rowH, 11, '#FFFDF8');
    UI.strokeRoundRect(ctx, cx + 16, ry, cw - 32, rowH, 11, T.line, 1);
    UI.fillRoundRect(ctx, cx + 16, ry + 10, 3, rowH - 20, 1.5, bar);

    ctx.textAlign = 'left';
    ctx.font = T.kai(15, 400);
    ctx.fillStyle = T.ink;
    UI.drawSpacedText(ctx, this.fullName(it), cx + 30, ry + 21, 1.5, 'left');
    ctx.font = T.sans(9.5, 400);
    ctx.fillStyle = T.ink2;
    let txt = this.fullLine(it);
    while (txt.length > 4 && UI.measureSpaced(ctx, txt, 0) > cw - 32 - 20 - 54) txt = txt.slice(0, -1);
    UI.drawSpacedText(ctx, txt, cx + 30, ry + 38, 0, 'left');

    /* 右侧朱红「删除」：点它先问一句；重试期间整排置灰 */
    const pw = 40, ph = 22;
    const px = cx + cw - 16 - 12 - pw, py = ry + (rowH - ph) * 0.5;
    const gray = !!f.busy;
    UI.fillRoundRect(ctx, px, py, pw, ph, ph * 0.5, gray ? '#F4F1E9' : T.accentSoft);
    UI.strokeRoundRect(ctx, px, py, pw, ph, ph * 0.5, gray ? '#E2DBCB' : T.accentLine, 1);
    ctx.textAlign = 'center';
    ctx.font = T.serif(11, 400);
    ctx.fillStyle = gray ? '#B8B0A1' : T.accent;
    ctx.fillText('删除', px + pw * 0.5, py + ph * 0.5 + 4);
    ctx.textAlign = 'left';
    this.fullRects.rows.push({ it: it, x: px, y: py, w: pw, h: ph });
    ry += rowH + gap;
  }
  if (!rows.length) {
    const empty = f.ctx === 'done'
      ? (f.tab === 'pinned' ? '尚无存谱' : '尚无最近对局')
      : (f.tab === 'man' ? '尚无手动存档' : '尚无自动存档');
    ctx.font = T.sans(11, 400);
    ctx.fillStyle = T.ink2;
    ctx.globalAlpha = a * 0.7;
    UI.drawSpacedText(ctx, empty, cx + 30, ry + 20, 1, 'left');
    ctx.globalAlpha = a;
  }

  /* 页码：与存档弹窗同几何（末行下沿 +10 起，24 高） */
  const fy = ry + 21;
  ctx.textAlign = 'center';
  ctx.font = T.serif(10.5, 400);
  ctx.fillStyle = T.ink2;
  const pageTxt = '共 ' + items.length + ' 局 · 第 ' + (f.page + 1) + ' / ' + pages + ' 页';
  UI.drawSpacedText(ctx, pageTxt, cx + cw * 0.5, fy, 0.6, 'center');
  const tw = UI.measureSpaced(ctx, pageTxt, 0.6);
  const rr = 12, gp = 12;
  this.fullRects.prev = { x: cx + cw * 0.5 - tw * 0.5 - gp - rr * 2, y: fy - 4 - rr, w: rr * 2, h: rr * 2 };
  this.fullRects.next = { x: cx + cw * 0.5 + tw * 0.5 + gp, y: fy - 4 - rr, w: rr * 2, h: rr * 2 };
  this._readerArrow(ctx, this.fullRects.prev, -1, f.page > 0);
  this._readerArrow(ctx, this.fullRects.next, 1, f.page < pages - 1);

  /* 放弃存储：玉青细边 + 玉字（有颜色，不与朱红删除抢）；重试期间一并置灰 */
  const by = cy + ch - 52;
  const busy = !!f.busy;
  UI.strokeRoundRect(ctx, cx + 16, by, cw - 32, 38, 11, busy ? '#E2DBCB' : T.jadeLine, 1);
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = busy ? '#B8B0A1' : T.jade;
  UI.drawSpacedText(ctx, '放 弃 存 储', cx + cw * 0.5, by + 24, 3, 'center');
  this.fullRects.cancel = { x: cx + 16, y: by, w: cw - 32, h: 38 };
  this.fullRects.card = { x: cx, y: cy, w: cw, h: ch };
  ctx.textAlign = 'left';
  ctx.restore();
};

Play.prototype.tapFull = function (x, y) {
  const f = this.full;
  const R = this.fullRects;
  if (!f || !R) { this.full = null; return true; }
  if (f.busy) return true;      /* 删除后正在重试：删除键与放弃存储都置灰 */
  for (let i = 0; i < R.tabs.length; i++) {
    if (inRect(x, y, R.tabs[i])) {
      if (f.tab !== R.tabs[i].k) { f.tab = R.tabs[i].k; f.page = 0; }
      this.app.invalidate();
      return true;
    }
  }
  for (let i = 0; i < R.rows.length; i++) {
    if (inRect(x, y, R.rows[i])) {
      this._askFullDelete(R.rows[i].it, f.tab);
      return true;
    }
  }
  if (R.prev && inRect(x, y, R.prev)) {
    if (f.page > 0) f.page--;
    this.app.invalidate();
    return true;
  }
  if (R.next && inRect(x, y, R.next)) {
    const n = Math.max(1, Math.ceil(this.fullList().length / 5));
    if (f.page < n - 1) f.page++;
    this.app.invalidate();
    return true;
  }
  if (inRect(x, y, R.cancel) || !inRect(x, y, R.card)) {
    this._giveUpFull();
  }
  return true;
};

/* 放弃存储：不写这次档，提示一句后照常走应有的下一步（留在本页 / 离开 / 读档） */
Play.prototype._giveUpFull = function () {
  const f = this.full;
  if (!f || f.busy) return;
  this.full = null;
  this.app.toast('本局不存储');
  if (f.after) { try { f.after(); } catch (e) {} }
  this.app.invalidate();
};

/* 二次确认：与存档页同口径，只说从哪一页删 */
Play.prototype._askFullDelete = function (it, tab) {
  const self = this;
  const where = tab === 'auto' ? '自动存档'
    : (tab === 'man' ? '手动存档' : (tab === 'recent' ? '最近' : '存谱'));
  this.askBox = {
    title: '删 除 存 档',
    msg: this.fullLabel(it) + '将从' + where + '删除。',
    okText: '删 除',
    cancelText: '取 消',
    primary: true,
    danger: true,
    onOk: function () { self._doFullDelete(it, tab); }
  };
  this.app.invalidate();
};

Play.prototype.fullLabel = function (it) {
  const sd = this.fullSide(it);
  if (this.full && this.full.ctx === 'saves') {
    return '「' + this.fullName(it) + (sd ? ' · ' + sd : '') + ' · ' + (it.mv | 0) +
      ' 手 · ' + Rank.nameOf(it.lv) + '境」';
  }
  const verdict = { win: '胜', draw: '和', lose: '负' }[it.res] || '—';
  return '「' + this.fullName(it) + ' · ' + verdict + (sd ? ' · ' + sd : '') + ' · ' +
    (it.n | 0) + ' 手 · ' + Rank.nameOf(it.lv) + '境」';
};

/* 删一局 → 先报删除成功并置灰，再重试刚才失败的写入。
   成功：收窗、报存储成功、继续原本的下一步；失败：留窗、报空间仍不足。 */
Play.prototype._doFullDelete = function (it, tab) {
  const uid = Store.active();
  const f = this.full;
  if (!uid || !f || f.busy) return;
  if (tab === 'auto') Saves.clearAuto(uid, it.game, it.lv, it.side);
  else if (tab === 'man') Saves.removeManual(uid, it.id);
  else if (tab === 'recent') Replay.removeRecent(uid, it.id);
  else Replay.unpin(uid, it.id);

  f.busy = true;
  this.app.toast('删除成功');
  this.app.invalidate();
  const self = this;
  if (Play.FULL_RETRY_MS > 0) {
    setTimeout(function () { self._retryFull(); }, Play.FULL_RETRY_MS);
  } else {
    this._retryFull();
  }
};

Play.prototype._retryFull = function () {
  const f = this.full;
  if (!f) return;
  const ok = f.retry ? !!f.retry() : false;
  f.busy = false;
  if (ok) {
    this.full = null;
    this.app.toast('存储成功');
    /* 写成功后才做原本打算做的事：离开对局 / 打开另一册存档 */
    if (f.after) { try { f.after(); } catch (e) {} }
  } else {
    /* 删完仍写不进去：配额没腾够报空间不足，写盘异常另说 */
    this.app.toast(this._fullIO
      ? '存储写入失败 · 异常暂时不可写 · 请稍后重试'
      : '存储失败 · 空间仍不足');
  }
  this.app.invalidate();
};

/* 选一局：当前局先写进自动档（每手已写，这里再保一次），再载入所选 */
Play.prototype._loadSave = function (it) {
  if (!it) return;
  /* 列表只给摘要，正文到这里才按坐标读一次 */
  let uid = '';
  try { uid = Store.active() || ''; } catch (e) { uid = ''; }
  const snap = it.snap || (uid ? Saves.readAuto(uid, it.game, it.lv, it.side) : null) || it;
  const self = this;
  const go = function () {
    self.reader = null;
    self.askBox = null;
    self.app.openPlay(it.game, it.lv, it.side, { snap: snap, resume: true, replace: true });
  };
  /* 本局先落档；写不下就留在本页，删完重试成功再打开所选存档 */
  this.saveNow(go);
  if (this.full) this.reader = null;    /* 弹窗期间收起读档层，别抢点击 */
};

function fmtDay(ts) {
  const d = new Date(ts || 0);
  const p = function (n) { return n < 10 ? '0' + n : String(n); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

/* 按钮分派：more 由壳处理，其余交给棋种的 act，或落到通用四个动作 */
Play.prototype.onBtn = function (id) {
  const e = this.engine;
  if (!e) return;
  if (id === 'more') { this.openMore(); return; }

  /* 看过棋面的三个动作：先于棋种的 act 分派，免得被棋种按钮名吞掉 */
  if (id === 'endReplay') {
    const uid = Store.active();
    if (!uid || !this.replayId) { this.app.toast('访客不记棋谱'); return; }
    this.app.openReplay(uid, this.replayId);
    return;
  }
  if (id === 'endArchive') {
    const uid = Store.active();
    if (!uid || !this.replayId) { this.app.toast('访客不留存档'); return; }
    if (this.overPinned) return;
    const r = Replay.pin(uid, this.replayId);
    if (!r.ok) {
      this.app.toast(r.msg || '存谱未成');
      /* 满 100 局、超 1.4MB 或写盘异常：都开「存储已满」，删旧谱后重试 */
      const self = this;
      this.openFull('done', 'pinned', function () {
        const rr = Replay.pin(uid, self.replayId);
        self._fullIO = !rr.ok && rr.code === 'io';
        return rr.ok;
      });
      return;
    }
    this.overPinned = true;
    this.app.toast('棋谱已存档');
    this.app.invalidate();
    return;
  }
  if (id === 'endRestart') {
    if (this.thinking) { this.app.toast('AI 正在思考'); return; }
    const self = this;
    this.ctx.confirm('另开新局', '胜负已定枰已静 · 再开一局论高下', '重开', function () {
      self.over = null;
      self.overClosed = false;
      self.recorded = false;
      self.startedAt = Date.now();
      self.replayId = '';
      self.overPinned = false;
      self.resetOffers();
      self.engine.restart();
      self.saveNow();
    }, '取消');
    this.app.invalidate();
    return;
  }
  /* 围棋终局后的形势判断：仍走棋种的 analysis 动作 */
  if (id === 'endAnalysis') {
    if (e.act) e.act('analysis');
    return;
  }

  if (e.act) { e.act(id); return; }
  if (id === 'undo') { if (e.undo) e.undo(); return; }
  if (id === 'hint') { if (e.hint) e.hint(); return; }
  if (id === 'restart') {
    if (this.thinking) { this.app.toast('AI 正在思考'); return; }
    const self = this;
    this.ctx.confirm('另开新局', this.over ? '胜负已定枰已静 · 再开一局论高下' : '一局未终先敛子 · 此番重来可认真',
      '重开', function () {
        self.over = null;
        self.recorded = false;
        self.resetOffers();
        self.engine.restart();
        self.saveNow();
      }, '取消');
    this.app.invalidate();
  }
};

Play.prototype.doOffer = function (kind) {
  if (!this.engine || !this.engine.offer) return;
  if (this.over) return;
  const left = this.offerLeft[kind];
  if (!left) { this.app.toast('本局礼数已尽'); return; }
  const wait = this.offerWait(kind);
  if (wait > 0) { this.app.toast('稍候再议 · 还需 ' + wait + ' 秒'); return; }

  const r = this.engine.offer(kind);
  if (r === 'na') { this.app.invalidate(); return; }   /* 此刻不宜启齿（终局 / 非对局中），不计次数 */
  this.offerLeft[kind] = left - 1;
  this.offerLast[kind] = Date.now();
  const self = this;
  if (r === 'rejected') {
    /* 拒绝：先亮系统轻提示，稍停一拍再让对手开口，免得提示与台词叠在一起抢画面 */
    this.ctx.note(kind === 'draw' ? '对手不允 · 再战'
      : (kind === 'resign' ? '对手不受此降 · 续弈' : '对手不应 · 再战'), 1500);
    const qr = Persona.reply(kind, false);
    if (qr) setTimeout(function () { self.speak(qr); }, 1400);
  } else if (r === 'accepted') {
    /* 同意：先让对手应一句，再落终局（endOffer 已在 offer() 内弹结算） */
    const qa = Persona.reply(kind, true);
    if (qa) this.speak(qa);
  }
  /* 同 App 版 `if (!gameFinished) scheduleSave()`：这手礼数若直接议定终局，
     存档已随终局清掉，不能再把结束的局写回去 */
  if (!this.over) this.saveNow();
  this.app.invalidate();
};

/* 面板开着时每秒重算读数：余量与冷却秒数都要跟着走，
   不能只在打开那一刻算一次（同 App 版 offerTicker 每拍重渲染） */
Play.prototype.refreshOfferMenu = function () {
  const b = this.askBox;
  if (!b || !b.menu) return;
  for (let i = 0; i < b.menu.length; i++) {
    const it = b.menu[i];
    if (!it.k) continue;
    const left = this.offerLeft[it.k] | 0;
    const wait = this.offerWait(it.k);
    it.on = !this.over && left > 0 && wait <= 0;
    it.extra = '余 ' + left + (wait > 0 && !this.over && left > 0 ? ' · 候 ' + wait + ' 秒' : '');
  }
};

/* 礼数面板每秒刷新：冷却读数递减，归零后行自动恢复常态（同 App 版 offerTick） */
Play.prototype.stopOfferTick = function () {
  if (this.offerTick) { clearInterval(this.offerTick); this.offerTick = null; }
};
/* 礼数面板收起后，把挂起的那桩对手礼数补露出来：
   App 里确认层 z-index 60 低于礼数层 61，面板开着时窗被压在底下，收起才见 */
Play.prototype.flushPendingAsk = function () {
  const k = this.pendingAsk;
  if (!k) return;
  this.pendingAsk = null;
  if (this.over || this.askBox) return;
  this.aiAsk(k);
};
Play.prototype.startOfferTick = function () {
  const self = this;
  this.stopOfferTick();
  if (this.over) return;                      /* 终局后仅展示，不必刷新 */
  this.offerTick = setInterval(function () {
    if (!self.askBox || !self.askBox.menu) { self.stopOfferTick(); return; }
    /* 终局那拍也要先重算一遍再停：面板开着时落子终局，
       各行须当场置灰、抹掉「候 x 秒」（同 App 版先 refreshOffers 再 stopOfferTick） */
    self.refreshOfferMenu();
    self.app.invalidate();
    if (self.over) self.stopOfferTick();
  }, 1000);
};

/* 对手主动发起礼数：先开口，气泡展示完再弹窗，避免话与窗同屏抢画面。
   应下即结算；不允则回一句继续对局，不重弹。 */
Play.prototype.aiAsk = function (kind) {
  const self = this;
  const e = this.engine;
  if (!e || this.over || !e.endByAiOffer) return;
  if ((this.aiOfferLeft[kind] | 0) <= 0) return;
  if (this.offerWait(kind) > 0) return;
  this.aiOfferLeft[kind] -= 1;
  this.offerLast[kind] = Date.now();

  let s0 = 0;
  try { s0 = e.strength ? e.strength() : 0; } catch (err) { s0 = 0; }
  const said = Persona.press(kind, { s: s0 });
  if (said) this.speak(said);

  const delay = said ? this.holdOf(said) : 0;
  setTimeout(function () {
    if (self.over) return;
    const isDraw = kind === 'draw';
    const isResign = kind === 'resign';
    self.askBox = {
      title: isResign ? '对 手 认 输' : (isDraw ? '对 手 求 和' : '对 手 招 降'),
      msg: isResign ? '对手自认此局已负 · 是否纳降？'
        : (isDraw ? '对手提议此局作和 · 是否应允？' : '对手劝你认输 · 是否应下？'),
      okText: isResign ? '纳 降' : (isDraw ? '允和' : '认负'),
      cancelText: isResign ? '再 战' : (isDraw ? '再战' : '不降'),
      onOk: function () { self.afterReply(kind, true); },
      onCancel: function () { self.afterReply(kind, false); }
    };
    self.app.invalidate();
  }, delay);
};

/* 玩家应对后的收尾：先回一句，展示完再走裁判（应下才结算） */
Play.prototype.afterReply = function (kind, accepted) {
  const self = this;
  const q = Persona.reply(kind, accepted);
  if (q) this.speak(q);
  const d = q ? this.holdOf(q) : 0;
  setTimeout(function () {
    if (!accepted || self.over) return;
    try { if (self.engine && self.engine.endByAiOffer) self.engine.endByAiOffer(kind); } catch (e) {}
    self.app.invalidate();
  }, d);
};

/* 离开对局：未终了先问一句，已终局直接走；数棋中禁足（同 App 版 askLeave）。
   访客不留存档，文案与之不同。 */
Play.prototype.leaveMsg = function () {
  let uid = '';
  try { uid = Store.active(); } catch (e) { uid = ''; }
  return uid ? '此局尚未终了 · 离去可自续弈处接着再下。'
    : '此局尚未终了 · 访客不留存档，离去即弃。';
};
Play.prototype.askLeave = function (toHome) {
  const self = this;
  if (this.leaveLocked) {
    this.app.toast(this.leaveLockMsg || '正在数棋 · 请先完成数子。');
    return;
  }
  if (this.over) { if (toHome) this.app.home(); else this.app.back(); return; }
  this.askBox = {
    title: '离开对局',
    msg: (toHome ? '归返大厅？' : '') + this.leaveMsg(),
    okText: '离开',
    cancelText: '取消',
    onOk: function () {
      /* 留档，回来可选续弈；写不下就先留在本页，删完重试成功再离开 */
      self.saveNow(function () {
        if (toHome) self.app.home(); else self.app.back();
      });
    }
  };
  this.app.invalidate();
};

/* 出栈时收尾：拆掉引擎里的定时器与思考态，避免离开后仍在跑 */
Play.prototype.destroy = function () {
  if (this.sayTicker) { clearInterval(this.sayTicker); this.sayTicker = null; }
  if (this.sayTimer) { clearTimeout(this.sayTimer); this.sayTimer = null; }
  this.pendingAsk = null;
  this.stopOfferTick();
  this.thinkStop();
  this.waitStop();
  try { Persona.detach(); } catch (e) {}
  try {
    if (this.engine && this.engine.destroy) this.engine.destroy();
  } catch (e) {}
};

/* ---------- 对手台词 ----------
   App 版由 shell.js 的 say() 驱动：截断 25 字、按字数算 1.9~4.3 秒、到点收声。
   气泡外形对自 #persona：圆角胶囊 + 一支从底缘甩向 AI 名的尾巴，单行不折。 */
const SAY_MAX = 25;
const SAY_MS_MIN = 1900;
const SAY_MS_MAX = 4300;
const SAY_HOLD_MAX = 2400;         /* 台词后接弹窗/裁判的最长等待：观感上不拖节奏 */
const SAY_H = 12.5 * 1.4 + 4;      /* padding 2/2 + 行盒 17.5 */
const SAY_FADE = 240;

Play.prototype.speak = function (text) {
  if (!text || !Persona.isOn()) return;
  let t = String(text);
  if (t.length > SAY_MAX) t = t.slice(0, SAY_MAX) + '…';
  const n = Math.min(t.length, SAY_MAX);
  const dur = SAY_MS_MIN + (SAY_MS_MAX - SAY_MS_MIN) * (n / SAY_MAX);
  this.say = { text: t, born: Date.now(), dur: dur };
  this.app.invalidate();
};

/* 台词作「前置铺垫」时的等待：读完大半即可推进，不让人干等满 4 秒（同 App 版 personaHold） */
Play.prototype.holdOf = function (text) {
  const n = Math.min(String(text == null ? '' : text).length, SAY_MAX);
  const dur = SAY_MS_MIN + (SAY_MS_MAX - SAY_MS_MIN) * (n / SAY_MAX);
  return Math.min(dur, SAY_HOLD_MAX);
};

/* 三十秒一拍：先由对手评估是否主动发起礼数，无礼数可提才轮到闲话。
   闲话优先级：拐点 > 关键点 > 平淡 > 情绪 > 随机，一次只开一句。
   与 App 版 shell.js 的 offerTicker 同序、同冷却。 */
Play.prototype.startTicker = function () {
  const self = this;
  if (this.sayTicker) clearInterval(this.sayTicker);
  this.sayTicker = setInterval(function () {
    /* 终局、或已有一桩礼数挂起在等：本拍不评估 */
    if (self.over || self.pendingAsk) return;
    /* 确认类浮层开着就让开一拍；礼数面板开着不影响评估（App 只认确认框），
       评估出的礼数先挂起，等面板收起再露窗（App 里那扇窗压在礼数层底下） */
    if (self.askBox && !self.askBox.menu) return;
    const e = self.engine;
    let s0 = 0, mv = 0;
    try { s0 = e && e.strength ? e.strength() : 0; } catch (err) { s0 = 0; }
    try { mv = e && e.moves ? e.moves() : 0; } catch (err) { mv = 0; }

    /* ① 对手主动认输 / 求和 / 招降：发起即弹窗，本拍不再说闲话 */
    let ask = null;
    try {
      ask = Respond.tick({
        strength: s0, moves: mv, level: self.levelN, st: self.mood,
        left: self.aiOfferLeft,
        cool: {
          resign: self.offerWait('resign') > 0,
          draw: self.offerWait('draw') > 0,
          surrender: self.offerWait('surrender') > 0
        }
      });
    } catch (err) { ask = null; }
    if (ask) {
      self.lastStrengthSeen = s0;
      if (self.askBox) { self.pendingAsk = ask; return; }   /* 面板开着：先挂起 */
      self.aiAsk(ask);
      return;
    }

    const now = Date.now();
    let said = null;
    if (self.lastStrengthSeen !== null && Math.abs(s0 - self.lastStrengthSeen) >= 0.25
      && now - self.lastTurnAt >= 60000) {
      self.lastTurnAt = now;
      said = Persona.turn({ s: s0, moves: mv });
    }
    if (!said && !self.keySaid && Math.abs(s0) >= 0.72) {
      const k = Persona.key({ s: s0, moves: mv });
      if (k) { self.keySaid = true; said = k; }
    }
    if (!said && (self.mood.still | 0) >= 4 && now - self.lastFlatAt >= 90000) {
      self.lastFlatAt = now;
      said = Persona.flat({ s: s0, moves: mv });
    }
    if (!said) said = Persona.drift({ s: s0, moves: mv });
    if (!said && Math.random() < 0.18) said = Persona.random({ s: s0, moves: mv });
    if (said) self.speak(said);
    self.lastStrengthSeen = s0;
  }, 30000);
};

/* 页面里的真人化开关：与三页页头同文案；打开后稍待一拍招呼一声 */
/* 换肤：与 App 版 applyTheme 同口径 —— 换完报一句 note，1.3 秒收；
   对局中也换，棋种按新色值重绘盘面由下次 invalidate 自然完成 */
Play.prototype.applyTheme = function (id) {
  if (!T.set(id)) return;
  this.app.toast(T.note, 1300);
  this.app.invalidate();
};

Play.prototype.togglePersona = function () {
  const on = P.togglePersona(this.app);
  if (!on) { this.say = null; return; }
  const self = this;
  setTimeout(function () { self.speak(Persona.awake()); }, 1000);
};

/* 长考：AI 单次思考超过 3 秒才开口，免得把「在算」当成卡顿。
   节奏同 App 版 shell.js：首发 3 秒 → 再隔 6.5 秒（±20% 抖动）→ 单回合至多两句；
   一落子（thinking(false)）立刻收声，故 5 秒内算完的回合只会说一句。 */
const THINK_FIRST = 3000, THINK_GAP = 6500, THINK_MAX = 2;

Play.prototype.thinkStop = function () {
  if (this.thinkTimer) { clearTimeout(this.thinkTimer); this.thinkTimer = null; }
  this.thinkOn = false;
};
Play.prototype.armThink = function (on) {
  const self = this;
  this.thinkStop();
  if (!on || !Persona.isOn()) return;
  this.thinkOn = true;
  this.thinkSent = 0;
  this.thinkArm(THINK_FIRST);
};
Play.prototype.thinkArm = function (delay) {
  const self = this;
  this.thinkTimer = setTimeout(function () {
    self.thinkTimer = null;
    if (!self.thinkOn || self.over) return;
    const q = Persona.think();
    if (q) self.speak(q);
    self.thinkSent++;
    if (self.thinkSent < THINK_MAX) self.thinkArm(THINK_GAP * (0.8 + Math.random() * 0.4));
  }, delay);
};

/* 玩家长考：轮到玩家后迟迟不落子，AI 才开口陪一句，绝不催。
   节奏按档位分（入微起话早、至多三句；大乘沉得住、最多一句），与 App 版同表。
   泡泡正在说别的就让开一次不计数；玩家一落子、轮到 AI、结算都立刻收声。 */
const IDLE_PACE = {
  1: { first: 25000, gap: 45000, max: 3 },
  2: { first: 30000, gap: 60000, max: 3 },
  3: { first: 45000, gap: 90000, max: 2 },
  4: { first: 60000, gap: 120000, max: 2 },
  5: { first: 90000, gap: 180000, max: 1 }
};

Play.prototype.waitStop = function () {
  if (this.waitTimer) { clearTimeout(this.waitTimer); this.waitTimer = null; }
  this.waitOn = false;
  this.waitSent = 0;
};
Play.prototype.waitArm = function (delay) {
  const self = this;
  this.waitTimer = setTimeout(function () {
    self.waitTimer = null;
    if (!self.waitOn || self.over) return;
    const s = self.say;
    if (s && Date.now() < s.born + s.dur + SAY_FADE) { self.waitArm(4000); return; }
    const q = Persona.wait();
    if (q) self.speak(q);
    self.waitSent++;
    const p = IDLE_PACE[self.levelN | 0] || IDLE_PACE[3];
    if (self.waitSent < p.max) self.waitArm(p.gap * (0.85 + Math.random() * 0.3));
  }, delay);
};
/* 同一回合（手数未变）重复上报不重置计时，免得把首句一再往后推 */
Play.prototype.waitRun = function (on) {
  if (!on || !Persona.isOn()) { this.waitStop(); this.waitMv = -1; return; }
  let mv = 0;
  try { mv = (this.engine && this.engine.moves) ? this.engine.moves() : 0; } catch (e) { mv = 0; }
  if (this.waitOn && this.waitMv === mv) return;
  this.waitStop();
  this.waitMv = mv;
  this.waitOn = true;
  const p = IDLE_PACE[this.levelN | 0] || IDLE_PACE[3];
  this.waitArm(p.first * (0.9 + Math.random() * 0.2));
};

Play.prototype.drawSay = function (ctx, W, L) {
  const s = this.say;
  if (!s) return;
  const age = Date.now() - s.born;
  if (age > s.dur + SAY_FADE) { this.say = null; return; }

  let alpha = 1;
  if (age < SAY_FADE) alpha = age / SAY_FADE;
  else if (age > s.dur) alpha = Math.max(0, 1 - (age - s.dur) / SAY_FADE);
  if (alpha <= 0) { this.say = null; return; }

  ctx.save();
  ctx.globalAlpha = alpha;

  ctx.font = T.serif(12.5, 400);
  const tw = UI.measureSpaced(ctx, s.text, 0.5);
  const w = Math.min(tw + 14, W * 0.86);
  const h = SAY_H;
  const r = Math.min(h / 2, 13);

  /* 锚点：信息行右端的 AI 名中部 */
  const aiW = UI.measureSpaced(ctx, 'AI', 1);
  const tipX0 = W - 18 - aiW * 0.5;
  const srBottom = L.statusBase + 5;
  /* 「首行内容顶」各棋不同：围棋最上面一行是 9/13/19 路胶囊条，其余是双方 cap 行。
     气泡要夹在状态行与这一行之间，否则会压住胶囊条（App 版同此口径）。 */
  const rrTop = (L.segs && L.segs.length && L.segY != null)
    ? L.segY - 2
    : (L.capTop != null ? L.capTop : L.caption.y - 16) + 2;

  /* 垂直：状态行底与信息行顶之间几何居中，压到状态行时下移 */
  /* 上界：气泡底不越过信息行顶（负值说明空间不足，此时退回压状态行） */
  const roomTop = rrTop - h - 2;
  let top = (srBottom + rrTop) * 0.5 - h * 0.5;
  if (roomTop >= srBottom + 3) top = Math.max(srBottom + 3, Math.min(top, roomTop));
  else top = Math.min(srBottom + 3, rrTop - h + 4);   /* 实在放不下：贴着状态行下沿 */

  /* 水平：右缘贴近 AI 名左上方约 24px，不越出安全边 */
  const wantRight = Math.min(tipX0 + r - 24, W - 12);
  const x = Math.max(12, wantRight - w);

  /* 尾巴：底缘取外侧根点与内侧根点，尖端落到 AI 名上沿 */
  const hw = Math.max(3.5, Math.min(6, w * 0.5 - r - 2));
  const inset = Math.max(0, Math.min(8, w - 2 * r - 2 * hw - 1));
  const onRight = tipX0 >= x + w * 0.5;
  const xo = onRight ? (x + w - r - inset) : (x + r + inset);
  const xi = onRight ? xo - 2 * hw : xo + 2 * hw;
  const tipX = Math.max(x + 6, Math.min(tipX0, x + w - 6));
  const tipY = Math.max(top + h + 9, Math.min(rrTop, top + h + 20));

  ctx.beginPath();
  ctx.moveTo(x + r, top);
  ctx.lineTo(x + w - r, top);
  ctx.arcTo(x + w, top, x + w, top + r, r);
  ctx.lineTo(x + w, top + h - r);
  ctx.arcTo(x + w, top + h, x + w - r, top + h, r);
  ctx.lineTo(xo, top + h);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(xi, top + h);
  ctx.lineTo(x + r, top + h);
  ctx.arcTo(x, top + h, x, top + h - r, r);
  ctx.lineTo(x, top + r);
  ctx.arcTo(x, top, x + r, top, r);
  ctx.closePath();
  ctx.fillStyle = T.bubbleBg;
  ctx.fill();
  ctx.strokeStyle = T.bubbleLine;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  /* 文案：单行，超出按胶囊内宽裁切 */
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, top, w - 6, h);
  ctx.clip();
  ctx.font = T.serif(12.5, 400);
  ctx.fillStyle = T.bubbleText;
  UI.drawSpacedText(ctx, s.text, x + 6, baselineOf(top, 12.5), 0.5, 'left');
  ctx.restore();

  ctx.restore();
};

/* 行盒基线：与 core/page.js 的 baseline 同式 */
function baselineOf(top, size, lh) {
  const box = size * (lh || 1.4);
  return top + (box - size) * 0.5 + size * 0.86;
}

/* 「执黑」→「黑方」，「执红」→「红方」 */
function sideWord(name) {
  return String(name || '').replace(/^执/, '') + '方';
}

/* 思考中的三点是逐帧动画，需主循环持续重绘 */
Play.prototype.animating = function () {
  if (this.thinking) return true;
  /* 浮层入场：遮罩 0.2s 淡入 + 卡片 0.22s 上浮 */
  if (this.askBox && Date.now() < this.askBorn + 240) return true;
  /* 结算卡印章入场 + 两圈光晕 + 胜局辉光，约 2.9 秒内持续重绘 */
  if (this.over && !this.overClosed && Date.now() < this.overBorn + 2900) return true;
  /* 气泡淡入淡出与展示期间需要持续重绘 */
  if (this.say && Date.now() < this.say.born + this.say.dur + SAY_FADE) return true;
  return false;
};

function inRect(x, y, r) {
  return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/* 删除后的重试间隔（毫秒）：先让「删除成功」与置灰状态显示出来，再写盘。
   测试里可置 0 走同步路径。 */
Play.FULL_RETRY_MS = 160;

module.exports = Play;
