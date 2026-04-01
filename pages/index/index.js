// pages/index/index.js
const { genUserId } = require('../../utils/api');
const app = getApp();

Page({
  data: {
    nickname: '',
    showInput: false,
    pendingRole: ''
  },

  onLoad() {
    // 检查是否已有用户信息
    const saved = wx.getStorageSync('jukebox_user');
    if (saved && saved.nickname) {
      app.globalData.nickname = saved.nickname;
      app.globalData.userId = saved.userId;
    }
  },

  onNicknameInput(e) {
    this.setData({ nickname: e.detail.value });
  },

  chooseRole(e) {
    const role = e.currentTarget.dataset.role;
    const saved = wx.getStorageSync('jukebox_user');
    if (saved && saved.nickname) {
      app.globalData.role = role;
      wx.navigateTo({ url: `/pages/${role}/${role}` });
    } else {
      this.setData({ showInput: true, pendingRole: role });
    }
  },

  confirmNickname() {
    const name = this.data.nickname.trim();
    if (!name) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }
    const userId = genUserId();
    app.globalData.nickname = name;
    app.globalData.userId = userId;
    app.globalData.role = this.data.pendingRole;
    wx.setStorageSync('jukebox_user', { nickname: name, userId });
    this.setData({ showInput: false });
    wx.navigateTo({ url: `/pages/${this.data.pendingRole}/${this.data.pendingRole}` });
  },

  cancelInput() {
    this.setData({ showInput: false, pendingRole: '' });
  }
});
