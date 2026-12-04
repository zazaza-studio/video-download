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

// Cari lokasi yt-dlp otomatis (Windows / Linux Docker)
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

// Bersihkan parameter playlist otomatis (?list=RD...) pada link YouTube
function cleanVideoUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('youtube.com') || u.hostname.includes('youtu.be')) {
      u.searchParams.delete('list');
      u.searchParams.delete('index');
      u.searchParams.delete('start_radio');
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

// Flag dasar anti-blokir IP server cloud (YouTube, TikTok, IG, dll.)
function getBaseArgs(videoUrl) {
  const base = ['--no-playlist', '--no-warnings', '--force-ipv4'];
  if (/youtu\.?be/i.test(videoUrl)) {
    base.push(
      '--extractor-args',
      'youtube:player_client=android,ios',
      '--user-agent',
      'com.google.android.youtube/19.29.37 (Linux; U; Android 14; en_US) gzip'
    );
  }
  return base;
}

// 1. Ambil Detail Video & Daftar Resolusi
app.get('/api/formats', (req, res) => {
  const rawUrl = req.query.url;
  if (!rawUrl) return res.status(400).json({ error: 'URL video wajib diisi.' });

  const videoUrl = cleanVideoUrl(rawUrl);
  const args = ['--dump-single-json', ...getBaseArgs(videoUrl), videoUrl];

  execFile(
    YTDLP_CMD,
    args,
    { maxBuffer: 1024 * 1024 * 25, env: getEnvWithFfmpeg() },
    (err, stdout, stderr) => {
      if (err) {
        console.error('yt-dlp error:', stderr || err.message);
        return res.status(500).json({
          error: 'Gagal mengambil data video. Pastikan link publik.'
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
          formats
        });
      } catch (parseErr) {
        res.status(500).json({ error: 'Gagal memproses daftar resolusi video.' });
      }
    }
  );
});

// 2. Eksekusi Download Anti 0 KB (Simpan Sementara -> Validasi Ukuran -> Kirim -> Hapus)
app.get('/api/download', (req, res) => {
  const rawUrl = req.query.url;
  const height = req.query.height;

  if (!rawUrl) return res.status(400).send('URL tidak valid.');

  const videoUrl = cleanVideoUrl(rawUrl);
  const env = getEnvWithFfmpeg();
  const isAudio = height === 'mp3';
  const numHeight = Number(height);
  const uniqueId = Date.now();

  // Gunakan .m4a untuk audio cepat tanpa transcode berat, atau .mp4 untuk video
  const ext = isAudio ? 'm4a' : 'mp4';
  const tempFile = path.join(os.tmpdir(), `zk-downloader-${uniqueId}.${ext}`);
  const safeFilename = isAudio
    ? 'ZK-Downloader-Audio.m4a'
    : `ZK-Downloader-${!isNaN(numHeight) ? numHeight : 'HD'}p.mp4`;

  const baseArgs = getBaseArgs(videoUrl);
  let args = [];

  if (isAudio) {
    args = [
      '-f', 'bestaudio[ext=m4a]/bestaudio',
      ...baseArgs,
      '-o', tempFile,
      videoUrl
    ];
  } else if (!isNaN(numHeight)) {
    // Prioritaskan format gabungan video+audio atau single-file mp4 dengan fallback aman
    args = [
      '-f', `bestvideo[height<=${numHeight}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${numHeight}][ext=mp4]/best[height<=${numHeight}]/best`,
      '--merge-output-format', 'mp4',
      ...baseArgs,
      '-o', tempFile,
      videoUrl
    ];
  } else {
    args = [
      '-f', 'best[ext=mp4]/best',
      ...baseArgs,
      '-o', tempFile,
      videoUrl
    ];
  }

  console.log(`Mulai mengunduh (${safeFilename})...`);

  execFile(YTDLP_CMD, args, { env, maxBuffer: 1024 * 1024 * 50 }, (err, stdout, stderr) => {
    // Pastikan file benar-benar ada dan ukurannya > 0 byte sebelum dikirim!
    if (err || !fs.existsSync(tempFile) || fs.statSync(tempFile).size === 0) {
      console.error('Download gagal:', stderr || err);
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      return res.status(500).send(
        'Gagal mengunduh file. Pastikan video bersifat publik dan coba lagi.'
      );
    }

    console.log(`Selesai! Mengirim ${safeFilename} (${(fs.statSync(tempFile).size / (1024 * 1024)).toFixed(1)} MB)`);

    res.download(tempFile, safeFilename, (sendErr) => {
      fs.unlink(tempFile, () => {});
      if (sendErr) console.error('Send error:', sendErr);
    });
  });
});

app.listen(PORT, () => {
  console.log(`Server ZK Downloader aktif di http://localhost:${PORT}`);
  console.log(`Engine yt-dlp: ${YTDLP_CMD}`);
});
