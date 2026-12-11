const https = require("https");

function isInstagramUrl(rawUrl) {
  return /(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/(?:reel|reels|p|tv)\//i.test(rawUrl);
}

function fetchText(url, headers = {}, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error("Terlalu banyak redirect IG"));
    const req = https.get(url, {
      timeout: 10000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
        ...headers
      }
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        const next = new URL(res.headers.location, url).toString();
        return resolve(fetchText(next, headers, redirects + 1));
      }
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (c) => {
        data += c;
        if (data.length > 2 * 1024 * 1024) req.destroy();
      });
      res.on("end", () => resolve(data));
    });
    req.on("timeout", () => { req.destroy(); reject(new Error("Timeout IG")); });
    req.on("error", reject);
  });
}

function decodeEscapes(str) {
  return (str || "")
    .replace(/\\u0026/g, "&")
    .replace(/\\u002F/g, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&");
}

async function extractInstagramFast(rawUrl) {
  const cleanUrl = rawUrl.split("?")[0].replace(/\/$/, "") + "/";
  const embedUrl = cleanUrl + "embed/captioned/";

  let html = "";
  try {
    html = await fetchText(embedUrl, { "Referer": "https://www.instagram.com/" });
  } catch (_) {}

  let videoUrl = "";
  let thumbnail = "";
  let title = "Video Instagram";
  let uploader = "Kreator Instagram";

  if (html) {
    const vidMatch =
      html.match(/"video_url"\s*:\s*"(https?:[^"]+)"/i) ||
      html.match(/<video[^>]+src=["']([^"']+)["']/i);
    if (vidMatch && vidMatch[1]) videoUrl = decodeEscapes(vidMatch[1]);

    const thumbMatch =
      html.match(/"display_url"\s*:\s*"(https?:[^"]+)"/i) ||
      html.match(/<img[^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["'][^>]+src=["']([^"']+)["']/i);
    if (thumbMatch && thumbMatch[1]) thumbnail = decodeEscapes(thumbMatch[1]);

    const userMatch = html.match(/"username"\s*:\s*"([^"]+)"/i);
    if (userMatch && userMatch[1]) uploader = "@" + userMatch[1];

    const capMatch = html.match(/class=["']Caption["'][^>]*>([\s\S]*?)<\/div>/i);
    if (capMatch && capMatch[1]) {
      const stripped = capMatch[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (stripped) title = stripped.slice(0, 90);
    }
  }

  // Jalur kedua lewat halaman utama jika embed tidak memuat video_url
  if (!videoUrl) {
    const mainHtml = await fetchText(cleanUrl, { "Referer": "https://www.instagram.com/" });
    const ogVid =
      mainHtml.match(/<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i) ||
      mainHtml.match(/"video_url"\s*:\s*"(https?:[^"]+)"/i);
    if (ogVid && ogVid[1]) videoUrl = decodeEscapes(ogVid[1]);

    if (!thumbnail) {
      const ogImg = mainHtml.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
      if (ogImg && ogImg[1]) thumbnail = decodeEscapes(ogImg[1]);
    }
    if (title === "Video Instagram") {
      const ogTitle = mainHtml.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
      if (ogTitle && ogTitle[1]) title = decodeEscapes(ogTitle[1]).slice(0, 90);
    }
  }

  if (!videoUrl) {
    throw new Error("Direct MP4 Instagram tidak ditemukan di HTML publik");
  }

  return {
    title,
    thumbnail,
    duration: 0,
    uploader,
    hdUrl: videoUrl
  };
}

module.exports = { isInstagramUrl, extractInstagramFast };
