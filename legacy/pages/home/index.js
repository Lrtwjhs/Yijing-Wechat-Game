Page({
  data: {
    games: [
      { id: 'gomoku', name: '五子棋', en: 'GOMOKU', desc: '十五路 · 先连五者胜', glyph: '五', ready: true },
      { id: 'go', name: '围棋', en: 'GO', desc: '十三路 · 中国规则数子', glyph: '围', ready: false },
      { id: 'xiangqi', name: '中国象棋', en: 'XIANGQI', desc: '楚河汉界 · 将帅对垒', glyph: '帥', ready: false },
      { id: 'chess', name: '国际象棋', en: 'CHESS', desc: '八八格 · 王车易位', glyph: '♞', ready: false },
      { id: 'reversi', name: '黑白棋', en: 'REVERSI', desc: '八八格 · 翻子定局', glyph: '◐', ready: false }
    ]
  },
  onPick(e) {
    const { id, ready } = e.currentTarget.dataset;
    if (!ready) {
      wx.showToast({ title: '该棋种迁移中', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/play/index?game=' + id });
  }
});
