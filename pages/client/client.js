// pages/client/client.js
const api = require('../../utils/api');
const app = getApp();

Page({
  data: {
    // 搜索
    keyword: '',
    source: 'netease',
    searchResults: [],
    searching: false,
    searchPage: 1,
    hasMore: false,

    // 音乐源选项
    sources: [
      { label: '网易云', value: 'netease' },
      { label: '酷我', value: 'kuwo' },
      { label: 'JOOX', value: 'joox' },
      { label: 'B站', value: 'bilibili' },
    ],
    sourceIndex: 0,

    // 队列
    queue: [],
    currentIndex: -1,
    currentSong: null,
    isPlaying: false,

    // 用户信息
    nickname: '',
    userId: '',

    // 标签
    activeTab: 'search', // search | queue

    // 加载封面
    loadingCovers: {},

    // 投票冷却
    voteCooldown: {},
  },

  _syncTimer: null,

  onLoad() {
    const app = getApp();
    this.setData({
      nickname: app.globalData.nickname || '匿名用户',
      userId: app.globalData.userId || api.genUserId(),
    });
    this.syncFromStorage();
    this.startSyncTimer();
  },

  onShow() {
    this.syncFromStorage();
  },

  onUnload() {
    if (this._syncTimer) clearInterval(this._syncTimer);
  },

  syncFromStorage() {
    const queue = app.globalData.queue || [];
    const idx = app.globalData.currentIndex;
    const currentSong = idx >= 0 && queue[idx] ? queue[idx] : null;
    this.setData({
      queue,
      currentIndex: idx,
      currentSong,
      isPlaying: app.globalData.isPlaying,
    });
  },

  startSyncTimer() {
    this._syncTimer = setInterval(() => {
      this.syncFromStorage();
    }, 2000);
  },

  // 搜索输入
  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  // 切换音乐源
  onSourceChange(e) {
    const idx = e.detail.value;
    this.setData({
      sourceIndex: idx,
      source: this.data.sources[idx].value
    });
  },

  // 搜索
  async doSearch(reset = true) {
    const kw = this.data.keyword.trim();
    if (!kw) {
      wx.showToast({ title: '请输入歌曲名', icon: 'none' });
      return;
    }
    if (reset) {
      this.setData({ searchPage: 1, searchResults: [], searching: true });
    } else {
      this.setData({ searching: true });
    }

    try {
      const results = await api.searchSongs(kw, this.data.source, 20, this.data.searchPage);
      console.log('[搜索结果]', kw, '源:', this.data.source, '数量:', results.length, results);
      const newResults = reset ? results : [...this.data.searchResults, ...results];
      this.setData({
        searchResults: newResults,
        searching: false,
        hasMore: results.length === 20,
      });
      if (results.length === 0) {
        wx.showToast({ title: '未找到结果，试试其他关键词', icon: 'none', duration: 2000 });
      }
      // 批量加载封面（前10条）
      const toLoad = results.slice(0, 10);
      toLoad.forEach((song, i) => {
        if (song.pic_id) {
          const globalIdx = reset ? i : this.data.searchResults.length - results.length + i;
          this.loadSearchCover(song, globalIdx);
        }
      });
    } catch(e) {
      console.error('[搜索异常]', e);
      this.setData({ searching: false });
      wx.showToast({ title: '搜索失败，请重试', icon: 'none' });
    }
  },

  // 加载搜索结果封面
  async loadSearchCover(song, idx) {
    try {
      const res = await api.getAlbumPic(song.pic_id, song.source, 300);
      if (res && res.url) {
        const results = this.data.searchResults;
        if (results[idx]) {
          results[idx].picUrl = res.url;
          this.setData({ searchResults: results });
        }
      }
    } catch(e) {}
  },

  // 加载更多
  loadMore() {
    if (!this.data.hasMore || this.data.searching) return;
    this.setData({ searchPage: this.data.searchPage + 1 });
    this.doSearch(false);
  },

  // 点歌（添加到队列）
  addSong(e) {
    const song = e.currentTarget.dataset.song;
    const success = app.addToQueue(song);
    if (success) {
      wx.showToast({ title: '已加入队列 🎵', icon: 'none' });
      this.syncFromStorage();
    }
  },

  // 切换标签
  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab });
    if (e.currentTarget.dataset.tab === 'queue') {
      this.syncFromStorage();
    }
  },

  // 投票
  voteSong(e) {
    const idx = e.currentTarget.dataset.index;
    const userId = this.data.userId;

    // 冷却检查
    const cooldown = this.data.voteCooldown;
    const key = `${idx}_${app.globalData.queue[idx]?.id}`;
    if (cooldown[key]) {
      wx.showToast({ title: '你已投过票', icon: 'none' });
      return;
    }

    const result = app.voteSong(idx, userId);
    if (!result.success) {
      wx.showToast({ title: result.msg, icon: 'none' });
      return;
    }

    // 记录冷却
    cooldown[key] = true;
    this.setData({ voteCooldown: cooldown });

    if (result.pinned) {
      wx.showToast({ title: '🎉 投票成功！歌曲已置顶', icon: 'none', duration: 2000 });
    } else {
      wx.showToast({ title: '投票成功 👍', icon: 'none' });
    }
    this.syncFromStorage();
  },

  // 搜索框回车
  onSearchConfirm() {
    this.doSearch(true);
  },

  // 格式化歌手列表
  formatArtist(artist) {
    if (Array.isArray(artist)) return artist.join(' / ');
    return artist || '未知歌手';
  },
});
