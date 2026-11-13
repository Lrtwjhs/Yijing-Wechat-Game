/* 弈境 · 对手礼数裁决（原 App 版 ai_offer.js + ai_respond.js 合并移植）
   两件事：
   1) 玩家点「认输 / 求和 / 招降」时，由对手判断是否应允（agree）；
   2) 对手每 30 秒评估一次局面，决定是否主动发起礼数（tick）。
   两者共用同一张五档性格表与同一份局内情绪，故合并为一个模块，避免两处各存一份数值。

   口径（沿用 App 版，未改一行数值）：
   - 认输受降：对手领先 ≥ pressAt×0.6 或已过 30 手必受降；否则按档位 take（0.90/0.85/0.80/0.72/0.65）
   - 求和：玩家形势 < -0.08 必拒；≥0.25 时九成应允；中间按档位 drawGive
   - 招降：未到自己的认输线（八折）一律不降；到线后按档位 pressGive
   - 抽风：按档位 erratic×1.5 随机应允或拒绝，不看局势 */

const STILL_EPS = 0.015;   /* 两次采样相差小于此值，算局面没动 */
const PLAY_MAX = 2;        /* 每局顽皮预算 */

/* 五档基线性格：气性（肯不肯认输）、亲和（愿不愿谈和）、顽皮（情绪起伏与抽风频率） */
const TEMPER = {
  1: { name: '入微', gain: 6.0, decay: 0.80, resignAt: 0.50, resignRate: 0.45,
       pressAt: 0.48, pressRate: 0.28, drawBand: 0.090, drawRate: 0.035,
       drawMove: 20, stillN: 2, erratic: 0.030,
       take: 0.90, drawGive: 0.35, pressGive: 0.85 },
  2: { name: '求索', gain: 5.0, decay: 0.84, resignAt: 0.64, resignRate: 0.38,
       pressAt: 0.62, pressRate: 0.30, drawBand: 0.060, drawRate: 0.060,
       drawMove: 26, stillN: 3, erratic: 0.022,
       take: 0.85, drawGive: 0.22, pressGive: 0.70 },
  3: { name: '登临', gain: 4.0, decay: 0.86, resignAt: 0.72, resignRate: 0.34,
       pressAt: 0.72, pressRate: 0.30, drawBand: 0.045, drawRate: 0.045,
       drawMove: 32, stillN: 3, erratic: 0.016,
       take: 0.80, drawGive: 0.14, pressGive: 0.55 },
  4: { name: '观游', gain: 3.0, decay: 0.89, resignAt: 0.82, resignRate: 0.25,
       pressAt: 0.80, pressRate: 0.26, drawBand: 0.030, drawRate: 0.030,
       drawMove: 38, stillN: 4, erratic: 0.011,
       take: 0.72, drawGive: 0.08, pressGive: 0.40 },
  5: { name: '大乘', gain: 2.0, decay: 0.92, resignAt: 0.92, resignRate: 0.18,
       pressAt: 0.86, pressRate: 0.22, drawBand: 0.020, drawRate: 0.015,
       drawMove: 46, stillN: 4, erratic: 0.007,
       take: 0.65, drawGive: 0.04, pressGive: 0.28 }
};

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function pick(list) { return list[(Math.random() * list.length) | 0]; }

function temper(level) { return TEMPER[level | 0] || TEMPER[3]; }

/* 情绪对「好不好说话」的调制：得意（m > 0）收紧，憋屈（m < 0）放宽 */
function soften(rate, m, w, lo, hi) { return clamp(rate * (1 - m * w), lo, hi); }

function rational(kind, s, n, T, m) {
  if (kind === 'resign') {
    if (s < -T.pressAt * 0.6 || (n | 0) >= 30) return true;
    return Math.random() < soften(T.take, m, 0.3, 0.05, 0.98);
  }
  if (kind === 'draw') {
    if (s < -0.08) return false;
    if (s > 0.25) return Math.random() < 0.90;
    return Math.random() < soften(T.drawGive, m, 0.6, 0.01, 0.98);
  }
  if (kind === 'surrender') {
    if (s < T.resignAt * 0.8) return false;
    return Math.random() < soften(T.pressGive, m, 0.5, 0.02, 0.98);
  }
  return false;
}

/* 玩家发起，对手裁决。s 为玩家视角形势（正数玩家占优），n 为已行手数 */
function agree(kind, s, n, o) {
  o = o || {};
  const T = temper(o.levelN || 3);
  const mm = o.mood;
  const m = mm && typeof mm.m === 'number' ? clamp(mm.m, -1, 1) : 0;
  if (Math.random() < T.erratic * 1.5) return Math.random() < 0.5;
  return rational(kind, s || 0, n || 0, T, m);
}

function newState() { return { m: 0, s: null, still: 0, play: PLAY_MAX }; }

/* 对手主动发起：opt = { strength, moves, level, left, cool, st }
   strength 为玩家视角形势；left 为本局余次；cool 为该类是否冷却中；st 就地修改 */
function tick(opt) {
  opt = opt || {};
  const s = opt.strength || 0;
  const n = opt.moves || 0;
  const left = opt.left || {};
  const cool = opt.cool || {};
  const T = temper(opt.level || 3);
  const st = opt.st || newState();
  function open(k) { return (left[k] | 0) > 0 && !cool[k]; }

  /* 一、情绪演化：先衰减旧值，再叠加本 tick 的冲击。
     s 为玩家视角，玩家变强（ds > 0）则对手憋屈（m 下降） */
  if (st.s !== null && n >= 2) {
    const ds = s - st.s;
    st.m = clamp(st.m * T.decay - ds * T.gain, -1, 1);
    st.still = Math.abs(ds) < STILL_EPS ? st.still + 1 : 0;
  }
  st.s = s;

  if (n < 6) return null;                     /* 开局太早不谈 */
  const kinds = [];
  if (open('surrender')) kinds.push('surrender');
  if (open('resign')) kinds.push('resign');
  if (open('draw')) kinds.push('draw');
  if (!kinds.length) return null;

  /* 抽风：不看局势，随机想一出或不想。频率随档位下调 */
  if (Math.random() < T.erratic) {
    return Math.random() < 0.5 ? pick(kinds) : null;
  }

  if (n < 12) return null;

  /* 得意更不肯认输、更爱劝降；憋屈反之 */
  const resignAt = clamp(T.resignAt + st.m * 0.12, 0.02, 0.98);
  const pressAt = clamp(T.pressAt - st.m * 0.10, 0.02, 0.98);

  /* 顽皮 · 傲娇让和：赢太多又正得意，觉得再逼下去没意思，反手让和一次 */
  if (st.play > 0 && st.m > 0.35 && s < -pressAt && open('draw')
      && n >= T.drawMove && Math.random() < 0.25) {
    st.play--;
    return 'draw';
  }

  if (open('surrender') && s < -pressAt && Math.random() < T.pressRate) return 'surrender';
  if (open('resign') && s > resignAt && Math.random() < T.resignRate) return 'resign';

  /* 求和四道闸：手数够、形势窄、局面僵住、心情不在两端 */
  if (open('draw') && n >= T.drawMove && Math.abs(s) < T.drawBand
      && st.still >= T.stillN && st.m > -0.25 && st.m < 0.35
      && Math.random() < T.drawRate) return 'draw';

  return null;
}

module.exports = {
  TEMPER: TEMPER,
  temper: temper,
  agree: agree,
  tick: tick,
  newState: newState
};
