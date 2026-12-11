const https = require("https");

function isTwitterUrl(url) {
  return /(?:twitter\.com|x\.com)\/[^/]+\/status\/\d+/i.test(url);
}

function extractTweetId(url) {
  const m = url.match(/(?:twitter\.com|x\.com)\/[^/]+\/status\/(\d+)/i);
  return m ? m[1] : null;
}

function fetchJson(targetUrl) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      targetUrl,
      {
        timeout: 6000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; ZKDownloader/1.0)",
          "Accept": "application/json"
        }
      },
      (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error("HTTP " + res.statusCode));
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Timeout mengambil data X/Twitter"));
    });
    req.on("error", reject);
  });
}

async function extractTwitterFast(videoUrl) {
  const tweetId = extractTweetId(videoUrl);
  if (!tweetId) throw new Error("ID Tweet tidak valid");

  let data;
  try {
    data = await fetchJson("https://api.vxtwitter.com/Twitter/status/" + tweetId);
  } catch {
    data = await fetchJson("https://api.fxtwitter.com/status/" + tweetId);
  }

  const mediaList =
    (data.media_extended && data.media_extended.filter((m) => m.type === "video" || m.type === "gif")) ||
    (data.tweet && data.tweet.media && data.tweet.media.videos) ||
    [];

  if (!mediaList.length) throw new Error("Video tidak ditemukan pada tweet ini");

  const firstMedia = mediaList[0];
  const variants = Array.isArray(firstMedia.variants)
    ? firstMedia.variants.filter((v) => v.url && v.url.includes(".mp4"))
    : [];

  let hdUrl = firstMedia.url || null;
  let sdUrl = null;

  if (variants.length > 0) {
    variants.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    hdUrl = variants[0].url;
    if (variants.length > 1) sdUrl = variants[variants.length - 1].url;
  }

  if (!hdUrl) throw new Error("Stream MP4 X/Twitter kosong");

  const rawText = data.text || (data.tweet && data.tweet.text) || "";
  const title = rawText.replace(/https?:\/\/\S+/g, "").trim().slice(0, 90) || "Video X (Twitter)";
  const thumbnail = firstMedia.thumbnail_url || firstMedia.thumbnail || "";
  const uploader = data.user_name || (data.tweet && data.tweet.author && data.tweet.author.name) || "X (Twitter)";

  return {
    title,
    thumbnail,
    duration: Math.round((firstMedia.duration_millis || 0) / 1000),
    uploader,
    hdUrl,
    sdUrl
  };
}

module.exports = { isTwitterUrl, extractTwitterFast };
