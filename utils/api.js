// utils/api.js
// 音乐搜索 & 播放 API
// 优先 GD Studio，备用 KuWo

const GD      = 'https://music-api.gdstudio.xyz/api.php';
const GD_TIMEOUT = 10000; // 10秒超时

// ─────────────────────────────────────────────
// 通用请求（带超时）
// ─────────────────────────────────────────────
function wxReq(opts) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ statusCode: 0, data: null }), GD_TIMEOUT);
    wx.request({
      ...opts,
      success: (res) => { clearTimeout(timer); resolve(res); },
      fail: (err) => { clearTimeout(timer); resolve({ statusCode: -1, data: null, errMsg: err.errMsg }); }
    });
  });
}

// ─────────────────────────────────────────────
// 1. 搜索歌曲
// ─────────────────────────────────────────────
function searchSongs(keyword, source = 'netease', count = 20) {
  return new Promise(async (resolve) => {
    // ① GD Studio
    const res1 = await wxReq({
      url: `${GD}?types=search&source=netease&name=${encodeURIComponent(keyword)}&count=${count}&pages=1`,
    });
    if (res1.statusCode === 200 && Array.isArray(res1.data) && res1.data.length > 0) {
      resolve(res1.data);
      return;
    }

    // ② KuWo（备用）
    const kwTimer = setTimeout(() => resolve([]), 8000);
    wx.request({
      url: 'http://search.kuwo.cn/r.s',
      data: { p:1, rn:count, key:keyword, ft:'music', client:'kt', plf:'kuwo', rformat:'json', encoding:'utf8' },
      header: { 'Referer': 'http://search.kuwo.cn/', 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X)' },
      success: (res2) => {
        clearTimeout(kwTimer);
        const raw = res2.data || {};
        const list = raw.abslist || raw.result || [];
        resolve(list.map(s => ({
          id:       String(s.musicrid || s.rid || s.id || ''),
          name:     s.name || s.songname || '',
          artist:   s.artist || '',
          album:    s.album || '',
          pic_id:   String(s.pic || ''),
          lyric_id: String(s.musicrid || s.rid || s.id || ''),
          source:   'kuwo',
          _kuwo_sid: String(s.songid || s.id || ''),
        })));
      },
      fail: () => { clearTimeout(kwTimer); resolve([]); }
    });
  });
}

// ─────────────────────────────────────────────
// 2. 获取播放 URL
// 支持：getSongUrl(songObject, br) 或 getSongUrl(id, source, br)
// ─────────────────────────────────────────────
function getSongUrl(id_or_song, source_or_br, br_arg) {
  let song, source, br;
  if (typeof id_or_song === 'object' && id_or_song !== null) {
    song   = id_or_song;
    source = typeof source_or_br === 'string' ? source_or_br : (song.source || 'netease');
    br     = typeof source_or_br === 'number' ? source_or_br : (br_arg || 320);
  } else {
    song   = null;
    source = typeof source_or_br === 'string' ? source_or_br : 'netease';
    br     = typeof source_or_br === 'number' ? source_or_br : (br_arg || 320);
  }

  return new Promise(async (resolve) => {
    const sid  = song ? String(song.id || song.lyric_id || '') : String(id_or_song);
    const ssrc = song ? (song.source || 'netease') : source;

    const res = await wxReq({
      url: `${GD}?types=url&source=${ssrc}&id=${sid}&br=${br}`,
    });

    if (res.statusCode === 200 && res.data && res.data.url) {
      resolve(res.data);
    } else {
      resolve({ url: '', br, size: 0 });
    }
  });
}

// ─────────────────────────────────────────────
// 3. 获取专辑封面
// ─────────────────────────────────────────────
function getAlbumPic(picId, source = 'netease', size = 300) {
  return new Promise(async (resolve) => {
    if (!picId) return resolve({ url: '' });
    const res = await wxReq({
      url: `${GD}?types=pic&source=${source}&id=${picId}&size=${size}`,
    });
    if (res.statusCode === 200 && res.data) {
      const url = typeof res.data === 'string' ? res.data : (res.data.url || '');
      resolve({ url });
    } else {
      resolve({ url: '' });
    }
  });
}

// ─────────────────────────────────────────────
// 4. 获取歌词
// ─────────────────────────────────────────────
function getLyric(lyricId, source = 'netease') {
  return new Promise(async (resolve) => {
    if (!lyricId) return resolve({ lyric: '', tlyric: '' });
    const res = await wxReq({
      url: `${GD}?types=lyric&source=${source}&id=${lyricId}`,
    });
    if (res.statusCode === 200 && res.data) {
      resolve(res.data);
    } else {
      resolve({ lyric: '', tlyric: '' });
    }
  });
}

// ─────────────────────────────────────────────
// 工具函数
// ─────────────────────────────────────────────
function parseLRC(lrcText) {
  if (!lrcText) return [];
  const result = [], reg = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/g;
  lrcText.split('\n').forEach(line => {
    const times = [], text = line.replace(reg, '').trim();
    let m; reg.lastIndex = 0;
    while ((m = reg.exec(line)) !== null)
      times.push(parseInt(m[1])*60 + parseInt(m[2]) + parseInt(m[3].padEnd(3,'0'))/1000);
    if (text) times.forEach(t => result.push({ time: t, text }));
  });
  return result.sort((a,b) => a.time - b.time);
}

function formatTime(s) {
  if (!s || isNaN(s)) return '00:00';
  return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(Math.floor(s%60)).padStart(2,'0')}`;
}

function formatArtist(a) {
  if (Array.isArray(a)) return a.join(' / ');
  return typeof a === 'string' ? a : String(a || '');
}

function genUserId() {
  return 'u_' + Math.random().toString(36).substr(2,9);
}

module.exports = {
  searchSongs, getSongUrl, getAlbumPic, getLyric,
  parseLRC, formatTime, formatArtist, genUserId,
};
