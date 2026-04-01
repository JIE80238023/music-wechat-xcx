// pages/host/host.js
const api = require('../../utils/api');
const app = getApp();

Page({
  data: {
    // 播放状态
    currentSong: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    progress: 0,
    currentTimeStr: '00:00',
    durationStr: '00:00',

    // 歌词
    lyrics: [],
    tlyrics: [],
    currentLyricIndex: -1,

    // 队列
    queue: [],
    currentIndex: -1,

    // 蓝牙
    btConnected: false,
    btDeviceName: '',
    btDevices: [],
    showBtPanel: false,
    btScanning: false,

    // 封面旋转角度
    coverRotate: 0,

    // 标签页: queue | lyric | search
    activeTab: 'queue',

    // 排序
    sortBy: 'default', // 'default' | 'votes'

    // ---- 搜索相关 ----
    keyword: '',
    source: 'netease',
    sources: [
      { label: '网易云', value: 'netease' },
      { label: '酷我',   value: 'kuwo'    },
      { label: 'JOOX',   value: 'joox'    },
      { label: 'B站',    value: 'bilibili' },
    ],
    sourceIndex: 0,
    searchResults: [],
    searching: false,
    searchPage: 1,
    hasMore: false,
  },

  _rotateInterval: null,
  _progressTimer: null,
  _syncTimer: null,

  onLoad() {
    this.syncFromStorage();
    this.startProgressTimer();
    this.startSyncTimer();

    const audioCtx = app.globalData.audioCtx;
    audioCtx.onPlay(() => {
      this.setData({ isPlaying: true });
      this.startRotate();
    });
    audioCtx.onPause(() => {
      this.setData({ isPlaying: false });
      this.stopRotate();
    });
    audioCtx.onStop(() => {
      this.setData({ isPlaying: false, currentTime: 0, progress: 0 });
      this.stopRotate();
    });
    audioCtx.onEnded(() => {
      this.stopRotate();
    });
    audioCtx.onTimeUpdate(() => {
      const cur = audioCtx.currentTime || 0;
      const dur = audioCtx.duration || 0;
      const prog = dur > 0 ? (cur / dur) * 100 : 0;
      this.setData({
        currentTime: cur,
        duration: dur,
        progress: prog,
        currentTimeStr: api.formatTime(cur),
        durationStr: api.formatTime(dur),
      });
      this.updateLyricIndex(cur);
    });
  },

  onShow() {
    this.syncFromStorage();
  },

  onUnload() {
    this.stopProgressTimer();
    this.stopRotate();
    if (this._syncTimer) clearInterval(this._syncTimer);
  },

  // ─── 同步 ───────────────────────────────────────────
  syncFromStorage() {
    const queue = app.globalData.queue || [];
    const idx   = app.globalData.currentIndex;
    const currentSong = idx >= 0 && queue[idx] ? queue[idx] : null;
    this.setData({ queue, currentIndex: idx, currentSong, isPlaying: app.globalData.isPlaying });
    if (currentSong && currentSong.lyric_id && !currentSong._lyricsLoaded) {
      this.loadLyrics(currentSong);
    }
    if (currentSong && currentSong.pic_id && !currentSong.picUrl) {
      this.loadCover(currentSong, idx);
    }
  },

  startSyncTimer() {
    this._syncTimer = setInterval(() => this.syncFromStorage(), 2000);
  },

  startProgressTimer() {
    this._progressTimer = setInterval(() => {
      const audioCtx = app.globalData.audioCtx;
      if (!audioCtx) return;
      const cur  = audioCtx.currentTime || 0;
      const dur  = audioCtx.duration    || 0;
      const prog = dur > 0 ? (cur / dur) * 100 : 0;
      this.setData({
        currentTime: cur, duration: dur, progress: prog,
        currentTimeStr: api.formatTime(cur),
        durationStr:    api.formatTime(dur),
      });
    }, 500);
  },

  stopProgressTimer() {
    if (this._progressTimer) clearInterval(this._progressTimer);
  },

  startRotate() {
    this.stopRotate();
    this._rotateInterval = setInterval(() => {
      this.setData({ coverRotate: (this.data.coverRotate + 0.5) % 360 });
    }, 50);
  },

  stopRotate() {
    if (this._rotateInterval) clearInterval(this._rotateInterval);
  },

  // ─── 歌词 / 封面 ────────────────────────────────────
  async loadLyrics(song) {
    try {
      const res    = await api.getLyric(song.lyric_id, song.source);
      const lyrics  = api.parseLRC(res.lyric  || '');
      const tlyrics = api.parseLRC(res.tlyric || '');
      const queue  = this.data.queue;
      const idx    = this.data.currentIndex;
      if (queue[idx]) queue[idx]._lyricsLoaded = true;
      app.globalData.queue = queue;
      this.setData({ lyrics, tlyrics, queue });
    } catch(e) { console.error('歌词加载失败', e); }
  },

  async loadCover(song, idx) {
    try {
      const res = await api.getAlbumPic(song.pic_id, song.source, 500);
      if (res && res.url) {
        const queue = this.data.queue;
        if (queue[idx]) queue[idx].picUrl = res.url;
        app.globalData.queue = queue;
        app.saveQueue();
        this.setData({ queue, currentSong: queue[idx] });
      }
    } catch(e) {}
  },

  updateLyricIndex(currentTime) {
    const lyrics = this.data.lyrics;
    if (!lyrics || lyrics.length === 0) return;
    let idx = 0;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i].time <= currentTime) idx = i;
      else break;
    }
    if (idx !== this.data.currentLyricIndex) this.setData({ currentLyricIndex: idx });
  },

  // ─── 播放控制 ────────────────────────────────────────
  togglePlay() {
    const audioCtx = app.globalData.audioCtx;
    if (!audioCtx) return;
    if (this.data.isPlaying) {
      audioCtx.pause();
      app.globalData.isPlaying = false;
      this.setData({ isPlaying: false });
    } else {
      if (audioCtx.src) {
        audioCtx.stop();
        audioCtx.play();
        app.globalData.isPlaying = true;
        this.setData({ isPlaying: true });
      } else if (this.data.queue.length > 0) {
        app.playSong(this.data.currentIndex >= 0 ? this.data.currentIndex : 0);
      }
    }
  },

  playNext() {
    app.playNext();
    setTimeout(() => this.syncFromStorage(), 300);
  },

  playPrev() {
    app.playPrev();
    setTimeout(() => this.syncFromStorage(), 300);
  },

  playSongAt(e) {
    app.playSong(e.currentTarget.dataset.index);
    setTimeout(() => this.syncFromStorage(), 300);
  },

  onProgressChange(e) {
    const dur = this.data.duration;
    if (dur > 0) app.globalData.audioCtx.seek((e.detail.value / 100) * dur);
  },

  // ─── 队列管理 ────────────────────────────────────────
  pinSong(e) {
    app.pinSong(e.currentTarget.dataset.index);
    this.syncFromStorage();
    wx.showToast({ title: '已置顶', icon: 'success' });
  },

  removeSong(e) {
    const idx = e.currentTarget.dataset.index;
    app.removeSong(idx);
    this.syncFromStorage();
  },

  // 切换排序方式
  toggleSort() {
    const current = this.data.sortBy;
    const next = current === 'default' ? 'votes' : 'default';
    this.setData({ sortBy: next });
    if (next === 'votes') {
      // 按投票数排序（置顶优先，然后按票数降序）
      const sorted = [...app.globalData.queue].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.votes || 0) - (a.votes || 0);
      });
      // 排序后需要同步 currentIndex
      const currentId = app.globalData.queue[app.globalData.currentIndex]?.id;
      const newIdx = sorted.findIndex(s => s.id === currentId);
      app.globalData.queue = sorted;
      app.globalData.currentIndex = newIdx >= 0 ? newIdx : 0;
      app.saveQueue();
      this.syncFromStorage();
      wx.showToast({ title: '按投票排序', icon: 'none' });
    } else {
      // 恢复默认顺序（已保存，无需处理）
      wx.showToast({ title: '默认顺序', icon: 'none' });
    }
  },

  clearQueue() {
    wx.showModal({
      title: '清空队列', content: '确定要清空所有歌曲吗？',
      success: (res) => {
        if (res.confirm) {
          app.globalData.audioCtx.stop();
          app.globalData.queue        = [];
          app.globalData.currentIndex = -1;
          app.globalData.isPlaying    = false;
          app.saveQueue();
          this.setData({ queue: [], currentIndex: -1, currentSong: null, isPlaying: false });
        }
      }
    });
  },

  // ─── 标签切换 ────────────────────────────────────────
  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab });
  },

  // ─── 搜索点歌 ────────────────────────────────────────
  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  onSourceChange(e) {
    const idx = e.detail.value;
    this.setData({ sourceIndex: idx, source: this.data.sources[idx].value });
  },

  async doSearch(reset = true) {
    const kw = this.data.keyword.trim();
    if (!kw) { wx.showToast({ title: '请输入歌曲名', icon: 'none' }); return; }
    if (reset) this.setData({ searchPage: 1, searchResults: [], searching: true });
    else       this.setData({ searching: true });

    try {
      const results    = await api.searchSongs(kw, this.data.source, 20, this.data.searchPage);
      console.log('[主控台搜索]', kw, '源:', this.data.source, '数量:', results.length, results);
      const newResults = reset ? results : [...this.data.searchResults, ...results];
      this.setData({ searchResults: newResults, searching: false, hasMore: results.length === 20 });
      if (results.length === 0) {
        wx.showToast({ title: '未找到结果，试试其他关键词', icon: 'none', duration: 2000 });
      }
      // 加载前10条封面
      results.slice(0, 10).forEach((song, i) => {
        if (song.pic_id) {
          const gIdx = reset ? i : this.data.searchResults.length - results.length + i;
          this.loadSearchCover(song, gIdx);
        }
      });
    } catch(e) {
      console.error('[主控台搜索异常]', e);
      this.setData({ searching: false });
      wx.showToast({ title: '搜索失败，请重试', icon: 'none' });
    }
  },

  async loadSearchCover(song, idx) {
    try {
      const res = await api.getAlbumPic(song.pic_id, song.source, 300);
      if (res && res.url) {
        const results = this.data.searchResults;
        if (results[idx]) { results[idx].picUrl = res.url; this.setData({ searchResults: results }); }
      }
    } catch(e) {}
  },

  loadMore() {
    if (!this.data.hasMore || this.data.searching) return;
    this.setData({ searchPage: this.data.searchPage + 1 });
    this.doSearch(false);
  },

  addSong(e) {
    const song    = e.currentTarget.dataset.song;
    const success = app.addToQueue(song);
    if (success) {
      wx.showToast({ title: '已加入队列 🎵', icon: 'none' });
      this.syncFromStorage();
    }
  },

  onSearchConfirm() {
    this.doSearch(true);
  },

  // ─── 蓝牙 ────────────────────────────────────────────
  openBtPanel()  { this.setData({ showBtPanel: true }); },
  closeBtPanel() { this.setData({ showBtPanel: false, btDevices: [], btScanning: false }); },

  startBtScan() {
    this.setData({ btScanning: true, btDevices: [] });
    wx.openBluetoothAdapter({
      success: () => {
        wx.startBluetoothDevicesDiscovery({
          allowDuplicatesKey: false,
          success: () => {
            wx.onBluetoothDeviceFound((res) => {
              const devices  = res.devices.filter(d => d.name);
              const existing = this.data.btDevices;
              const merged   = [...existing];
              devices.forEach(d => {
                if (!merged.find(e => e.deviceId === d.deviceId)) merged.push(d);
              });
              this.setData({ btDevices: merged });
            });
            setTimeout(() => {
              wx.stopBluetoothDevicesDiscovery();
              this.setData({ btScanning: false });
            }, 10000);
          },
          fail: () => {
            this.setData({ btScanning: false });
            wx.showToast({ title: '扫描失败，请开启蓝牙', icon: 'none' });
          }
        });
      },
      fail: () => {
        this.setData({ btScanning: false });
        wx.showToast({ title: '请开启手机蓝牙', icon: 'none' });
      }
    });
  },

  connectBtDevice(e) {
    const device = e.currentTarget.dataset.device;
    wx.showLoading({ title: '连接中...' });
    wx.createBLEConnection({
      deviceId: device.deviceId,
      success: () => {
        wx.hideLoading();
        this.setData({ btConnected: true, btDeviceName: device.name || device.deviceId, showBtPanel: false });
        wx.showToast({ title: '连接成功', icon: 'success' });
      },
      fail: () => { wx.hideLoading(); wx.showToast({ title: '连接失败', icon: 'none' }); }
    });
  },

  disconnectBt() {
    this.setData({ btConnected: false, btDeviceName: '' });
    wx.showToast({ title: '已断开蓝牙', icon: 'none' });
  },
});
