const express = require('express');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

// Endpoint ringan anti-tidur
app.get('/ping', (req, res) => {
  res.status(200).send('OK');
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

// 1. Ambil Detail Video & Daftar Resolusi
app.get('/api/formats', async (req, res) => {
  const videoUrl = req.query.url;
  if (!videoUrl) return res.status(400).json({ error: 'URL video wajib diisi.' });

  // Perlakuan khusus YouTube: ambil metadata & preview resmi via oEmbed
  if (isYoutubeUrl(videoUrl)) {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`
      );
      if (!oembedRes.ok) {
        return res.status(400).json({ error: 'Video YouTube tidak ditemukan atau bersifat privat.' });
      }
      const data = await oembedRes.json();
      return res.json({
        title: data.title || 'Video YouTube',
        thumbnail: data.thumbnail_url || '',
        duration: 0,
        uploader: data.author_name || 'Channel YouTube',
        platform: 'YouTube',
        isYoutubePreview: true,
        formats: []
      });
    } catch {
      return res.status(500).json({ error: 'Gagal memuat pratinjau YouTube.' });
    }
  }

  // Platform lain (TikTok, IG, Facebook, X)
  execFile(
    YTDLP_CMD,
    ['--dump-single-json', '--no-playlist', '--no-warnings', '--force-ipv4', videoUrl],
    { maxBuffer: 1024 * 1024 * 25, env: getEnvWithFfmpeg() },
    (err, stdout, stderr) => {
      if (err) {
        console.error('yt-dlp error:', stderr || err.message);
        return res.status(500).json({
          error: 'Gagal mengambil data video. Pastikan tautan bersifat publik.'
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

            if (!existing || (f.ext === 'mp4' && existing.ext !== 'mp4') || sizeBytes > existing.sizeBytes) {
              resolutionMap.set(resLabel, {
                height: f.height,
                resolution: resLabel,
                ext: 'mp4',
                sizeBytes,
                sizeText: sizeBytes > 0 ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB` : 'Auto'
              });
            }
          }
        });

        const formats = Array.from(resolutionMap.values()).sort((a, b) => b.height - a.height);

        if (formats.length === 0) {
          formats.push({
            height: 1080,
            resolution: 'HD (Original)',
            ext: 'mp4',
            sizeBytes: 0,
            sizeText: 'Auto'
          });
        }

        res.json({
          title: info.title || 'Video Tanpa Judul',
          thumbnail: info.thumbnail || '',
          duration: info.duration || 0,
          uploader: info.uploader || info.channel || 'Kreator',
          platform: info.extractor_key || 'Video',
          isYoutubePreview: false,
          formats
        });
      } catch {
        res.status(500).json({ error: 'Gagal memproses daftar resolusi video.' });
      }
    }
  );
});

// 2. Eksekusi Download Cepat (Prioritas Single-File MP4 tanpa merge berat)
app.get('/api/download', (req, res) => {
  const videoUrl = req.query.url;
  const height = req.query.height;

  if (!videoUrl) return res.status(400).send('URL tidak valid.');
  if (isYoutubeUrl(videoUrl)) {
    return res.status(400).send('Pengunduhan langsung tidak tersedia untuk tautan YouTube.');
  }

  const env = getEnvWithFfmpeg();
  const isAudio = height === 'mp3';
  const numHeight = Number(height);
  const uniqueId = Date.now();

  const ext = isAudio ? 'm4a' : 'mp4';
  const tempFile = path.join(os.tmpdir(), `zk-downloader-${uniqueId}.${ext}`);
  const safeFilename = isAudio
    ? 'ZK-Downloader-Audio.m4a'
    : `ZK-Downloader-${!isNaN(numHeight) ? numHeight : 'HD'}p.mp4`;

  let args = [];
  if (isAudio) {
    args = [
      '-f', 'bestaudio[ext=m4a]/bestaudio',
      '--no-playlist',
      '--no-warnings',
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
      '--force-ipv4',
      '-o', tempFile,
      videoUrl
    ];
  } else {
    args = [
      '-f', 'best[ext=mp4]/best',
      '--no-playlist',
      '--no-warnings',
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
