// Endpoint kecil: senarai daerah. (Dashboard dipindah ke routes/reports.js dalam Fasa 8.)
import { json } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';

export async function listDaerah(request, env) {
  await requireAuth(request, env);
  const r = await env.DB.prepare('SELECT id, nama FROM daerah ORDER BY id').all();
  return json({ ok: true, items: r.results });
}
