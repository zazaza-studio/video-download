let Pool;
try {
  ({ Pool } = require('pg'));
} catch {
  Pool = null;
}

const pool = (Pool && process.env.DATABASE_URL)
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } })
  : null;

let ready = false;
const queue = {};
let timer = null;

async function initStats(statsObj) {
  if (!pool) return;
  try {
    await pool.query('CREATE TABLE IF NOT EXISTS zk_stats (k TEXT PRIMARY KEY, v BIGINT NOT NULL DEFAULT 0)');
    const res = await pool.query('SELECT k, v FROM zk_stats');
    for (const row of res.rows) {
      const num = Number(row.v);
      if (!Number.isNaN(num)) {
        statsObj[row.k] = Math.max(Number(statsObj[row.k] || 0), num);
      }
    }
    for (const [k, v] of Object.entries(statsObj)) {
      if (typeof v === 'number') {
        await pool.query(
          'INSERT INTO zk_stats (k, v) VALUES ($1, $2) ON CONFLICT (k) DO UPDATE SET v = GREATEST(zk_stats.v, EXCLUDED.v)',
          [k, v]
        );
      }
    }
    ready = true;
    console.log('Database statistik Neon terhubung');
  } catch (err) {
    console.error('Gagal sambung database:', err.message);
  }
}

function syncStat(k, v) {
  if (!pool || typeof v !== 'number') return;
  queue[k] = v;
  if (timer) return;
  timer = setTimeout(async () => {
    const batch = { ...queue };
    for (const key of Object.keys(queue)) delete queue[key];
    timer = null;
    if (!ready) return;
    for (const [key, val] of Object.entries(batch)) {
      pool.query(
        'INSERT INTO zk_stats (k, v) VALUES ($1, $2) ON CONFLICT (k) DO UPDATE SET v = GREATEST(zk_stats.v, EXCLUDED.v)',
        [key, val]
      ).catch(() => {});
    }
  }, 1500);
}

function wrapStats(rawObj) {
  if (!pool) return rawObj;
  initStats(rawObj);
  return new Proxy(rawObj, {
    set(target, prop, value) {
      target[prop] = value;
      if (typeof prop === 'string' && typeof value === 'number') {
        syncStat(prop, value);
      }
      return true;
    }
  });
}

module.exports = { wrapStats };
