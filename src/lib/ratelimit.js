// Had percubaan (TRD s.5, Teknik 5): 8 gagal dalam 5 minit -> sekat 15 minit.
import { nowIso, addMinutes } from './util.js';
import { HttpError } from './http.js';

const WINDOW_MIN = 5;
const BLOCK_MIN = 15;

export async function assertNotBlocked(env, keys) {
  const now = nowIso();
  for (const key of keys) {
    const row = await env.DB.prepare('SELECT disekat_hingga FROM login_attempts WHERE kunci = ?').bind(key).first();
    if (row && row.disekat_hingga && row.disekat_hingga > now) {
      throw new HttpError(429, 'DISEKAT', 'Terlalu banyak percubaan. Sila cuba lagi selepas 15 minit.');
    }
  }
}

/** Rekod satu kegagalan. max: bilangan gagal yang mencetuskan sekatan. */
export async function recordFailure(env, key, max = 8) {
  const now = nowIso();
  const windowStart = addMinutes(-WINDOW_MIN);
  const blockUntil = addMinutes(BLOCK_MIN);
  await env.DB.prepare(
    `INSERT INTO login_attempts (kunci, bil, mula, disekat_hingga) VALUES (?1, 1, ?2, NULL)
     ON CONFLICT(kunci) DO UPDATE SET
       disekat_hingga = CASE WHEN (CASE WHEN login_attempts.mula < ?3 THEN 1 ELSE login_attempts.bil + 1 END) >= ?5
                             THEN ?4 ELSE NULL END,
       bil  = CASE WHEN login_attempts.mula < ?3 THEN 1 ELSE login_attempts.bil + 1 END,
       mula = CASE WHEN login_attempts.mula < ?3 THEN ?2 ELSE login_attempts.mula END`
  ).bind(key, now, windowStart, blockUntil, max).run();
}

export async function clearFailures(env, key) {
  await env.DB.prepare('DELETE FROM login_attempts WHERE kunci = ?').bind(key).run();
}

/** Pembersihan ringan (dipanggil semasa log masuk berjaya). */
export async function cleanupExpired(env) {
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM login_attempts WHERE mula < ? AND (disekat_hingga IS NULL OR disekat_hingga < ?)').bind(addMinutes(-24 * 60), now),
  ]);
}
