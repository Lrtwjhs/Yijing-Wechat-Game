/* 弈境 · 战绩统计
   取该账号最近 100 条终局流水（core/hist.js），算总览与各棋种分项。
   口径：胜率 = 胜 ÷ 总局数取整；「和」单列，不并入胜负；
        分棋种按对局数降序，局数相同时按棋种总表顺序。 */

const Hist = require('./hist.js');
const MOD = require('./games.js');

const MAX = 100;

function bucket() { return { n: 0, win: 0, draw: 0, lose: 0 }; }

function rateOf(b) { return b.n ? Math.round(b.win * 100 / b.n) : 0; }

function tick(b, res) {
  b.n++;
  if (res === 'win') b.win++;
  else if (res === 'draw') b.draw++;
  else if (res === 'lose') b.lose++;
}

function orderOf(gid) {
  for (let i = 0; i < MOD.META.length; i++) if (MOD.META[i].id === gid) return i;
  return MOD.META.length;
}

/* 统计一账号：{ n, win, draw, lose, rate, games:[{id,name,n,win,draw,lose,rate}] } */
function of(uid) {
  /* 流水按时间入册；保险起见按 ts 排一遍，再取最近 100 条 */
  const rows = Hist.list(uid).slice().sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
  const use = rows.slice(-MAX);

  const all = bucket();
  const map = {};
  for (let i = 0; i < use.length; i++) {
    const r = use[i];
    if (!r) continue;
    tick(all, r.res);
    const gid = r.game || '';
    if (!gid) continue;
    const b = map[gid] || (map[gid] = bucket());
    tick(b, r.res);
  }

  const games = [];
  for (const gid in map) {
    const b = map[gid];
    const m = MOD.meta(gid);
    games.push({
      id: gid, name: (m && m.name) || gid,
      n: b.n, win: b.win, draw: b.draw, lose: b.lose, rate: rateOf(b)
    });
  }
  games.sort(function (a, b) {
    return (b.n - a.n) || (orderOf(a.id) - orderOf(b.id));
  });

  return {
    n: all.n, win: all.win, draw: all.draw, lose: all.lose,
    rate: rateOf(all), games: games
  };
}

module.exports = {
  MAX: MAX,
  of: of
};
