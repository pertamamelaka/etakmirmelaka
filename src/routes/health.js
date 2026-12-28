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
  // Kod baharu memerlukan semua migrasi dalam db/migrasi. 'perlu_migrasi' bermaksud SQL itu belum dijalankan.
  let skema = 'ok';
  try {
    await env.DB.prepare('SELECT d.dibayar_sen, i.jumlah_sen, p.separa, p.cara, q.khalayak, a.alamat, b.versi_notis, e.akaun, cl.bayar_akaun, bk.jenis, py.data_json FROM fee_dues d, payment_items i, payments p, finance_reports f, expenses e, payment_methods c, posts q, post_files g, members a, borang_ahli b, claims cl, buku_akaun bk, penyata py LIMIT 0').all();
  } catch { skema = 'perlu_migrasi'; }
  return json({ ok: db === 'ok', status: db === 'ok' ? 'OK' : 'DB_RALAT', db, jadual, skema, masa: new Date().toISOString() }, db === 'ok' ? 200 : 503);
}
