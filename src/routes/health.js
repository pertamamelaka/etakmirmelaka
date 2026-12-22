import { json } from '../lib/http.js';

export async function health(request, env) {
  let db = 'ok';
  let jadual = null;
  try {
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'").first();
    jadual = r.n;
  } catch (e) {
    db = 'ralat';
  }
  return json({ ok: db === 'ok', status: db === 'ok' ? 'OK' : 'DB_RALAT', db, jadual, masa: new Date().toISOString() }, db === 'ok' ? 200 : 503);
}
