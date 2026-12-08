/* 集成矩阵：五棋 × 双执子 × 五档 × 五主题
   - 可轮询落子的三种（五子棋 / 黑白棋 / 围棋）真走子并校验自动存档与索引同步；
     1~2 档走到 3~4 手；3~5 档每局只走 2 手（玩家 + AI 各一手），避免长考把测试拖爆；
   - 象棋 / 国象的两步选子不适合随机点，改验创建、绘制、快照往返；
   - 长考卡顿与棋力另由 check-gomoku-levels / check-go-score / check-chess-promo 覆盖。 */
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ROOT = path.join(__dirname, '..');

const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] === undefined ? '' : store[k]; },
  setStorageSync: function (k, v) { store[k] = v; },
  removeStorageSync: function (k) { delete store[k]; },
  getStorageInfoSync: function () { return { keys: Object.keys(store), currentSize: 0, limitSize: 10240 }; },
  vibrateShort: function () {}, loadFont: function () { return ''; },
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 812, pixelRatio: 2 }; }
};

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

const T = require(path.join(ROOT, 'theme.js'));
const Store = require(path.join(ROOT, 'core/store.js'));
const Saves = require(path.join(ROOT, 'core/saves.js'));
const Replay = require(path.join(ROOT, 'core/replay.js'));
const Rank = require(path.join(ROOT, 'engine/rank.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

const app = {
  invalidate: function () {}, toast: function () {}, back: function () {},
  openLevels: function () {}, openArchive: function () {}, openPlay: function () {}
};

const GAMES = ['gomoku', 'reversi', 'go', 'xiangqi', 'chess'];
const CAN_TAP = { gomoku: true, reversi: true, go: true, xiangqi: false, chess: false };
const SIDES = ['black', 'white'];
const LVS = [1, 2, 3, 4, 5];
const THEMES = ['xuanzhi', 'tianqing', 'zhuqing', 'subai', 'moyu'];

const cv = createCanvas(750, 1624);
const g = cv.getContext('2d');

function draw(p) {
  g.setTransform(2, 0, 0, 2, 0, 0);
  p.draw(g, 375, 812, 44, 34);
}

/* 按棋盘格中心轮询点，黑白棋合法点少也不会漏；返回是否走到目标手数 */
async function playRandom(p, plies, maxMs, nx) {
  const N = nx || 15;
  const t0 = Date.now();
  let k = 0;
  while (p.engine.moves() < plies && Date.now() - t0 < maxMs) {
    const b = p.L.board;
    if (!b) break;
    const ix = k % N, iy = Math.floor(k / N) % N;
    k++;
    const x = b.x + b.w * (ix + 0.5) / N;
    const y = b.y + b.h * (iy + 0.5) / N;
    const before = p.engine.moves();
    p.onTap(x, y, app);
    const t1 = Date.now();
    while (Date.now() - t1 < 220) {
      await sleep(12);
      if (p.engine.moves() > before) {
        const t2 = Date.now();
        while (Date.now() - t2 < 400 && p.engine.moves() === before + 1) await sleep(12);
        break;
      }
    }
  }
  return p.engine.moves() >= plies;
}

(async function () {
  const u = Store.add('T_矩阵');
  Store.setActive(u.user.id);
  const uid = u.user.id;

  const realTempo = Rank.tempo;
  Rank.tempo = function () { return 0; };   /* 只测组合面，不测节奏 */
  let ti = 0;

  for (let gi = 0; gi < GAMES.length; gi++) {
    const gid = GAMES[gi];
    for (let li = 0; li < LVS.length; li++) {
      const lv = LVS[li];
      for (let si = 0; si < SIDES.length; si++) {
        const side = SIDES[si];
        const th = THEMES[ti++ % THEMES.length];
        T.set(th);

        const p = new Play(app, gid, { side: side, levelN: lv });
        const tag = gid + ' / ' + lv + ' / ' + side + ' / ' + th;
        ok(!!p.engine, '引擎起得来 · ' + tag);
        draw(p);
        ok(!!p.L && !!p.L.board, '绘制有棋盘 · ' + tag);

        /* 快照往返 */
        const s0 = p.engine.snapshot();
        p.engine.restore(s0);
        const s1 = p.engine.snapshot();
        ok(Replay.pack(s0) && JSON.stringify(Replay.pack(s0)) === JSON.stringify(Replay.pack(s1)),
          '快照往返一致 · ' + tag);

        if (CAN_TAP[gid]) {
          /* 1~2 档走 3~4 手；3~5 档只走 2 手，够验存档链路即可 */
          const target = lv >= 3 ? 2 : (gid === 'reversi' ? 3 : 4);
          const budget = lv >= 3 ? 30000 : 15000;
          const gridN = gid === 'reversi' ? 8 : (gid === 'go' ? 9 : 15);
          const got = await playRandom(p, target, budget, gridN);
          ok(got, '随机走到 ' + target + ' 手 · ' + tag, p.engine.moves() + ' 手');
          p.saveNow();
          const rec = Saves.readAuto(uid, gid, lv, side);
          ok(!!rec, '自动档正文已写 · ' + tag);
          if (rec) {
            ok((rec.mv | 0) === p.engine.moves(), '正文手数一致 · ' + tag, rec.mv + ' / ' + p.engine.moves());
            const idx = Saves.listAuto(uid).filter(function (it) {
              return it.game === gid && it.lv === lv && it.side === side;
            })[0];
            ok(!!idx && idx.mv === (rec.mv | 0), '索引与正文同手数 · ' + tag, idx && idx.mv);
            ok(Array.isArray(rec.steps) &&
              rec.steps.length === p.engine.moves() - (rec.sbase | 0) + 1,
              '过程帧数与手数对齐 · ' + tag, rec.steps && rec.steps.length);
          }
          p.clearSave();
          ok(!Saves.readAuto(uid, gid, lv, side), '清档后正文消失 · ' + tag);
        }

        if (p.engine.destroy) p.engine.destroy();
      }
    }
  }

  Rank.tempo = realTempo;
  T.set('xuanzhi');

  /* 源码护栏：弹入只认最新一手，旧子不再缩放（防「旧棋子忽然变小」复发） */
  const fs = require('fs');
  const gs = fs.readFileSync(path.join(ROOT, 'engine/gomoku.js'), 'utf8');
  const rs = fs.readFileSync(path.join(ROOT, 'engine/reversi.js'), 'utf8');
  ok(gs.indexOf('isLast') >= 0 && gs.indexOf('age < 0') >= 0, '五子棋只给最新一手弹入');
  ok(rs.indexOf('k !== lastMove') >= 0 && rs.indexOf('age < 0') >= 0, '黑白棋只给最新一手弹入');
  const gj = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
  ok(/dirty = false;\s*render\(\)/.test(gj), '主循环先清标记再渲染，draw 内的续帧请求不被吞');
  ok(gj.indexOf('getUpdateManager') >= 0 && gj.indexOf('applyUpdate') >= 0,
    '启动监听新包，下载完成可立即重启更新');
  ok(gj.indexOf('pendingUpdate') >= 0 && /stack\.length === 1/.test(gj) && /promptUpdate\(\)/.test(gj),
    '新版本下载完先记下，回到大厅才提示重启');

  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
