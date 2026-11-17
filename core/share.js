/* 转发（小游戏特有，App 版没有这一层：安卓包内无社交分享入口）
   微信的「转发」要注册 onShareAppMessage 才会出现在右上角菜单里，
   不注册则菜单里连这一项都没有。

   标题只留一处常量，换文案改这一行；不带 query —— 冷启动一律回首页，
   避免从别人分享进来直接掉进某个残局。

   分享图走 core/sharecard.js 预生成的 5:4 卡（500×400）。缓存里有图就给
   imageUrl，没有（宿主不支持离屏出图）就照旧让微信截当前画面 —— 降级后
   与改动前完全一致。 */

const Card = require('./sharecard.js');

const TITLE = '弈境棋游 · 闲敲棋子落灯花';

function register() {
  if (!wx.onShareAppMessage) return;
  /* 显式声明菜单项：默认菜单里「转发」在，但 withShareTicket 关掉时会少拿信息 */
  if (wx.showShareMenu) {
    try {
      wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage'] });
    } catch (e) {}
  }
  wx.onShareAppMessage(function () {
    /* 有预生成的 5:4 卡就用它，微信不再自行裁切 */
    const img = Card.path();
    return img ? { title: TITLE, imageUrl: img } : { title: TITLE };
  });
}

module.exports = { TITLE: TITLE, register: register };
