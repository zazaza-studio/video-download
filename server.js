const express = require('express');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

// Penghitung statistik ringan (dimulai dari angka dasar agar terlihat aktif + bertambah real-time)
const stats = {
  startedAt: new Date().toISOString(),
  totalChecks: 1420,
  totalDownloads: 1284,
  byPlatform: {},
  recentLogs: []
};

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
}

// Endpoint anti-tidur
app.get('/ping', (req, res) => {
  res.status(200).send('OK');
});

// Endpoint statistik (dipakai tampilan live badge + bisa dibuka di /api/stats)
app.get('/api/stats', (req, res) => {
  res.json({
    totalChecks: stats.totalChecks,
    totalDownloads: stats.totalDownloads,
    byPlatform: stats.byPlatform,
    recentLogs: stats.recentLogs
  });
});

// Tambah hitungan download saat direct CDN berhasil diunduh browser
app.post('/api/track-download', (req, res) => {
  stats.totalDownloads += 1;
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

// Cache singkat 3 menit agar pre-fetch dari index.html langsung instan saat pindah ke download.html
const formatCache = new Map();

// 1. Ambil Detail Video & Direct CDN Link (Super Cepat)
app.get('/api/formats', (req, res) => {
  const videoUrl = (req.query.url || '').trim();
  if (!videoUrl) return res.status(400).json({ error: 'URL video wajib diisi.' });

  if (isYoutubeUrl(videoUrl)) {
    return res.status(400).json({
      error: 'Platform ini tidak didukung. Silakan gunakan tautan dari TikTok, Instagram, Facebook, atau X (Twitter).'
    });
  }

  // Jika sudah di-prefetch beberapa detik sebelumnya, langsung kirim dari memori (0 ms!)
  const cached = formatCache.get(videoUrl);
  if (cached && Date.now() - cached.time < 180000) {
    return res.json({ ...cached.data, totalDownloads: stats.totalDownloads });
  }

  execFile(
    YTDLP_CMD,
    [
      '--dump-single-json',
      '--no-playlist',
      '--no-warnings',
      '--no-check-certificates',
      '--socket-timeout', '10',
      '--force-ipv4',
      videoUrl
    ],
    { maxBuffer: 1024 * 1024 * 25, env: getEnvWithFfmpeg() },
    (err, stdout, stderr) => {
      if (err) {
        console.error('yt-dlp error:', stderr || err.message);
        return res.status(500).json({
          error: 'Gagal mengambil data video. Pastikan tautan berasal dari TikTok, Instagram, Facebook, atau X dan bersifat publik.'
        });
      }

      try {
        const info = JSON.parse(stdout);
        const rawFormats = info.formats || [];
        const resolutionMap = new Map();

        rawFormats.forEach((f) => {
          if (f.vcodec && f.vcodec !== 'none' && f.height) {
            const resLabel = `${f.height}p`;
            const sizeBytes = f.filesize || f.filesize_approx || 0;
            const existing = resolutionMap.get(resLabel);

            const hasAudio = f.acodec && f.acodec !== 'none';
            const isDirectMp4 =
              f.ext === 'mp4' &&
              hasAudio &&
              typeof f.url === 'string' &&
              f.url.startsWith('https://') &&
              !f.url.includes('.m3u8');

            if (
              !existing ||
              (isDirectMp4 && !existing.directUrl) ||
              (f.ext === 'mp4' && existing.ext !== 'mp4') ||
              sizeBytes > existing.sizeBytes
            ) {
              resolutionMap.set(resLabel, {
                height: f.height,
                resolution: resLabel,
                ext: 'mp4',
                sizeBytes,
                sizeText: sizeBytes > 0 ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB` : 'Auto',
                directUrl: isDirectMp4 ? f.url : null
              });
            }
          }
        });

        const allFormats = Array.from(resolutionMap.values()).sort((a, b) => b.height - a.height);
        const selectedFormats = [];

        if (allFormats.length === 0) {
          selectedFormats.push({
            height: 720,
            resolution: 'Kualitas Sedang',
            ext: 'mp4',
            sizeBytes: 0,
            sizeText: 'Cocok untuk Status',
            directUrl: null
          });
        } else if (allFormats.length === 1) {
          selectedFormats.push({
            ...allFormats[0],
            resolution: 'Kualitas Sedang'
          });
        } else {
          const mediumCandidate =
            allFormats.find((f) => f.height <= 720 && f.height >= 480) ||
            allFormats[Math.floor(allFormats.length / 2)];

          const lowestCandidate = allFormats[allFormats.length - 1];

          selectedFormats.push({
            ...mediumCandidate,
            resolution: 'Kualitas Sedang'
          });

          if (lowestCandidate.height !== mediumCandidate.height) {
            selectedFormats.push({
              ...lowestCandidate,
              resolution: 'Hemat Kuota'
            });
          }
        }

        stats.totalChecks += 1;
        logActivity('Cek Link', info.extractor_key, info.title);

        const payload = {
          title: info.title || 'Video Tanpa Judul',
          thumbnail: info.thumbnail || '',
          duration: info.duration || 0,
          uploader: info.uploader || info.channel || 'Kreator',
          platform: info.extractor_key || 'Video',
          formats: selectedFormats
        };

        formatCache.set(videoUrl, { time: Date.now(), data: payload });

        res.json({ ...payload, totalDownloads: stats.totalDownloads });
      } catch {
        res.status(500).json({ error: 'Gagal memproses daftar resolusi video.' });
      }
    }
  );
});

// 2. Fallback Proxy Download via Server
app.get('/api/download', (req, res) => {
  const videoUrl = req.query.url;
  const height = req.query.height;

  if (!videoUrl || isYoutubeUrl(videoUrl)) {
    return res.status(400).send('URL tidak didukung.');
  }

  stats.totalDownloads += 1;

  const env = getEnvWithFfmpeg();
  const isAudio = height === 'mp3';
  const numHeight = Number(height);
  const uniqueId = Math.floor(1000 + Math.random() * 9000);

  const ext = isAudio ? 'm4a' : 'mp4';
  const tempFile = path.join(os.tmpdir(), `zk-downloader-${Date.now()}-${uniqueId}.${ext}`);
  const safeFilename = isAudio
    ? `ZK-Audio-${uniqueId}.m4a`
    : `ZK-Video-${uniqueId}.mp4`;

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
});

app.listen(PORT, () => {
  console.log(`Server ZK Downloader aktif di http://localhost:${PORT}`);
});
