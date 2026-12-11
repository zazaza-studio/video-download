const https = require("https");

function isTikTokUrl(url) {
  return /(?:tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)/i.test(url);
}

function fetchTikWm(videoUrl) {
  return new Promise((resolve, reject) => {
    const postData = "url=" + encodeURIComponent(videoUrl) + "&hd=1";
    const req = https.request(
      {
        hostname: "www.tikwm.com",
        path: "/api/",
        method: "POST",
        timeout: 7000,
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(postData),
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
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
            const parsed = JSON.parse(body);
            if (parsed.code !== 0 || !parsed.data) {
              return reject(new Error(parsed.msg || "Data TikTok tidak ditemukan"));
            }
            resolve(parsed.data);
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Timeout mengambil data TikTok"));
    });
    req.on("error", reject);
    req.write(postData);
    req.end();
  });
}

async function extractTikTokFast(videoUrl) {
  const data = await fetchTikWm(videoUrl);
  const hdUrl = data.hdplay || data.play || null;
  const sdUrl = data.play && data.play !== hdUrl ? data.play : null;
  const audioUrl = data.music || null;

  if (!hdUrl) throw new Error("Stream video TikTok kosong");

  const title = (data.title || "").trim().slice(0, 90) || "Video TikTok";
  const thumbnail = data.cover || data.origin_cover || "";
  const uploader = (data.author && (data.author.nickname || data.author.unique_id)) || "TikTok";

  return {
    title,
    thumbnail,
    duration: data.duration || 0,
    uploader,
    hdUrl,
    sdUrl,
    audioUrl
  };
}

module.exports = { isTikTokUrl, extractTikTokFast };
