const express = require('express');
const cors = require('cors');
const youtubedl = require('youtube-dl-exec');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

function bersihkanUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.hostname.includes('youtu.be') || parsed.hostname.includes('youtube.com')) {
      parsed.searchParams.delete('t');
      parsed.searchParams.delete('si');
    }
    if (parsed.hostname.includes('instagram.com') || parsed.hostname.includes('tiktok.com')) {
      parsed.search = '';
    }
    return parsed.toString();
  } catch (e) {
    return rawUrl.trim();
  }
}

app.post('/api/download', async (req, res) => {
  const { url } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'Link videonya jangan kosong bro!' });
  }

  const cleanUrl = bersihkanUrl(url);

  try {
    const info = await youtubedl(cleanUrl, {
      dumpSingleJson: true,
      noWarnings: true,
      noCheckCertificates: true,
      extractorArgs: 'youtube:player_client=android',
    });

    // Arahkan tombol download ke endpoint streaming yt-dlp dengan membawa URL asli postingan
    const downloadUrl = `/api/stream-download?url=${encodeURIComponent(cleanUrl)}`;

    res.json({
      title: info.title || 'Video Social Media',
      thumbnail: info.thumbnail,
      platform: info.extractor_key || 'Video',
      downloadUrl: downloadUrl
    });

  } catch (error) {
    console.error('DETAIL ERROR:', error.stderr || error.message);
    res.status(500).json({ error: 'Gagal mengambil info video. Pastikan link valid dan bersifat publik.' });
  }
});

// Jalur streaming langsung menggunakan yt-dlp (otomatis bawa cookie & header tiap platform)
app.get('/api/stream-download', (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).send('URL tidak ditemukan');

  const filename = `VidSavePro-${Date.now()}.mp4`;
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Type', 'video/mp4');

  const subprocess = youtubedl.exec(url, {
    output: '-',
    format: 'b[ext=mp4]/b',
    noWarnings: true,
    noCheckCertificates: true,
    extractorArgs: 'youtube:player_client=android',
  });

  subprocess.stdout.pipe(res);

  subprocess.stderr.on('data', (data) => {
    console.error('Stream stderr:', data.toString());
  });

  subprocess.on('error', (err) => {
    console.error('Stream error:', err);
    if (!res.headersSent) {
      res.status(500).send('Gagal mengunduh aliran video.');
    }
  });

  req.on('close', () => {
    subprocess.kill();
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server Multi-Downloader jalan di http://localhost:${PORT}`);
});