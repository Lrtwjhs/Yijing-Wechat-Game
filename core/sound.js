/* 弈境 · 音效（小游戏 WebAudio 版）
   算法取 App 版 shell.js 第 896-949 行的 Sound：白噪声衰减 + 带通滤波，
   落子再叠一声 160→72Hz 的正弦「嗒」。不用任何音频文件，包体零增长。

   App 版走 window.AudioContext，小游戏走 wx.createWebAudioContext()，
   两者 API 同形（createBuffer / createBufferSource / createBiquadFilter /
   createGain / createOscillator），故算法可原样搬。任何一步失败都静默退化，
   不影响绘制与对局。 */

let ac = null;
let muted = false;

try {
  const v = wx.getStorageSync('yj_mute');
  muted = (v === true || v === '1' || v === 1);
} catch (e) {}

function ctx() {
  if (muted) return null;
  if (!ac) {
    if (typeof wx === 'undefined' || !wx.createWebAudioContext) return null;
    try { ac = wx.createWebAudioContext(); } catch (e) { return null; }
  }
  if (ac && ac.state === 'suspended' && ac.resume) {
    try { ac.resume(); } catch (e) {}
  }
  return ac;
}

function play(kind) {
  const a = ctx();
  if (!a) return;
  try {
    const t = a.currentTime;
    const dur = kind === 'place' ? 0.1 : 0.16;
    const n = Math.floor(a.sampleRate * dur);
    const buf = a.createBuffer(1, n, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.4);
    }
    const src = a.createBufferSource();
    src.buffer = buf;
    const bp = a.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = kind === 'win' ? 760 : (kind === 'lose' ? 300 : 1600);
    bp.Q.value = 1.1;
    const g = a.createGain();
    g.gain.setValueAtTime(kind === 'place' ? 0.3 : 0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp); bp.connect(g); g.connect(a.destination);
    src.start(t); src.stop(t + dur);

    /* 落子额外叠一声低频「嗒」，更像敲在木盘上 */
    if (kind === 'place') {
      const o = a.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(160, t);
      o.frequency.exponentialRampToValueAtTime(72, t + 0.07);
      const og = a.createGain();
      og.gain.setValueAtTime(0.26, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.connect(og); og.connect(a.destination);
      o.start(t); o.stop(t + 0.08);
    }
  } catch (e) {}
}

function toggle() {
  muted = !muted;
  try { wx.setStorageSync('yj_mute', muted ? '1' : '0'); } catch (e) {}
  return muted;
}

/* 开关 + 提示：App 版 bindSound 每次切换都吐一句并试听一声，
   账号页 / 难度页 / 执子页 / 对局页四处入口共用这一份，避免有屏开机时哑着没反应 */
function toggleWith(app) {
  const m = toggle();
  if (app && app.toast) app.toast(m ? '音效已关闭' : '音效已开启');
  if (!m) play('place');
  return m;
}

/* 备份恢复后重读静音开关 */
function reload() {
  try {
    const v = wx.getStorageSync('yj_mute');
    muted = (v === true || v === '1' || v === 1);
  } catch (e) {}
}

module.exports = {
  play: play,
  reload: reload,
  isMuted: function () { return muted; },
  /* 真机自检要看音频上下文是否真的起来了：'running' 才算有声音的通道，
     'suspended' 是被系统挂起、'none' 是根本没建成、'muted' 是用户关了 */
  state: function () {
    if (muted) return 'muted';
    return ac ? (ac.state || 'running') : 'none';
  },
  toggle: toggle,
  toggleWith: toggleWith
};
