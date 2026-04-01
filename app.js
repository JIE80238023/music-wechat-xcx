// app.js
App({
  globalData: {
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    audioCtx: null,
    role: '',
    nickname: '',
    userId: '',
    voteThreshold: 3,
  },

  onLaunch() {
    this.globalData.audioCtx = wx.createInnerAudioContext({
      useWebAudioImplement: false
    });
    this.globalData.audioCtx.obeyMuteSwitch = false;

    try {
      const saved = wx.getStorageSync('jukebox_queue');
      if (saved) this.globalData.queue = saved;
      const savedIndex = wx.getStorageSync('jukebox_index');
      if (savedIndex !== '') this.globalData.currentIndex = savedIndex;
    } catch(e) {}

    // 音频结束自动下一首
    this.globalData.audioCtx.onEnded(() => {
      this.playNext();
    });
    this.globalData.audioCtx.onError((err) => {
      console.error('音频错误', err);
    });
  },

  saveQueue() {
    wx.setStorageSync('jukebox_queue', this.globalData.queue);
    wx.setStorageSync('jukebox_index', this.globalData.currentIndex);
  },

  // 播放指定索引
  playSong(index) {
    const queue = this.globalData.queue;
    if (!queue || queue.length === 0 || index < 0 || index >= queue.length) return;
    const song = queue[index];
    this.globalData.currentIndex = index;
    this.globalData.isPlaying = true;
    this.saveQueue();

    const ctx = this.globalData.audioCtx;
    if (!ctx) return;

    if (song.url) {
      ctx.stop();
      ctx.src = song.url;
      ctx.play();
    } else {
      const api = require('utils/api');
      api.getSongUrl(song, 320).then(res => {
        if (res.url) {
          queue[index].url = res.url;
          this.saveQueue();
          ctx.stop();
          ctx.src = res.url;
          ctx.play();
        }
      });
    }
  },

  // 下一首
  playNext() {
    const queue = this.globalData.queue;
    if (!queue || queue.length === 0) {
      this.globalData.isPlaying = false;
      return;
    }
    let next = this.globalData.currentIndex + 1;
    if (next >= queue.length) next = 0;
    this.playSong(next);
  },

  // 上一首
  playPrev() {
    const queue = this.globalData.queue;
    if (!queue || queue.length === 0) return;
    let prev = this.globalData.currentIndex - 1;
    if (prev < 0) prev = queue.length - 1;
    this.playSong(prev);
  },

  // 添加歌曲到队列
  addToQueue(song) {
    const queue = this.globalData.queue;
    const exists = queue.find(s => s.id === song.id && s.source === song.source);
    if (exists) {
      wx.showToast({ title: '歌曲已在队列中', icon: 'none' });
      return false;
    }
    queue.push({
      ...song,
      artist: Array.isArray(song.artist)
        ? song.artist.join(' / ')
        : (typeof song.artist === 'string' ? song.artist : ''),
      votes: 0,
      votedUsers: [],
      pinned: false,
    });
    this.saveQueue();
    if (this.globalData.currentIndex === -1) {
      this.playSong(0);
    }
    return true;
  },

  // ─────────────────────────────────────────────────────────
  // 删除歌曲（核心修复：正在播放时正确处理）
  // ─────────────────────────────────────────────────────────
  removeSong(index) {
    const queue = this.globalData.queue;
    if (index < 0 || index >= queue.length) return;

    const isCurrentSong = (index === this.globalData.currentIndex);

    // 从队列中移除
    queue.splice(index, 1);

    if (queue.length === 0) {
      // 队列空了 → 停止播放
      this.globalData.audioCtx.stop();
      this.globalData.currentIndex = -1;
      this.globalData.isPlaying = false;
      this.saveQueue();
      return;
    }

    if (isCurrentSong) {
      // 删除的是当前播放的歌曲
      // 情况① 删的不是最后一首 → 播放被删歌曲的下一首（index 不变）
      // 情况② 删的是最后一首 → 播放上一首（index - 1）
      let nextIndex = index;
      if (index >= queue.length) {
        nextIndex = queue.length - 1;
      }
      this.globalData.currentIndex = nextIndex;
      const nextSong = queue[nextIndex];
      const ctx = this.globalData.audioCtx;
      if (nextSong && nextSong.url) {
        ctx.stop();
        ctx.src = nextSong.url;
        ctx.play();
      } else {
        const api = require('utils/api');
        api.getSongUrl(nextSong, 320).then(res => {
          if (res.url) {
            queue[nextIndex].url = res.url;
            this.saveQueue();
            ctx.stop();
            ctx.src = res.url;
            ctx.play();
          }
        });
      }
    } else if (index < this.globalData.currentIndex) {
      // 删除的是当前播放之前的歌 → 索引前移
      this.globalData.currentIndex--;
    }

    this.saveQueue();
  },

  // ─────────────────────────────────────────────────────────
  // 置顶歌曲
  // ─────────────────────────────────────────────────────────
  pinSong(index) {
    const queue = this.globalData.queue;
    if (index <= 0 || index >= queue.length) return;
    const current = this.globalData.currentIndex;
    const song = queue.splice(index, 1)[0];
    song.pinned = true;
    const insertAt = current + 1;
    queue.splice(insertAt, 0, song);
    if (index <= current) {
      this.globalData.currentIndex = current - 1;
    }
    this.saveQueue();
  },

  // ─────────────────────────────────────────────────────────
  // 投票
  // ─────────────────────────────────────────────────────────
  voteSong(index, userId) {
    const queue = this.globalData.queue;
    if (index < 0 || index >= queue.length) return { success: false, msg: '歌曲不存在' };
    const song = queue[index];
    if (song.votedUsers && song.votedUsers.includes(userId)) {
      return { success: false, msg: '你已经投过票了' };
    }
    song.votes = (song.votes || 0) + 1;
    song.votedUsers = song.votedUsers || [];
    song.votedUsers.push(userId);
    if (song.votes >= this.globalData.voteThreshold && !song.pinned) {
      this.pinSong(index);
      this.saveQueue();
      return { success: true, pinned: true };
    }
    this.saveQueue();
    return { success: true, pinned: false };
  },
});
