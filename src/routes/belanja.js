// Perbelanjaan persatuan (direkod Bendahari), senarai cara bayaran dan kategori belanja.
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { fromB64 } from '../lib/crypto.js';
import { nowIso, myToday, myYear, isDate, noFormula, rm, URUS, pageNum } from '../lib/util.js';
import { nextRef } from '../lib/counters.js';
import { uploadToDrive, discardDrive } from '../lib/storage.js';
import { driveDownload } from '../lib/drive.js';
import { sniffMime, EXT } from '../lib/filecheck.js';

const JADUAL = { cara: 'payment_methods', kategori: 'expense_categories' };

export async function getSenarai(request, env) {
  await requireAuth(request, env, URUS);
  const [c, k] = await env.DB.batch(['cara', 'kategori'].map((x) => env.DB.prepare(`SELECT id, nama, aktif FROM ${JADUAL[x]} ORDER BY id`)));
  return json({ ok: true, cara: c.results, kategori: k.results });
}

/** POST /api/senarai/:jenis { nama } tambah · { id, aktif } hidup/matikan. Tiada padam: rekod lama merujuk nama ini. */
export async function ubahSenarai(request, env, jenis) {
  const s = await requireAuth(request, env, ['admin', 'bendahari']);
  const b = await readJson(request);
  const audit = (r) => auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_SENARAI', entiti: JADUAL[jenis], ringkasan: r, ip: s.ip });
  if (b.id !== undefined) {
    const r = await env.DB.prepare(`UPDATE ${JADUAL[jenis]} SET aktif = ? WHERE id = ? RETURNING nama`).bind(b.aktif ? 1 : 0, Number(b.id) || 0).first();
    if (!r) throw notFound('Tidak dijumpai.');
    await audit(`${r.nama} ${b.aktif ? 'aktif' : 'tidak aktif'}`).run();
    return json({ ok: true });
  }
  const nama = noFormula(b.nama).replace(/\s+/g, ' ').slice(0, 40);
  if (nama.length < 2) throw bad('Nama terlalu pendek.');
  const ada = await env.DB.prepare(`SELECT id FROM ${JADUAL[jenis]} WHERE nama = ? COLLATE NOCASE`).bind(nama).first();
  if (ada) throw new HttpError(409, 'SUDAH_WUJUD', 'Nama itu sudah ada dalam senarai.');
  await env.DB.batch([env.DB.prepare(`INSERT INTO ${JADUAL[jenis]} (nama) VALUES (?)`).bind(nama), audit(`tambah ${nama}`)]);
  return json({ ok: true }, 201);
}

export async function listBelanja(request, env) {
  const s = await requireAuth(request, env, URUS);
  const p = new URL(request.url).searchParams;
  const tahun = Number(p.get('tahun')) || myYear();
  const page = pageNum(p.get('page'), 1000);
  const [rows, sum] = await env.DB.batch([
    env.DB.prepare(`SELECT e.id, e.no_belanja, e.tarikh, k.nama AS kategori, e.perihal, e.penerima, e.jumlah_sen, e.rujukan, e.akaun, e.status, e.sebab_batal, e.fail_nama, u.nama_paparan AS oleh
      FROM expenses e JOIN expense_categories k ON k.id = e.kategori_id LEFT JOIN users u ON u.id = e.created_by
      WHERE substr(e.tarikh, 1, 4) = ? ORDER BY e.tarikh DESC, e.no_belanja DESC LIMIT 50 OFFSET ${(page - 1) * 50}`).bind(String(tahun)),
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN status = 'Sah' THEN jumlah_sen END), 0) AS jumlah_sen FROM expenses WHERE substr(tarikh, 1, 4) = ?").bind(String(tahun)),
  ]);
  return json({ ok: true, tahun, page, per_page: 50, total: sum.results[0].n, jumlah_sen: sum.results[0].jumlah_sen, boleh_urus: s.role === 'bendahari', items: rows.results });
}

/** POST /api/belanja { id (UUID pelayar), tarikh, kategori_id, perihal, penerima, jumlah_sen, rujukan, fail? } */
export async function createBelanja(request, env) {
  const s = await requireAuth(request, env, ['bendahari']);
  const b = await readJson(request, 3 * 1024 * 1024);
  const id = String(b.id || '');
  if (!/^[0-9a-f-]{36}$/.test(id)) throw bad('ID rekod tidak sah.');
  const tarikh = String(b.tarikh || '');
  if (!isDate(tarikh) || tarikh > myToday() || tarikh < '2020-01-01') throw bad('Tarikh belanja tidak sah (tidak boleh tarikh akan datang).');
  const sen = Number(b.jumlah_sen);
  if (!Number.isInteger(sen) || sen <= 0 || sen > 100000000) throw bad('Jumlah tidak sah.');
  const perihal = noFormula(b.perihal).slice(0, 200);
  if (perihal.length < 3) throw bad('Perihal wajib diisi.');
  const akaun = b.akaun === 'Tunai' ? 'Tunai' : 'Bank';
  const ada = await env.DB.prepare('SELECT no_belanja FROM expenses WHERE id = ?').bind(id).first();
  if (ada) return json({ ok: true, id, no_belanja: ada.no_belanja, sudah: true });
  const kat = await env.DB.prepare('SELECT id, nama FROM expense_categories WHERE id = ? AND aktif = 1').bind(Number(b.kategori_id) || 0).first();
  if (!kat) throw bad('Pilih kategori.');
  const f = b.fail && b.fail.data_base64 ? await uploadToDrive(env, 'belanja', b.fail) : null;
  const no = await nextRef(env, 'belanja', 'BL', 6);
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO expenses (id, no_belanja, tarikh, kategori_id, perihal, penerima, jumlah_sen, rujukan, drive_file_id, fail_nama, fail_mime, created_by, created_at, akaun)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, no, tarikh, kat.id, perihal, noFormula(b.penerima).slice(0, 120) || null, sen, noFormula(b.rujukan).slice(0, 60) || null,
        f ? f.drive_file_id : null, f ? f.nama_asal : null, f ? f.mime : null, s.user_id, nowIso(), akaun),
      auditStmt(env, { user_id: s.user_id, tindakan: 'REKOD_BELANJA', entiti: 'expenses', entiti_id: id, ringkasan: `${no} ${kat.nama} ${rm(sen)} (${akaun})`, ip: s.ip }),
    ]);
  } catch (e) { if (f) await discardDrive(env, f); throw e; }
  return json({ ok: true, id, no_belanja: no }, 201);
}

export async function batalBelanja(request, env, id) {
  const s = await requireAuth(request, env, ['bendahari']);
  const b = await readJson(request);
  const sebab = noFormula(b.sebab).slice(0, 200);
  if (sebab.length < 5) throw bad('Sebab pembatalan wajib diisi (sekurang-kurangnya 5 aksara).');
  const r = await env.DB.prepare("UPDATE expenses SET status = 'Dibatalkan', sebab_batal = ?, dibatal_oleh = ?, dibatal_pada = ? WHERE id = ? AND status = 'Sah' RETURNING no_belanja, jumlah_sen")
    .bind(sebab, s.user_id, nowIso(), id).first();
  if (!r) throw new HttpError(409, 'SUDAH_DIPROSES', 'Rekod tidak dijumpai atau sudah dibatalkan.');
  await auditStmt(env, { user_id: s.user_id, tindakan: 'BATAL_BELANJA', entiti: 'expenses', entiti_id: id, ringkasan: `${r.no_belanja} ${rm(r.jumlah_sen)}: ${sebab}`, ip: s.ip }).run();
  return json({ ok: true });
}

export async function failBelanja(request, env, id) {
  await requireAuth(request, env, URUS);
  const e = await env.DB.prepare('SELECT no_belanja, drive_file_id FROM expenses WHERE id = ?').bind(id).first();
  if (!e || !e.drive_file_id) throw notFound('Fail tidak dijumpai.');
  const bytes = fromB64((await driveDownload(env, e.drive_file_id)).dataB64);
  const mime = sniffMime(bytes) || 'application/octet-stream';
  return new Response(bytes, { headers: { 'Content-Type': mime, 'Content-Length': String(bytes.length), 'Content-Disposition': `inline; filename="${e.no_belanja}.${EXT[mime] || 'bin'}"`, 'Cache-Control': 'private, no-store' } });
}
