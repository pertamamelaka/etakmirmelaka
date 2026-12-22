// Kewangan persatuan untuk ahli: angka agregat yang DITERBITKAN Bendahari. Tiada nama, tiada perihal belanja.
import { json, readJson, bad, notFound } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { nowIso, myToday, myYear, noFormula } from '../lib/util.js';

const MIN_TUNTUTAN = 3; // kurang daripada ini, jumlah tuntutan boleh mendedahkan seorang ahli
const MIN_AHLI = 10; // terlalu sedikit ahli: peratus tidak dipaparkan

function tahunSah(v) {
  const y = Number(v);
  if (!Number.isInteger(y) || y < 2020 || y > myYear()) throw bad('Tahun tidak sah.');
  return y;
}

/** Kira angka setahun. nota = maklumat untuk Bendahari sahaja (tidak disimpan dalam laporan ahli). */
export async function kiraKewangan(env, tahun) {
  const y = String(tahun);
  const [bulan, buka, ahli, belanja, tuntutan] = await env.DB.batch([
    env.DB.prepare("SELECT CAST(substr(tarikh_bayar, 6, 2) AS INTEGER) AS b, SUM(jumlah_sen) AS sen FROM payments WHERE status = 'Diluluskan' AND substr(tarikh_bayar, 1, 4) = ? GROUP BY b").bind(y),
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(jumlah_sen), 0) AS sen FROM payments WHERE status = 'Diluluskan' AND tarikh_bayar IS NULL AND tahun = ?").bind(tahun),
    env.DB.prepare(`SELECT st, COUNT(*) AS n FROM (SELECT CASE WHEN SUM(status != 'Dibayar') = 0 THEN 'jelas' WHEN SUM(status = 'Dibayar' OR dibayar_sen > 0) > 0 THEN 'sebahagian' ELSE 'belum' END AS st
      FROM fee_dues WHERE tahun = ? AND status != 'Dikecualikan' GROUP BY member_id) GROUP BY st`).bind(tahun),
    env.DB.prepare("SELECT k.nama, SUM(e.jumlah_sen) AS sen FROM expenses e JOIN expense_categories k ON k.id = e.kategori_id WHERE e.status = 'Sah' AND substr(e.tarikh, 1, 4) = ? GROUP BY k.id").bind(y),
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(jumlah_diluluskan_sen), 0) AS sen FROM claims WHERE status = 'Dibayar' AND substr(bayar_tarikh, 1, 4) = ?").bind(y),
  ]);
  const kutipan = Array(12).fill(0);
  for (const r of bulan.results) kutipan[r.b - 1] = r.sen;
  const b = new Map(belanja.results.map((r) => [r.nama, r.sen]));
  const t = tuntutan.results[0];
  const nota = [];
  if (t.sen > 0) {
    const ke = t.n >= MIN_TUNTUTAN ? 'Kebajikan ahli' : 'Lain-lain';
    b.set(ke, (b.get(ke) || 0) + t.sen);
    if (t.n < MIN_TUNTUTAN) nota.push(`Hanya ${t.n} tuntutan dibayar tahun ini, jadi jumlahnya dimasukkan ke "Lain-lain" supaya penerima tidak dapat dikenal pasti.`);
  }
  const a = Object.fromEntries(ahli.results.map((r) => [r.st, r.n]));
  const jum = (a.jelas || 0) + (a.sebahagian || 0) + (a.belum || 0);
  let status = null;
  if (jum >= MIN_AHLI) {
    const jelas = Math.round(((a.jelas || 0) * 100) / jum); const sebahagian = Math.round(((a.sebahagian || 0) * 100) / jum);
    status = { jelas, sebahagian, belum: Math.max(0, 100 - jelas - sebahagian) };
  } else nota.push('Peratus ahli tidak dipaparkan kerana bilangan ahli dalam jadual tahun ini kurang daripada 10.');
  const jumlah_kutipan = kutipan.reduce((x, v) => x + v, 0);
  const senarai = [...b].map(([nama, sen]) => ({ nama, sen })).sort((x, v) => v.sen - x.sen);
  const jumlah_belanja = senarai.reduce((x, v) => x + v.sen, 0);
  return {
    data: { tahun, sehingga: tahun === myYear() ? myToday() : `${tahun}-12-31`, kutipan_bulanan: kutipan, jumlah_kutipan, pembukaan_sen: buka.results[0].sen, status_ahli: status, belanja: senarai, jumlah_belanja, beza: jumlah_kutipan - jumlah_belanja },
    nota,
  };
}

/** GET /api/kewangan: laporan yang sudah diterbitkan (semua pengguna log masuk). */
export async function listKewangan(request, env) {
  const s = await requireAuth(request, env);
  const r = await env.DB.prepare('SELECT tahun, data_json, catatan, diterbit_pada FROM finance_reports ORDER BY tahun DESC').all();
  return json({ ok: true, boleh_terbit: s.role === 'bendahari', boleh_draf: ['bendahari', 'ydp', 'admin'].includes(s.role),
    items: r.results.map((x) => ({ ...JSON.parse(x.data_json), catatan: x.catatan, diterbit_pada: x.diterbit_pada })) });
}

export async function drafKewangan(request, env, thn) {
  await requireAuth(request, env, ['bendahari', 'ydp', 'admin']);
  const { data, nota } = await kiraKewangan(env, tahunSah(thn));
  return json({ ok: true, data, nota });
}

/** POST /api/kewangan/:tahun { catatan, jumlah_kutipan, jumlah_belanja }: angka mesti sama dengan draf yang dilihat Bendahari. */
export async function terbitKewangan(request, env, thn) {
  const s = await requireAuth(request, env, ['bendahari']);
  const tahun = tahunSah(thn);
  const b = await readJson(request);
  const { data } = await kiraKewangan(env, tahun);
  if (b.jumlah_kutipan !== data.jumlah_kutipan || b.jumlah_belanja !== data.jumlah_belanja) throw bad('Angka sudah berubah sejak draf dibuka. Semak semula draf sebelum terbit.');
  const catatan = noFormula(b.catatan).slice(0, 400) || null;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO finance_reports (tahun, data_json, catatan, diterbit_oleh, diterbit_pada) VALUES (?,?,?,?,?)
      ON CONFLICT(tahun) DO UPDATE SET data_json = excluded.data_json, catatan = excluded.catatan, diterbit_oleh = excluded.diterbit_oleh, diterbit_pada = excluded.diterbit_pada`)
      .bind(tahun, JSON.stringify(data), catatan, s.user_id, nowIso()),
    auditStmt(env, { user_id: s.user_id, tindakan: 'TERBIT_KEWANGAN', entiti: 'finance_reports', entiti_id: String(tahun), ringkasan: `kutipan RM${(data.jumlah_kutipan / 100).toFixed(2)}, belanja RM${(data.jumlah_belanja / 100).toFixed(2)}`, ip: s.ip }),
  ]);
  return json({ ok: true });
}

export async function tarikKewangan(request, env, thn) {
  const s = await requireAuth(request, env, ['bendahari']);
  await readJson(request);
  const r = await env.DB.prepare('DELETE FROM finance_reports WHERE tahun = ?').bind(Number(thn)).run();
  if (!r.meta.changes) throw notFound('Laporan tidak dijumpai.');
  await auditStmt(env, { user_id: s.user_id, tindakan: 'TARIK_KEWANGAN', entiti: 'finance_reports', entiti_id: String(thn), ip: s.ip }).run();
  return json({ ok: true });
}
