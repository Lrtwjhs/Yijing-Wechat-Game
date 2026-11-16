/* 弈境 · 主题纹样数据（自动生成，勿手改）
   来源：App 版 index.html 的 <svg class="weave ww-*>，共 5 套，5 套全部提取。
   重新生成：node tools/weave-gen.js

   字段：w/h 为平铺单元尺寸；items 里 k=p 路径 / c 圆 / l 线，
   tx/ty/rot/flip 是原 SVG 的 translate/rotate(-45°)/scale(-1 1)，
   绘制顺序即 App 里的 DOM 顺序，不可重排（后画的压在先画的上面）。 */

const WEAVE = [
  {
    id: "xuanzhi", w: 320, h: 380,
    items: [
      { k: "p", d: "M0 0 q22 -16 44 -6 q20 9 40 -8", fill: "none", stroke: "rgba(38,34,31,.18)", w: 1, cap: "round", tx: 20, ty: 120, rot: -45 },
      { k: "p", d: "M14 12 q20 -12 40 -4 q16 6 32 -6", fill: "none", stroke: "rgba(38,34,31,.18)", w: 0.85, cap: "round", tx: 20, ty: 120, rot: -45 },
      { k: "p", d: "M0 0 q22 -16 44 -6 q20 9 40 -8", fill: "none", stroke: "rgba(38,34,31,.18)", w: 1, cap: "round", tx: 150, ty: 60, rot: -45 },
      { k: "p", d: "M14 12 q20 -12 40 -4 q16 6 32 -6", fill: "none", stroke: "rgba(38,34,31,.18)", w: 0.85, cap: "round", tx: 150, ty: 60, rot: -45 },
      { k: "p", d: "M0 0 q22 -16 44 -6 q20 9 40 -8", fill: "none", stroke: "rgba(38,34,31,.18)", w: 1, cap: "round", tx: 240, ty: 200, rot: -45 },
      { k: "p", d: "M14 12 q20 -12 40 -4 q16 6 32 -6", fill: "none", stroke: "rgba(38,34,31,.18)", w: 0.85, cap: "round", tx: 240, ty: 200, rot: -45 },
      { k: "p", d: "M0 0 q22 -16 44 -6 q20 9 40 -8", fill: "none", stroke: "rgba(38,34,31,.18)", w: 1, cap: "round", tx: 80, ty: 280, rot: -45 },
      { k: "p", d: "M14 12 q20 -12 40 -4 q16 6 32 -6", fill: "none", stroke: "rgba(38,34,31,.18)", w: 0.85, cap: "round", tx: 80, ty: 280, rot: -45 },
      { k: "p", d: "M0 0 q6 -9 12 -2 q6 -9 12 -2 q6 -8 12 0", fill: "none", stroke: "rgba(38,34,31,.18)", w: 0.9, cap: "round", tx: 100, ty: 40, rot: -45 },
      { k: "p", d: "M0 0 q6 -9 12 -2 q6 -9 12 -2 q6 -8 12 0", fill: "none", stroke: "rgba(38,34,31,.18)", w: 0.9, cap: "round", tx: 260, ty: 120, rot: -45 },
      { k: "p", d: "M0 0 q6 -9 12 -2 q6 -9 12 -2 q6 -8 12 0", fill: "none", stroke: "rgba(38,34,31,.18)", w: 0.9, cap: "round", tx: 40, ty: 220, rot: -45 },
      { k: "p", d: "M0 0 q6 -9 12 -2 q6 -9 12 -2 q6 -8 12 0", fill: "none", stroke: "rgba(38,34,31,.18)", w: 0.9, cap: "round", tx: 200, ty: 300, rot: -45 }
    ]
  },
  {
    id: "subai", w: 300, h: 300,
    items: [
      { k: "p", d: "M-24 26 Q-4 8 16 -20", fill: "none", stroke: "rgba(18,22,26,.13)", w: 1, cap: "round", tx: 51.5, ty: 55.5, rot: -45 },
      { k: "p", d: "M16 -20 l-4 -13 M16 -20 l2 -14 M16 -20 l7 -12 M16 -20 l-9 -10 M16 -20 l10 -8", fill: "none", stroke: "rgba(18,22,26,.13)", w: 0.7, cap: "round", tx: 51.5, ty: 55.5, rot: -45 },
      { k: "p", d: "M-24 26 Q-4 8 16 -20", fill: "none", stroke: "rgba(18,22,26,.13)", w: 1, cap: "round", tx: 51.5, ty: 205.5, rot: -45, flip: true },
      { k: "p", d: "M16 -20 l-4 -13 M16 -20 l2 -14 M16 -20 l7 -12 M16 -20 l-9 -10 M16 -20 l10 -8", fill: "none", stroke: "rgba(18,22,26,.13)", w: 0.7, cap: "round", tx: 51.5, ty: 205.5, rot: -45, flip: true },
      { k: "p", d: "M-24 26 Q-4 8 16 -20", fill: "none", stroke: "rgba(18,22,26,.13)", w: 1, cap: "round", tx: 126.5, ty: 130.5, rot: -45 },
      { k: "p", d: "M16 -20 l-4 -13 M16 -20 l2 -14 M16 -20 l7 -12 M16 -20 l-9 -10 M16 -20 l10 -8", fill: "none", stroke: "rgba(18,22,26,.13)", w: 0.7, cap: "round", tx: 126.5, ty: 130.5, rot: -45 },
      { k: "p", d: "M-24 26 Q-4 8 16 -20", fill: "none", stroke: "rgba(18,22,26,.13)", w: 1, cap: "round", tx: 126.5, ty: 280.5, rot: -45, flip: true },
      { k: "p", d: "M16 -20 l-4 -13 M16 -20 l2 -14 M16 -20 l7 -12 M16 -20 l-9 -10 M16 -20 l10 -8", fill: "none", stroke: "rgba(18,22,26,.13)", w: 0.7, cap: "round", tx: 126.5, ty: 280.5, rot: -45, flip: true },
      { k: "p", d: "M-24 26 Q-4 8 16 -20", fill: "none", stroke: "rgba(18,22,26,.13)", w: 1, cap: "round", tx: 201.5, ty: 55.5, rot: -45 },
      { k: "p", d: "M16 -20 l-4 -13 M16 -20 l2 -14 M16 -20 l7 -12 M16 -20 l-9 -10 M16 -20 l10 -8", fill: "none", stroke: "rgba(18,22,26,.13)", w: 0.7, cap: "round", tx: 201.5, ty: 55.5, rot: -45 },
      { k: "p", d: "M-24 26 Q-4 8 16 -20", fill: "none", stroke: "rgba(18,22,26,.13)", w: 1, cap: "round", tx: 201.5, ty: 205.5, rot: -45, flip: true },
      { k: "p", d: "M16 -20 l-4 -13 M16 -20 l2 -14 M16 -20 l7 -12 M16 -20 l-9 -10 M16 -20 l10 -8", fill: "none", stroke: "rgba(18,22,26,.13)", w: 0.7, cap: "round", tx: 201.5, ty: 205.5, rot: -45, flip: true },
      { k: "p", d: "M-24 26 Q-4 8 16 -20", fill: "none", stroke: "rgba(18,22,26,.13)", w: 1, cap: "round", tx: 276.5, ty: 130.5, rot: -45 },
      { k: "p", d: "M16 -20 l-4 -13 M16 -20 l2 -14 M16 -20 l7 -12 M16 -20 l-9 -10 M16 -20 l10 -8", fill: "none", stroke: "rgba(18,22,26,.13)", w: 0.7, cap: "round", tx: 276.5, ty: 130.5, rot: -45 },
      { k: "p", d: "M-24 26 Q-4 8 16 -20", fill: "none", stroke: "rgba(18,22,26,.13)", w: 1, cap: "round", tx: 276.5, ty: 280.5, rot: -45, flip: true },
      { k: "p", d: "M16 -20 l-4 -13 M16 -20 l2 -14 M16 -20 l7 -12 M16 -20 l-9 -10 M16 -20 l10 -8", fill: "none", stroke: "rgba(18,22,26,.13)", w: 0.7, cap: "round", tx: 276.5, ty: 280.5, rot: -45, flip: true }
    ]
  },
  {
    id: "tianqing", w: 300, h: 360,
    items: [
      { k: "p", d: "M0 0 q9.5 -4 19 0 q9.5 -4 19 0 q9.5 -4 19 0 q9.5 -4 19 0", fill: "none", stroke: "rgba(28,42,49,.15)", w: 1.05, cap: "round", tx: 24, ty: 150, rot: -45 },
      { k: "p", d: "M0 0 q9.5 -4 19 0 q9.5 -4 19 0 q9.5 -4 19 0 q9.5 -4 19 0", fill: "none", stroke: "rgba(28,42,49,.15)", w: 1.05, cap: "round", tx: 130, ty: 74, rot: -45 },
      { k: "p", d: "M0 0 q9.5 -4 19 0 q9.5 -4 19 0 q9.5 -4 19 0 q9.5 -4 19 0", fill: "none", stroke: "rgba(28,42,49,.15)", w: 1.05, cap: "round", tx: 240, ty: 210, rot: -45 },
      { k: "p", d: "M0 0 q9.5 -4 19 0 q9.5 -4 19 0 q9.5 -4 19 0 q9.5 -4 19 0", fill: "none", stroke: "rgba(28,42,49,.15)", w: 1.05, cap: "round", tx: 60, ty: 300, rot: -45 },
      { k: "c", cx: 92, cy: 160, r: 2.3, fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9 },
      { k: "c", cx: 92, cy: 160, r: 5.4, fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.8 },
      { k: "c", cx: 196, cy: 238, r: 2.3, fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9 },
      { k: "c", cx: 196, cy: 238, r: 5.4, fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.8 },
      { k: "c", cx: 70, cy: 246, r: 2.3, fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9 },
      { k: "c", cx: 70, cy: 246, r: 5.4, fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.8 },
      { k: "c", cx: 262, cy: 150, r: 2.3, fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9 },
      { k: "c", cx: 262, cy: 150, r: 5.4, fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.8 },
      { k: "p", d: "M0 0 h16", fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9, cap: "round", tx: 40, ty: 60, rot: -45 },
      { k: "p", d: "M0 0 h16", fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9, cap: "round", tx: 120, ty: 34, rot: -45 },
      { k: "p", d: "M0 0 h16", fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9, cap: "round", tx: 210, ty: 60, rot: -45 },
      { k: "p", d: "M0 0 h16", fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9, cap: "round", tx: 260, ty: 96, rot: -45 },
      { k: "p", d: "M0 0 h16", fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9, cap: "round", tx: 56, ty: 204, rot: -45 },
      { k: "p", d: "M0 0 h16", fill: "none", stroke: "rgba(28,42,49,.15)", w: 0.9, cap: "round", tx: 230, ty: 306, rot: -45 }
    ]
  },
  {
    id: "zhuqing", w: 300, h: 360,
    items: [
      { k: "p", d: "M0 0 h34", fill: "none", stroke: "rgba(78,107,63,.135)", w: 1, cap: "round", tx: 26, ty: 110, rot: -45 },
      { k: "p", d: "M17 -4 v8", fill: "none", stroke: "rgba(78,107,63,.135)", w: 0.9, cap: "butt", tx: 26, ty: 110, rot: -45 },
      { k: "p", d: "M0 0 h34", fill: "none", stroke: "rgba(78,107,63,.135)", w: 1, cap: "round", tx: 104, ty: 286, rot: -45 },
      { k: "p", d: "M17 -4 v8", fill: "none", stroke: "rgba(78,107,63,.135)", w: 0.9, cap: "butt", tx: 104, ty: 286, rot: -45 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 214, ty: 296, rot: -52 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 176, ty: 252, rot: -44 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 138, ty: 208, rot: -50 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 100, ty: 164, rot: -40 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 62, ty: 120, rot: -48 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 24, ty: 76, rot: -42 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 252, ty: 150, rot: -34 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 226, ty: 84, rot: -28 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 152, ty: 320, rot: -46 },
      { k: "p", d: "M0 0 C8 -6 20 -7 30 -3 C20 1 8 3 0 0 Z", fill: "rgba(78,107,63,.135)", w: 1, cap: "butt", tx: 96, ty: 60, rot: -36 }
    ]
  },
  {
    id: "moyu", w: 300, h: 340,
    items: [
      { k: "l", x1: 40, y1: 60, x2: 96, y2: 104, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "l", x1: 96, y1: 104, x2: 150, y2: 70, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "l", x1: 150, y1: 70, x2: 210, y2: 130, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "l", x1: 210, y1: 130, x2: 250, y2: 90, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "l", x1: 70, y1: 180, x2: 130, y2: 230, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "l", x1: 130, y1: 230, x2: 200, y2: 250, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "l", x1: 200, y1: 250, x2: 260, y2: 210, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "l", x1: 70, y1: 180, x2: 40, y2: 60, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "l", x1: 130, y1: 230, x2: 40, y2: 300, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "l", x1: 40, y1: 300, x2: 110, y2: 320, stroke: "rgba(201,160,99,.40)", w: 0.7, cap: "butt" },
      { k: "c", cx: 40, cy: 60, r: 1.4, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 96, cy: 104, r: 2.2, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 150, cy: 70, r: 1.4, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 210, cy: 130, r: 1.4, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 250, cy: 90, r: 1.4, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 70, cy: 180, r: 2.2, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 130, cy: 230, r: 1.4, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 200, cy: 250, r: 1.4, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 260, cy: 210, r: 1.4, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 40, cy: 300, r: 2.2, fill: "rgba(201,160,99,.40)", w: 1 },
      { k: "c", cx: 110, cy: 320, r: 1.4, fill: "rgba(201,160,99,.40)", w: 1 }
    ]
  }
];

module.exports = { WEAVE: WEAVE };
