const https = require("https");
const http = require("http");

function isCapCutUrl(rawUrl) {
  return /(?:^|\/\/)(?:www\.|m\.)?(?:capcut\.com|capcut\.net)\//i.test(rawUrl);
}

function fetchPage(url, headers = {}, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error("Terlalu banyak redirect CapCut"));
    const lib = url.startsWith("https") ? https : http;
    const req = lib.get(
      url,
      {
        timeout: 12000,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
          ...headers
        }
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, url).toString();
          return resolve(fetchPage(next, headers, redirects + 1));
        }
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          data += chunk;
          if (data.length > 3 * 1024 * 1024) req.destroy();
        });
        res.on("end", () => resolve({ finalUrl: url, html: data }));
      }
    );
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Timeout saat mengambil halaman CapCut"));
    });
    req.on("error", reject);
  });
}

function decodeEscapes(str) {
  return (str || "")
    .replace(/\\u002F/gi, "/")
    .replace(/\\u0026/gi, "&")
    .replace(/\\u003D/gi, "=")
    .replace(/\\u003F/gi, "?")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&")
    .trim();
}

async function extractCapCutFast(rawUrl) {
  const { finalUrl, html } = await fetchPage(rawUrl, {
    Referer: "https://www.capcut.com/"
  });

  if (!html) {
    throw new Error("Halaman CapCut kosong atau tidak dapat diakses");
  }

  let videoUrl = "";
  let thumbnail = "";
  let title = "Template Video CapCut";
  let uploader = "Kreator CapCut";

  // 1. Cari URL MP4 dari JSON state / SSR data CapCut
  const videoPatterns = [
    /"video_url"\s*:\s*"(https?:[^"]+)"/i,
    /"play_url"\s*:\s*"(https?:[^"]+)"/i,
    /"main_play_url"\s*:\s*"(https?:[^"]+)"/i,
    /"src"\s*:\s*"(https?:[^"]+\.mp4[^"]*)"/i,
    /<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<video[^>]+src=["']([^"']+)["']/i,
    /(https?:\\?\/\\?\/[^"'\s<>]+?\.mp4[^"'\s<>]*)/i
  ];

  for (const pat of videoPatterns) {
    const m = html.match(pat);
    if (m && m[1]) {
      const candidate = decodeEscapes(m[1]);
      if (candidate.startsWith("http")) {
        videoUrl = candidate;
        break;
      }
    }
  }

  // 2. Ekstrak thumbnail / cover
  const thumbPatterns = [
    /"cover_url"\s*:\s*"(https?:[^"]+)"/i,
    /"dynamic_cover"\s*:\s*"(https?:[^"]+)"/i,
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
  ];
  for (const pat of thumbPatterns) {
    const m = html.match(pat);
    if (m && m[1]) {
      thumbnail = decodeEscapes(m[1]);
      break;
    }
  }

  // 3. Ekstrak judul template & nama kreator
  const titleMatch =
    html.match(/"title"\s*:\s*"([^"]{3,120})"/i) ||
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (titleMatch && titleMatch[1]) {
    const cleaned = decodeEscapes(titleMatch[1]).replace(/\s*\|\s*CapCut.*$/i, "").trim();
    if (cleaned) title = cleaned.slice(0, 95);
  }

  const authorMatch =
    html.match(/"author_name"\s*:\s*"([^"]{2,60})"/i) ||
    html.match(/"nick_name"\s*:\s*"([^"]{2,60})"/i) ||
    html.match(/"nickname"\s*:\s*"([^"]{2,60})"/i);
  if (authorMatch && authorMatch[1]) {
    uploader = decodeEscapes(authorMatch[1]);
  }

  if (!videoUrl) {
    throw new Error("Direct MP4 CapCut tidak ditemukan pada tautan tersebut");
  }

  return {
    title,
    thumbnail,
    duration: 0,
    uploader,
    finalUrl,
    hdUrl: videoUrl
  };
}

module.exports = { isCapCutUrl, extractCapCutFast };
