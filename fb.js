const https = require('https');

function isFacebookUrl(url) {
  return /(?:facebook\.com|fb\.watch|fb\.com)/i.test(url);
}

function fetchHtml(targetUrl, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) return reject(new Error('Terlalu banyak redirect'));
    const req = https.get(
      targetUrl,
      {
        timeout: 7000,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
          'Sec-Fetch-Site': 'none',
          'Sec-Fetch-Mode': 'navigate'
        }
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          return resolve(fetchHtml(nextUrl, maxRedirects - 1));
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 2500000) req.destroy();
        });
        res.on('end', () => resolve(body));
      }
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timeout mengambil halaman Facebook'));
    });
    req.on('error', reject);
  });
}

function cleanFbUrl(raw) {
  if (!raw) return null;
  try {
    return JSON.parse('"' + raw.replace(/"/g, '\\"') + '"');
  } catch {
    return raw.replace(/\\\//g, '/').replace(/\\u0025/g, '%').replace(/&amp;/g, '&');
  }
}

function extractFirst(html, patterns) {
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) {
      const cleaned = cleanFbUrl(m[1]);
      if (cleaned && cleaned.startsWith('http')) return cleaned;
    }
  }
  return null;
}

async function extractFacebookFast(videoUrl) {
  const html = await fetchHtml(videoUrl);

  const hdUrl = extractFirst(html, [
    /"browser_native_hd_url":"([^"]+)"/,
    /"playable_url_quality_hd":"([^"]+)"/,
    /hd_src_no_ratelimit:"([^"]+)"/,
    /hd_src:"([^"]+)"/
  ]);

  const sdUrl = extractFirst(html, [
    /"browser_native_sd_url":"([^"]+)"/,
    /"playable_url":"([^"]+)"/,
    /sd_src_no_ratelimit:"([^"]+)"/,
    /sd_src:"([^"]+)"/
  ]);

  if (!hdUrl && !sdUrl) {
    throw new Error('Stream langsung tidak ditemukan di HTML awal');
  }

  const titleMatch =
    html.match(/<meta property="og:title" content="([^"]+)"/i) ||
    html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const thumbMatch = html.match(/<meta property="og:image" content="([^"]+)"/i);

  const rawTitle = titleMatch ? titleMatch[1] : 'Video Facebook';
  const title = rawTitle
    .replace(/&amp;/g, '&')
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s*\|\s*Facebook.*$/i, '')
    .trim() || 'Video Facebook';

  const thumbnail = thumbMatch ? thumbMatch[1].replace(/&amp;/g, '&') : '';

  return {
    title,
    thumbnail,
    duration: 0,
    uploader: 'Facebook',
    hdUrl,
    sdUrl
  };
}

module.exports = { isFacebookUrl, extractFacebookFast };
