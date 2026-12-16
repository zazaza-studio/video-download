const compression = require("compression");
const { isTikTokUrl, extractTikTokFast } = require("./tiktok");
const { isTwitterUrl, extractTwitterFast } = require("./x");
const { isFacebookUrl, extractFacebookFast } = require("./fb");
const { isInstagramUrl, extractInstagramFast } = require("./ig");
const { isCapCutUrl, extractCapCutFast } = require("./capcut");
const { wrapStats } = require("./db");
const express = require('express');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const https = require('https');

const app = express();
app.use(compression());

// Clean URL & Redirect .html ke tanpa .html
app.use((req, res, next) => {
  if (req.path.endsWith(".html") && req.path !== "/index.html") {
    return res.redirect(301, req.path.slice(0, -5));
  }
  next();
});
app.get(["/about", "/contact", "/privacy", "/terms"], (req, res) => {
  res.redirect(301, "/info" + req.path);
});
app.get(["/tiktok", "/capcut", "/snackvideo", "/facebook", "/instagram", "/twitter"], (req, res) => {
  res.sendFile(path.join(__dirname, "public", req.path + ".html"));
});
app.get("/download", (req, res) => res.sendFile(path.join(__dirname, "public", "download.html")));

// Rute Halaman Bahasa Inggris (/en)
app.get("/en", (req, res) => res.sendFile(path.join(__dirname, "public", "en", "index.html")));
app.get(["/en/about", "/en/contact", "/en/privacy", "/en/terms"], (req, res) => {
  res.redirect(301, "/en/info/" + req.path.replace("/en/", ""));
});
app.get(["/en/tiktok", "/en/capcut", "/en/snackvideo", "/en/facebook", "/en/instagram", "/en/twitter"], (req, res) => {
  const slug = req.path.replace("/en/", "");
  res.sendFile(path.join(__dirname, "public", "en", slug + ".html"));
});
app.get("/en/download", (req, res) => res.sendFile(path.join(__dirname, "public", "en", "download.html")));
app.get(["/en/info/about", "/en/info/contact", "/en/info/privacy", "/en/info/terms"], (req, res) => {
  const slug = req.path.replace("/en/info/", "");
  res.sendFile(path.join(__dirname, "public", "en", "info", slug + ".html"));
});

app.get(["/info/about", "/info/contact", "/info/privacy", "/info/terms"], (req, res) => {
  res.sendFile(path.join(__dirname, "public", req.path + ".html"));
});

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

// Penyimpanan statistik asli & permanen (Upstash Cloud + cadangan file lokal)
const STATS_FILE = path.join(__dirname, 'stats.json');
const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL || '';
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';

let stats = wrapStats({
  startedAt: new Date().toISOString(),
  totalVisits: 0,
  totalChecks: 0,
  totalDownloads: 0,
  byPlatform: {},
  recentLogs: []
});

try {
  if (fs.existsSync(STATS_FILE)) {
    stats = { ...stats, ...JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')) };
  }
} catch (_) {}

function saveLocalStats() {
  try {
    fs.writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2));
  } catch (_) {}
}

async function redisCmd(cmd) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return null;
  try {
    const r = await fetch(UPSTASH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(cmd)
    });
    const d = await r.json();
    return d.result;
  } catch (_) {
    return null;
  }
}

async function syncStatsFromCloud() {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return;
  const [v, c, d] = await Promise.all([
    redisCmd(['GET', 'zk:visits']),
    redisCmd(['GET', 'zk:checks']),
    redisCmd(['GET', 'zk:downloads'])
  ]);
  if (v !== null) stats.totalVisits = Number(v) || 0;
  if (c !== null) stats.totalChecks = Number(c) || 0;
  if (d !== null) stats.totalDownloads = Number(d) || 0;
}
syncStatsFromCloud();

function logActivity(action, platform, title) {
  const cleanPlatform = (platform || 'Video').toUpperCase();
  stats.byPlatform[cleanPlatform] = (stats.byPlatform[cleanPlatform] || 0) + 1;
  stats.recentLogs.unshift({
    waktu: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
    aksi: action,
    platform: cleanPlatform,
    judul: (title || '').slice(0, 50)
  });
  if (stats.recentLogs.length > 25) stats.recentLogs.pop();
  saveLocalStats();
}

// Endpoint anti-tidur
app.get('/ping', (req, res) => {
  res.status(200).send('OK');
});

// Endpoint statistik (Cek laporan pengunjung & download di: https://zkdownloader.web.id/api/stats)
app.get('/api/stats', async (req, res) => {
  await syncStatsFromCloud();
  res.json({
    totalVisits: stats.totalVisits,
    totalChecks: stats.totalChecks,
    totalDownloads: stats.totalDownloads,
    byPlatform: stats.byPlatform,
    recentLogs: stats.recentLogs
  });
});

// Rekam kunjungan pengunjung unik per sesi
app.post('/api/track-visit', async (req, res) => {
  stats.totalVisits += 1;
  saveLocalStats();
  if (UPSTASH_URL && UPSTASH_TOKEN) await redisCmd(['INCR', 'zk:visits']);
  res.json({ totalVisits: stats.totalVisits, totalDownloads: stats.totalDownloads });
});

// Tambah hitungan download
app.post('/api/track-download', async (req, res) => {
  stats.totalDownloads += 1;
  saveLocalStats();
  if (UPSTASH_URL && UPSTASH_TOKEN) await redisCmd(['INCR', 'zk:downloads']);
  res.json({ totalDownloads: stats.totalDownloads });
});

function getYtDlpCmd() {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const possiblePaths = [
      path.join(__dirname, 'yt-dlp.exe'),
      path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe')
    ];
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) return p;
    }
  }
  return 'yt-dlp';
}

const YTDLP_CMD = getYtDlpCmd();

function getEnvWithFfmpeg() {
  const env = { ...process.env };
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const wingetLinks = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links');
    env.PATH = `${__dirname};${wingetLinks};${env.PATH || ''}`;
  }
  return env;
}

function isYoutubeUrl(rawUrl) {
  return /(youtube\.com|youtu\.be)/i.test(rawUrl);
}

// Bersihkan nama file agar aman di semua OS & browser
function sanitizeFilename(rawName, fallbackExt) {
  const clean = (rawName || '')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);

  if (!clean) {
    return `ZK-Downloader-${Math.floor(1000 + Math.random() * 9000)}.${fallbackExt}`;
  }
  if (!clean.toLowerCase().endsWith(`.${fallbackExt}`)) {
    return `${clean}.${fallbackExt}`;
  }
  return clean;
}

// Stream langsung dari CDN sumber (TikTok, IG, FB, X, Snack Video) ke browser user tanpa menumpuk file di server
function pipeRemoteMedia(mediaUrl, reqHeaders, res, filename, contentType, onFallback, redirectCount = 0) {
  if (redirectCount > 5) {
    return onFallback();
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(mediaUrl);
  } catch {
    return onFallback();
  }

  const client = parsedUrl.protocol === 'https:' ? https : http;
  const headers = {
    'User-Agent': (reqHeaders && reqHeaders['user-agent']) || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': '*/*',
    'Referer': `${parsedUrl.protocol}//${parsedUrl.host}/`
  };

  if (reqHeaders) {
    Object.entries(reqHeaders).forEach(([k, v]) => {
      if (k.toLowerCase() !== 'host' && v) headers[k] = v;
    });
  }

  const upstreamReq = client.get(mediaUrl, { headers, timeout: 15000 }, (upstreamRes) => {
    // Ikuti redirect 301/302/307/308 dari CDN
    if ([301, 302, 303, 307, 308].includes(upstreamRes.statusCode) && upstreamRes.headers.location) {
      upstreamRes.resume();
      const nextUrl = new URL(upstreamRes.headers.location, mediaUrl).toString();
      return pipeRemoteMedia(nextUrl, reqHeaders, res, filename, contentType, onFallback, redirectCount + 1);
    }

    if (upstreamRes.statusCode !== 200 && upstreamRes.statusCode !== 206) {
      upstreamRes.resume();
      return onFallback();
    }

    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', upstreamRes.headers['content-type'] || contentType);
    if (upstreamRes.headers['content-length']) {
      res.setHeader('Content-Length', upstreamRes.headers['content-length']);
    }

    upstreamRes.pipe(res);
  });

  upstreamReq.on('timeout', () => {
    upstreamReq.destroy();
    if (!res.headersSent) onFallback();
  });

  upstreamReq.on('error', () => {
    if (!res.headersSent) onFallback();
  });
}

// Cache 15 menit menyimpan hasil analisis & direct URL untuk semua platform
const formatCache = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of formatCache) {
    if (now - val.time > 900000) formatCache.delete(key);
  }
}, 600000);

function isSnackVideoUrl(rawUrl) {
  return /(snackvideo\.com|sck\.io)/i.test(rawUrl);
}

// Ambil teks halaman HTML sambil mengikuti redirect s.snackvideo.com -> www.snackvideo.com
function fetchHtmlWithRedirects(targetUrl, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (redirectCount > 6) return reject(new Error('Terlalu banyak redirect Snack Video.'));

    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      return reject(new Error('URL Snack Video tidak valid.'));
    }

    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(
      targetUrl,
      {
        timeout: 12000,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
          'Referer': 'https://www.snackvideo.com/'
        }
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          return resolve(fetchHtmlWithRedirects(nextUrl, redirectCount + 1));
        }

        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 2 * 1024 * 1024) req.destroy();
        });
        res.on('end', () => resolve({ html: body, finalUrl: targetUrl }));
      }
    );

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timeout mengambil halaman Snack Video.'));
    });
    req.on('error', reject);
  });
}

// Ekstraktor khusus Snack Video (mendukung s.snackvideo.com & tanpa watermark)
async function extractSnackVideo(videoUrl) {
  const { html } = await fetchHtmlWithRedirects(videoUrl);

  let mp4Url = '';
  let title = '';
  let thumbnail = '';
  let uploader = 'Kreator Snack Video';
  let duration = 0;

  // 1. Cek JSON-LD VideoObject
  const ldMatches = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const tag of ldMatches) {
    try {
      const rawJson = tag.replace(/<script[^>]*>|<\/script>/gi, '').trim();
      const parsed = JSON.parse(rawJson);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item['@type'] === 'VideoObject' && item.contentUrl) {
          mp4Url = item.contentUrl;
          title = item.name || item.description || title;
          thumbnail = Array.isArray(item.thumbnailUrl) ? item.thumbnailUrl[0] : (item.thumbnailUrl || thumbnail);
          if (item.author && item.author.name) uploader = item.author.name;
        }
      }
    } catch (_) {}
  }

  // 2. Cek meta og:video / video_url / contentUrl di script halaman
  if (!mp4Url) {
    const ogVideo =
      html.match(/<meta[^>]+property=["']og:video(?::url|:secure_url)?["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:video(?::url|:secure_url)?["']/i);
    if (ogVideo && ogVideo[1]) {
      mp4Url = ogVideo[1].replace(/&amp;/g, '&');
    }
  }

  if (!mp4Url) {
    const jsonVideoMatch = html.match(/"(?:contentUrl|videoUrl|playUrl|srcNoMark)"\s*:\s*"(https?:[^"]+\.mp4[^"]*)"/i);
    if (jsonVideoMatch && jsonVideoMatch[1]) {
      mp4Url = jsonVideoMatch[1].replace(/\\u002F/g, '/').replace(/\\/g, '');
    }
  }

  if (!mp4Url) {
    throw new Error('URL MP4 Snack Video tidak ditemukan.');
  }

  // Ambil judul & thumbnail cadangan dari meta tag
  if (!title) {
    const ogTitle =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<title>([^<]+)<\/title>/i);
    title = ogTitle ? ogTitle[1].replace(/\s*-\s*SnackVideo.*$/i, '').trim() : 'Video Snack Video';
  }

  if (!thumbnail) {
    const ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    if (ogImg && ogImg[1]) thumbnail = ogImg[1].replace(/&amp;/g, '&');
  }

  return {
    title: title || 'Video Snack Video',
    thumbnail,
    duration,
    uploader,
    platform: 'Snack Video',
    mp4Url
  };
}

// 1. Ambil Detail Video & Direct CDN Link (TikTok, IG, FB, X, Snack Video)
app.get('/api/formats', async (req, res) => {
  const videoUrl = (req.query.url || '').trim();
  if (!videoUrl) return res.status(400).json({ error: 'URL video wajib diisi.' });

  if (isYoutubeUrl(videoUrl)) {
    return res.status(400).json({
      error: 'Platform ini tidak didukung. Silakan gunakan tautan dari TikTok, Instagram, Facebook, X, atau Snack Video.'
    });
  }

  const cached = formatCache.get(videoUrl);
  if (cached && Date.now() - cached.time < 900000) {
    return res.json({ ...cached.publicData, totalDownloads: stats.totalDownloads });
  }

  // Jalur khusus CapCut agar cepat & tanpa watermark
  if (isCapCutUrl(videoUrl)) {
    try {
      const cc = await extractCapCutFast(videoUrl);
      const selectedFormats = [
        { height: 720, resolution: "HD Tanpa Watermark (MP4)", ext: "mp4", sizeBytes: 0, sizeText: "Cepat" }
      ];
      const directStreamMap = {
        720: { url: cc.hdUrl, headers: { "User-Agent": "Mozilla/5.0", "Referer": "https://www.capcut.com/" }, isNoWatermark: true, sizeBytes: 0 }
      };
      stats.totalChecks += 1;
      if (UPSTASH_URL && UPSTASH_TOKEN) redisCmd(["INCR", "zk:checks"]);
      logActivity("Cek Link", "CapCut", cc.title);
      const publicData = {
        title: cc.title,
        thumbnail: cc.thumbnail,
        duration: cc.duration,
        uploader: cc.uploader,
        platform: "CapCut",
        formats: selectedFormats
      };
      formatCache.set(videoUrl, {
        time: Date.now(),
        publicData,
        directStreamMap,
        bestAudioStream: { url: cc.hdUrl, headers: { "User-Agent": "Mozilla/5.0", "Referer": "https://www.capcut.com/" }, abr: 128 }
      });
      return res.json({ ...publicData, totalDownloads: stats.totalDownloads });
    } catch (ccErr) {
      console.warn("CapCut fast extractor fallback:", ccErr.message);
    }
  }

  // Jalur khusus Instagram agar cepat (1-2 detik) tanpa menunggu yt-dlp
  if (isInstagramUrl(videoUrl)) {
    try {
      const ig = await extractInstagramFast(videoUrl);
      const selectedFormats = [
        { height: 720, resolution: "HD (MP4)", ext: "mp4", sizeBytes: 0, sizeText: "Cepat" }
      ];
      const directStreamMap = {
        720: { url: ig.hdUrl, headers: { "User-Agent": "Mozilla/5.0", "Referer": "https://www.instagram.com/" }, isNoWatermark: true, sizeBytes: 0 }
      };
      stats.totalChecks += 1;
      if (UPSTASH_URL && UPSTASH_TOKEN) redisCmd(["INCR", "zk:checks"]);
      logActivity("Cek Link", "Instagram", ig.title);
      const publicData = {
        title: ig.title,
        thumbnail: ig.thumbnail,
        duration: ig.duration,
        uploader: ig.uploader,
        platform: "Instagram",
        formats: selectedFormats
      };
      formatCache.set(videoUrl, {
        time: Date.now(),
        publicData,
        directStreamMap,
        bestAudioStream: { url: ig.hdUrl, headers: { "User-Agent": "Mozilla/5.0", "Referer": "https://www.instagram.com/" }, abr: 128 }
      });
      return res.json({ ...publicData, totalDownloads: stats.totalDownloads });
    } catch (igErr) {
      console.warn("Jalur cepat Instagram fallback ke yt-dlp:", igErr.message);
    }
  }

  // Jalur khusus Facebook agar cepat (1-2 detik) tanpa menunggu yt-dlp
  if (isFacebookUrl(videoUrl)) {
    try {
      const fb = await extractFacebookFast(videoUrl);
      const selectedFormats = [];
      const directStreamMap = {};
      if (fb.hdUrl) {
        selectedFormats.push({ height: 720, resolution: "HD (720p)", ext: "mp4", sizeBytes: 0, sizeText: "Cepat" });
        directStreamMap[720] = { url: fb.hdUrl, headers: { "User-Agent": "Mozilla/5.0" }, isNoWatermark: true, sizeBytes: 0 };
      }
      if (fb.sdUrl) {
        selectedFormats.push({ height: 360, resolution: "SD (360p)", ext: "mp4", sizeBytes: 0, sizeText: "Hemat Kuota" });
        directStreamMap[360] = { url: fb.sdUrl, headers: { "User-Agent": "Mozilla/5.0" }, isNoWatermark: true, sizeBytes: 0 };
      }
      stats.totalChecks += 1;
      if (UPSTASH_URL && UPSTASH_TOKEN) redisCmd(["INCR", "zk:checks"]);
      logActivity("Cek Link", "Facebook", fb.title);
      const publicData = {
        title: fb.title,
        thumbnail: fb.thumbnail,
        duration: fb.duration,
        uploader: fb.uploader,
        platform: "Facebook",
        formats: selectedFormats
      };
      const bestUrl = fb.hdUrl || fb.sdUrl;
      formatCache.set(videoUrl, {
        time: Date.now(),
        publicData,
        directStreamMap,
        bestAudioStream: { url: bestUrl, headers: { "User-Agent": "Mozilla/5.0" }, abr: 128 }
      });
      return res.json({ ...publicData, totalDownloads: stats.totalDownloads });
    } catch (fbErr) {
      console.warn("Jalur cepat Facebook fallback ke yt-dlp:", fbErr.message);
    }
  }

  // Jalur khusus X (Twitter) agar cepat (1 detik) tanpa menunggu yt-dlp
  if (isTwitterUrl(videoUrl)) {
    try {
      const tw = await extractTwitterFast(videoUrl);
      const selectedFormats = [];
      const directStreamMap = {};
      if (tw.hdUrl) {
        selectedFormats.push({ height: 720, resolution: "HD (720p)", ext: "mp4", sizeBytes: 0, sizeText: "Cepat" });
        directStreamMap[720] = { url: tw.hdUrl, headers: { "User-Agent": "Mozilla/5.0" }, isNoWatermark: true, sizeBytes: 0 };
      }
      if (tw.sdUrl) {
        selectedFormats.push({ height: 360, resolution: "SD (360p)", ext: "mp4", sizeBytes: 0, sizeText: "Hemat Kuota" });
        directStreamMap[360] = { url: tw.sdUrl, headers: { "User-Agent": "Mozilla/5.0" }, isNoWatermark: true, sizeBytes: 0 };
      }
      stats.totalChecks += 1;
      if (UPSTASH_URL && UPSTASH_TOKEN) redisCmd(["INCR", "zk:checks"]);
      logActivity("Cek Link", "X (Twitter)", tw.title);
      const publicData = {
        title: tw.title,
        thumbnail: tw.thumbnail,
        duration: tw.duration,
        uploader: tw.uploader,
        platform: "X (Twitter)",
        formats: selectedFormats
      };
      const bestUrl = tw.hdUrl || tw.sdUrl;
      formatCache.set(videoUrl, {
        time: Date.now(),
        publicData,
        directStreamMap,
        bestAudioStream: { url: bestUrl, headers: { "User-Agent": "Mozilla/5.0" }, abr: 128 }
      });
      return res.json({ ...publicData, totalDownloads: stats.totalDownloads });
    } catch (twErr) {
      console.warn("Jalur cepat X/Twitter fallback ke yt-dlp:", twErr.message);
    }
  }

  // Jalur khusus TikTok agar cepat (1 detik) tanpa watermark
  if (isTikTokUrl(videoUrl)) {
    try {
      const tt = await extractTikTokFast(videoUrl);
      const selectedFormats = [];
      const directStreamMap = {};
      if (tt.hdUrl) {
        selectedFormats.push({ height: 720, resolution: "HD Tanpa Watermark", ext: "mp4", sizeBytes: 0, sizeText: "Tanpa Watermark" });
        directStreamMap[720] = { url: tt.hdUrl, headers: { "User-Agent": "Mozilla/5.0" }, isNoWatermark: true, sizeBytes: 0 };
      }
      if (tt.sdUrl) {
        selectedFormats.push({ height: 480, resolution: "Hemat Kuota", ext: "mp4", sizeBytes: 0, sizeText: "Tanpa Watermark" });
        directStreamMap[480] = { url: tt.sdUrl, headers: { "User-Agent": "Mozilla/5.0" }, isNoWatermark: true, sizeBytes: 0 };
      }
      stats.totalChecks += 1;
      if (UPSTASH_URL && UPSTASH_TOKEN) redisCmd(["INCR", "zk:checks"]);
      logActivity("Cek Link", "TikTok", tt.title);
      const publicData = {
        title: tt.title,
        thumbnail: tt.thumbnail,
        duration: tt.duration,
        uploader: tt.uploader,
        platform: "TikTok",
        formats: selectedFormats
      };
      const bestAudio = tt.audioUrl || tt.hdUrl || tt.sdUrl;
      formatCache.set(videoUrl, {
        time: Date.now(),
        publicData,
        directStreamMap,
        bestAudioStream: { url: bestAudio, headers: { "User-Agent": "Mozilla/5.0" }, abr: 128 }
      });
      return res.json({ ...publicData, totalDownloads: stats.totalDownloads });
    } catch (ttErr) {
      console.warn("Jalur cepat TikTok fallback ke yt-dlp:", ttErr.message);
    }
  }

  // Jalur khusus Snack Video (s.snackvideo.com & snackvideo.com) agar cepat tanpa bergantung yt-dlp
  if (isSnackVideoUrl(videoUrl)) {
    try {
      const sv = await extractSnackVideo(videoUrl);
      const selectedFormats = [
        {
          height: 720,
          resolution: 'Kualitas Sedang',
          ext: 'mp4',
          sizeBytes: 0,
          sizeText: 'Tanpa Watermark'
        }
      ];

      stats.totalChecks += 1;
      if (UPSTASH_URL && UPSTASH_TOKEN) redisCmd(['INCR', 'zk:checks']);
      logActivity('Cek Link', 'Snack Video', sv.title);

      const publicData = {
        title: sv.title,
        thumbnail: sv.thumbnail,
        duration: sv.duration,
        uploader: sv.uploader,
        platform: 'Snack Video',
        formats: selectedFormats
      };

      const streamHeaders = {
        'Referer': 'https://www.snackvideo.com/',
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'
      };

      formatCache.set(videoUrl, {
        time: Date.now(),
        publicData,
        directStreamMap: {
          720: {
            url: sv.mp4Url,
            headers: streamHeaders,
            isNoWatermark: true,
            sizeBytes: 0
          }
        },
        bestAudioStream: {
          url: sv.mp4Url,
          headers: streamHeaders,
          abr: 128
        }
      });

      return res.json({ ...publicData, totalDownloads: stats.totalDownloads });
    } catch (svErr) {
      console.warn('Ekstraktor langsung Snack Video gagal, lanjut fallback yt-dlp:', svErr.message);
      // Lanjut ke yt-dlp di bawah jika diperlukan
    }
  }

  execFile(
    YTDLP_CMD,
    [
      '--dump-single-json',
      '--no-playlist',
      '--no-warnings',
      '--no-check-certificates',
      '--geo-bypass',
      "--socket-timeout", "8", "--no-check-formats", "--extractor-retries", "1", "--retries", "1",
      '--force-ipv4',
      videoUrl
    ],
    { maxBuffer: 1024 * 1024 * 25, timeout: 20000, env: getEnvWithFfmpeg() },
    (err, stdout, stderr) => {
      if (err) {
        console.error('yt-dlp error:', stderr || err.message);
        return res.status(500).json({
          error: 'Gagal mengambil data video. Pastikan tautan dari TikTok, Instagram, Facebook, X, atau Snack Video bersifat publik.'
        });
      }

      try {
        const info = JSON.parse(stdout);
        const rawFormats = info.formats || [];
        const resolutionMap = new Map();
        const directStreamMap = {};
        let bestAudioStream = null;

        rawFormats.forEach((f) => {
          const isValidHttp =
            typeof f.url === 'string' &&
            (f.url.startsWith('https://') || f.url.startsWith('http://')) &&
            !f.url.includes('.m3u8') &&
            !f.url.includes('.mpd');

          // Simpan jalur audio langsung terbaik untuk download MP3/M4A instan
          if ((!f.vcodec || f.vcodec === 'none') && f.acodec && f.acodec !== 'none' && isValidHttp) {
            const abr = f.abr || f.tbr || 0;
            if (!bestAudioStream || abr > bestAudioStream.abr) {
              bestAudioStream = {
                url: f.url,
                headers: f.http_headers || info.http_headers || {},
                abr
              };
            }
          }

          // Proses format video
          if (f.vcodec && f.vcodec !== 'none' && f.height) {
            const resLabel = `${f.height}p`;
            const sizeBytes = f.filesize || f.filesize_approx || 0;
            const existing = resolutionMap.get(resLabel);

            const hasAudio = f.acodec && f.acodec !== 'none';
            const isDirectMp4 = f.ext === 'mp4' && hasAudio && isValidHttp;

            // Prioritaskan versi Tanpa Watermark untuk TikTok & Snack Video
            const formatTag = `${f.format_id || ''} ${f.format_note || ''} ${f.format || ''}`.toLowerCase();
            const isNoWatermark = !formatTag.includes('watermark') && !/\bwm\b/.test(formatTag);

            if (isDirectMp4) {
              const currentSaved = directStreamMap[f.height];
              if (!currentSaved || (isNoWatermark && !currentSaved.isNoWatermark) || sizeBytes > currentSaved.sizeBytes) {
                directStreamMap[f.height] = {
                  url: f.url,
                  headers: f.http_headers || info.http_headers || {},
                  isNoWatermark,
                  sizeBytes
                };
              }
            }

            const shouldReplace =
              !existing ||
              (isDirectMp4 && !existing.hasDirect) ||
              (isDirectMp4 && existing.hasDirect && isNoWatermark && !existing.isNoWatermark) ||
              (isDirectMp4 && existing.hasDirect && isNoWatermark === existing.isNoWatermark && sizeBytes > existing.sizeBytes) ||
              (!existing.hasDirect && f.ext === 'mp4' && sizeBytes > existing.sizeBytes);

            if (shouldReplace) {
              resolutionMap.set(resLabel, {
                height: f.height,
                resolution: resLabel,
                ext: 'mp4',
                sizeBytes,
                sizeText: sizeBytes > 0 ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB` : 'Auto',
                hasDirect: isDirectMp4,
                isNoWatermark
              });
            }
          }
        });

        // Cadangan jika info.url langsung tersedia di root JSON (sering terjadi di IG/FB/Snack Video)
        if (
          Object.keys(directStreamMap).length === 0 &&
          typeof info.url === 'string' &&
          info.url.startsWith('http') &&
          !info.url.includes('.m3u8')
        ) {
          const fallbackHeight = info.height || 720;
          directStreamMap[fallbackHeight] = {
            url: info.url,
            headers: info.http_headers || {},
            isNoWatermark: true,
            sizeBytes: info.filesize || info.filesize_approx || 0
          };
          if (resolutionMap.size === 0) {
            resolutionMap.set(`${fallbackHeight}p`, {
              height: fallbackHeight,
              resolution: `${fallbackHeight}p`,
              ext: 'mp4',
              sizeBytes: info.filesize || info.filesize_approx || 0,
              sizeText: 'Auto',
              hasDirect: true,
              isNoWatermark: true
            });
          }
        }

        const allFormats = Array.from(resolutionMap.values()).sort((a, b) => b.height - a.height);
        const selectedFormats = [];

        if (allFormats.length === 0) {
          selectedFormats.push({
            height: 720,
            resolution: 'Kualitas Sedang',
            ext: 'mp4',
            sizeBytes: 0,
            sizeText: 'Cocok untuk Status'
          });
        } else if (allFormats.length === 1) {
          selectedFormats.push({
            height: allFormats[0].height,
            resolution: 'Kualitas Sedang',
            ext: 'mp4',
            sizeBytes: allFormats[0].sizeBytes,
            sizeText: allFormats[0].sizeText
          });
        } else {
          const mediumCandidate =
            allFormats.find((f) => f.height <= 720 && f.height >= 480) ||
            allFormats[Math.floor(allFormats.length / 2)];

          const lowestCandidate = allFormats[allFormats.length - 1];

          selectedFormats.push({
            height: mediumCandidate.height,
            resolution: 'Kualitas Sedang',
            ext: 'mp4',
            sizeBytes: mediumCandidate.sizeBytes,
            sizeText: mediumCandidate.sizeText
          });

          if (lowestCandidate.height !== mediumCandidate.height) {
            selectedFormats.push({
              height: lowestCandidate.height,
              resolution: 'Hemat Kuota',
              ext: 'mp4',
              sizeBytes: lowestCandidate.sizeBytes,
              sizeText: lowestCandidate.sizeText
            });
          }
        }

        let platformName = (info.extractor_key || 'Video').replace(/IE$/i, '');
        if (/snackvideo/i.test(platformName) || /(snackvideo\.com|sck\.io)/i.test(videoUrl)) {
          platformName = 'Snack Video';
        } else if (/twitter/i.test(platformName)) {
          platformName = 'X (Twitter)';
        }

        stats.totalChecks += 1;
        if (UPSTASH_URL && UPSTASH_TOKEN) redisCmd(['INCR', 'zk:checks']);
        logActivity('Cek Link', platformName, info.title);

        const publicData = {
          title: info.title || 'Video Tanpa Judul',
          thumbnail: info.thumbnail || '',
          duration: info.duration || 0,
          uploader: info.uploader || info.channel || 'Kreator',
          platform: platformName,
          formats: selectedFormats
        };

        formatCache.set(videoUrl, {
          time: Date.now(),
          publicData,
          directStreamMap,
          bestAudioStream
        });

        res.json({ ...publicData, totalDownloads: stats.totalDownloads });
      } catch {
        res.status(500).json({ error: 'Gagal memproses daftar resolusi video.' });
      }
    }
  );
});

// 2. Download Super Cepat via Direct Stream Pipe (Fallback ke yt-dlp jika perlu merge)
app.get('/api/download', (req, res) => {
  const videoUrl = (req.query.url || '').trim();
  const height = req.query.height;
  const requestedFilename = req.query.filename;

  if (!videoUrl || isYoutubeUrl(videoUrl)) {
    return res.status(400).send('URL tidak didukung.');
  }

  stats.totalDownloads += 1;
  saveLocalStats();
  if (UPSTASH_URL && UPSTASH_TOKEN) redisCmd(['INCR', 'zk:downloads']);

  const isAudio = height === 'mp3';
  const numHeight = Number(height);
  const ext = isAudio ? 'm4a' : 'mp4';
  const safeFilename = sanitizeFilename(requestedFilename, ext);
  const contentType = isAudio ? 'audio/mp4' : 'video/mp4';

  const runYtDlpFallback = () => {
    if (res.headersSent) return;

    const env = getEnvWithFfmpeg();
    const uniqueId = Math.floor(1000 + Math.random() * 9000);
    const tempFile = path.join(os.tmpdir(), `zk-downloader-${Date.now()}-${uniqueId}.${ext}`);

    let args = [];
    if (isAudio) {
      args = [
        '-f', 'bestaudio[ext=m4a]/bestaudio',
        '--no-playlist',
        '--no-warnings',
        '--no-check-certificates',
        '--force-ipv4',
        '-o', tempFile,
        videoUrl
      ];
    } else if (!isNaN(numHeight)) {
      args = [
        '-f', `best[height<=${numHeight}][ext=mp4]/best[height<=${numHeight}]/bestvideo[height<=${numHeight}][ext=mp4]+bestaudio[ext=m4a]/best`,
        '--merge-output-format', 'mp4',
        '--no-playlist',
        '--no-warnings',
        '--no-check-certificates',
        '--force-ipv4',
        '-o', tempFile,
        videoUrl
      ];
    } else {
      args = [
        '-f', 'best[ext=mp4]/best',
        '--no-playlist',
        '--no-warnings',
        '--no-check-certificates',
        '--force-ipv4',
        '-o', tempFile,
        videoUrl
      ];
    }

    execFile(YTDLP_CMD, args, { env, maxBuffer: 1024 * 1024 * 50 }, (err, stdout, stderr) => {
      if (err || !fs.existsSync(tempFile) || fs.statSync(tempFile).size === 0) {
        console.error('Download gagal:', stderr || err);
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        return res.status(500).send('Gagal mengunduh file. Pastikan video bersifat publik.');
      }

      res.download(tempFile, safeFilename, (sendErr) => {
        fs.unlink(tempFile, () => {});
        if (sendErr) console.error('Send error:', sendErr);
      });
    });
  };

  // Cek apakah direct URL video/audio sudah tersimpan di cache hasil /api/formats tadi
  const cached = formatCache.get(videoUrl);
  if (cached && Date.now() - cached.time < 900000) {
    if (isAudio && cached.bestAudioStream && cached.bestAudioStream.url) {
      return pipeRemoteMedia(
        cached.bestAudioStream.url,
        cached.bestAudioStream.headers,
        res,
        safeFilename,
        contentType,
        runYtDlpFallback
      );
    }

    if (!isAudio && cached.directStreamMap) {
      const availableHeights = Object.keys(cached.directStreamMap).map(Number);
      let chosenStream = cached.directStreamMap[numHeight];

      if (!chosenStream && availableHeights.length > 0) {
        const closest = availableHeights.sort((a, b) => Math.abs(a - numHeight) - Math.abs(b - numHeight))[0];
        chosenStream = cached.directStreamMap[closest];
      }

      if (chosenStream && chosenStream.url) {
        return pipeRemoteMedia(
          chosenStream.url,
          chosenStream.headers,
          res,
          safeFilename,
          contentType,
          runYtDlpFallback
        );
      }
    }
  }

  // Jika belum ada di cache atau format perlu merge audio+video, jalankan yt-dlp
  runYtDlpFallback();
});

// Custom 404 Handler
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ success: false, message: "Endpoint API tidak ditemukan" });
  }
  res.status(404).sendFile(path.join(__dirname, "public", "404.html"));
});

app.listen(PORT, () => {
  console.log(`Server ZK Downloader aktif di http://localhost:${PORT}`);
});
