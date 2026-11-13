/* 弈境 · 小程序版全局入口 */
App({
  globalData: {
    /* 素白主题色板（与 App 版素白 1 案对齐：#FCF8F0 盘底 / #D96A2B 格线） */
    theme: {
      paper: '#FCFCFC',
      card: '#FFFFFF',
      ink: '#1A1A1A',
      ink2: '#6E6E6E',
      line: '#E8E8E5',
      accent: '#C4551C',
      board: '#FCF8F0',
      boardLine: 'rgba(217,106,43,.62)',
      boardLineStrong: 'rgba(217,106,43,.78)',
      jade: '#4F6B5E'
    },
    /* 账号与设置（阶段二接 wx.setStorageSync） */
    profile: { name: '棋客', theme: 'subai' }
  },
  onLaunch() {
    try {
      const s = wx.getStorageSync('yj_wx_profile');
      if (s && s.name) this.globalData.profile = s;
    } catch (e) {}
  }
});
