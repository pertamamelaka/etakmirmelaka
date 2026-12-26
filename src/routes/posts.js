// Laman web ahli: pengumuman dan artikel. Awam membaca yang sudah terbit dan khalayak 'awam'; ahli log masuk membaca semua yang sudah terbit; Admin dan SU menulis.
// Fail pos (gambar muka, lampiran) disimpan di Google Drive dan dihidang melalui Worker, bukan pautan Drive.
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { nowIso, noFormula, pageNum } from '../lib/util.js';
import { uploadToDrive, discardDrive } from '../lib/storage.js';
import { driveDownload } from '../lib/drive.js';
import { fromB64 } from '../lib/crypto.js';
import { sniffMime, EXT } from '../lib/filecheck.js';

export const PENULIS = ['admin', 'su'];
export const JENIS = ['pengumuman', 'artikel'];
export const KATEGORI = {
  pengumuman: ['Umum', 'Yuran', 'Kebajikan', 'Program'],
  artikel: ['Berita', 'Aktiviti', 'Ilmu', 'Umum'],
};
const MAX_LAMPIRAN = 5;
const PER_PAGE = 10;
const LAMAN_KUNCI = ['nama_persatuan', 'no_pendaftaran', 'alamat', 'telefon_hubungi', 'emel_hubungi', 'waktu_operasi', 'tentang_persatuan', 'hero_gambar', 'hero_video'];

// Syarat "boleh dilihat": terbit dan tarikh terbit sudah tiba. Awam hanya melihat pos khalayak 'awam'.
const TERBIT = "p.status = 'terbit' AND p.terbit_pada IS NOT NULL AND p.terbit_pada <= ?";
const AWAM = `${TERBIT} AND p.khalayak = 'awam'`;
// Laluan /api/public dan /api/ahli berasingan supaya respons ahli tidak pernah masuk cache awam.
const UNTUK_AWAM = { syarat: AWAM, cache: 'public, max-age=60', cacheFail: 'public, max-age=3600' };
const UNTUK_AHLI = { syarat: TERBIT, cache: 'private, no-store', cacheFail: 'private, no-store' };
const KHALAYAK = ['awam', 'ahli'];
const COL_RINGKAS = `p.id, p.jenis, p.slug, p.tajuk, p.ringkasan, p.kategori, p.terbit_pada, p.disemat, p.khalayak, p.gambar_file_id,
  (SELECT COUNT(*) FROM post_files f WHERE f.post_id = p.id AND f.peranan = 'lampiran') AS bil_lampiran`;

/** Slug ASCII daripada tajuk: huruf kecil, sengkang, maks 80 aksara. */
export function slugify(s) {
  const base = String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
  return base || 'pos';
}

async function uniqueSlug(env, tajuk, exceptId = null) {
  const base = slugify(tajuk);
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? base : `${base.slice(0, 75)}-${i}`;
    const r = await env.DB.prepare('SELECT id FROM posts WHERE slug = ?').bind(slug).first();
    if (!r || r.id === exceptId) return slug;
  }
  return `${base.slice(0, 70)}-${crypto.randomUUID().slice(0, 8)}`;
}

/** Terima ISO atau "YYYY-MM-DDTHH:MM" (waktu Malaysia). Pulangkan ISO UTC atau null. */
export function parseTerbit(v) {
  if (v === null || v === undefined || v === '') return null;
  let s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) s += ':00+08:00';
  else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00+08:00';
  const d = new Date(s);
  if (isNaN(d) || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100) throw bad('Tarikh terbit tidak sah.');
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function validate(b, jenis) {
  const tajuk = noFormula(b.tajuk).trim().slice(0, 150);
  const ringkasan = noFormula(b.ringkasan || '').trim().slice(0, 300);
  const kandungan = cleanBody(b.kandungan);
  const kategori = String(b.kategori || KATEGORI[jenis][0]);
  const ralat = {};
  if (tajuk.length < 5) ralat.tajuk = 'Tajuk wajib (sekurang-kurangnya 5 aksara).';
  if (kandungan.length < 10) ralat.kandungan = 'Kandungan wajib (sekurang-kurangnya 10 aksara).';
  if (!KATEGORI[jenis].includes(kategori)) ralat.kategori = 'Kategori tidak sah.';
  if (b.status !== undefined && !['draf', 'terbit'].includes(b.status)) ralat.status = 'Status tidak sah.';
  if (b.khalayak !== undefined && !KHALAYAK.includes(b.khalayak)) ralat.khalayak = 'Pilihan khalayak tidak sah.';
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila lengkapkan borang.', { ralat });
  return { tajuk, ringkasan: ringkasan || null, kandungan, kategori };
}

/** Kandungan berbilang baris: kekalkan baris baru dan tab, buang aksara kawalan lain. Dipapar dengan textContent. */
export function cleanBody(v) {
  return String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000);
}

// ---------------- Bacaan: awam (tiada sesi) dan ahli (perlu sesi) ----------------

export const publicHome = (r, e) => home(e, UNTUK_AWAM);
export const publicList = (r, e) => senarai(r, e, UNTUK_AWAM);
export const publicGet = (r, e, slug) => butiran(e, slug, UNTUK_AWAM);
export const publicFile = (r, e, id) => failPos(e, id, UNTUK_AWAM);
export const ahliHome = async (r, e) => { await requireAuth(r, e); return home(e, UNTUK_AHLI); };
export const ahliList = async (r, e) => { await requireAuth(r, e); return senarai(r, e, UNTUK_AHLI); };
export const ahliGet = async (r, e, slug) => { await requireAuth(r, e); return butiran(e, slug, UNTUK_AHLI); };
export const ahliFile = async (r, e, id) => { await requireAuth(r, e); return failPos(e, id, UNTUK_AHLI); };

/** Data halaman hadapan: maklumat persatuan, pengumuman terkini (disemat dahulu) dan artikel terkini. */
async function home(env, untuk) {
  const now = nowIso();
  const [st, peng, art] = await env.DB.batch([
    env.DB.prepare(`SELECT kunci, nilai FROM settings WHERE kunci IN (${LAMAN_KUNCI.map(() => '?').join(',')})`).bind(...LAMAN_KUNCI),
    env.DB.prepare(`SELECT ${COL_RINGKAS} FROM posts p WHERE p.jenis = 'pengumuman' AND ${untuk.syarat} ORDER BY p.disemat DESC, p.terbit_pada DESC LIMIT 6`).bind(now),
    env.DB.prepare(`SELECT ${COL_RINGKAS} FROM posts p WHERE p.jenis = 'artikel' AND ${untuk.syarat} ORDER BY p.terbit_pada DESC LIMIT 3`).bind(now),
  ]);
  const info = Object.fromEntries(LAMAN_KUNCI.map((k) => [k, '']));
  for (const x of st.results) info[x.kunci] = x.nilai ?? '';
  return json({ ok: true, info, pengumuman: peng.results, artikel: art.results }, 200, { 'Cache-Control': untuk.cache });
}

async function senarai(request, env, untuk) {
  const p = new URL(request.url).searchParams;
  const jenis = p.get('jenis');
  if (!JENIS.includes(jenis)) throw bad('Jenis tidak sah.');
  const where = ['p.jenis = ?', untuk.syarat]; const binds = [jenis, nowIso()];
  const kat = p.get('kategori');
  if (kat) { if (!KATEGORI[jenis].includes(kat)) throw bad('Kategori tidak sah.'); where.push('p.kategori = ?'); binds.push(kat); }
  const page = pageNum(p.get('page'), 500);
  const w = where.join(' AND ');
  const order = jenis === 'pengumuman' ? 'p.disemat DESC, p.terbit_pada DESC' : 'p.terbit_pada DESC';
  const [total, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM posts p WHERE ${w}`).bind(...binds),
    env.DB.prepare(`SELECT ${COL_RINGKAS} FROM posts p WHERE ${w} ORDER BY ${order} LIMIT ${PER_PAGE} OFFSET ${(page - 1) * PER_PAGE}`).bind(...binds),
  ]);
  return json({ ok: true, page, per_page: PER_PAGE, total: total.results[0].n, kategori: KATEGORI[jenis], items: rows.results }, 200, { 'Cache-Control': untuk.cache });
}

async function butiran(env, slug, untuk) {
  const p = await env.DB.prepare(
    `SELECT p.id, p.jenis, p.slug, p.tajuk, p.ringkasan, p.kandungan, p.kategori, p.terbit_pada, p.disemat, p.khalayak, p.gambar_file_id, p.updated_at
       FROM posts p WHERE p.slug = ? AND ${untuk.syarat}`
  ).bind(String(slug).slice(0, 100), nowIso()).first();
  if (!p) throw notFound('Halaman tidak dijumpai.');
  const f = await env.DB.prepare("SELECT id, nama_asal, mime, saiz FROM post_files WHERE post_id = ? AND peranan = 'lampiran' ORDER BY created_at").bind(p.id).all();
  return json({ ok: true, post: p, lampiran: f.results }, 200, { 'Cache-Control': untuk.cache });
}

/** Fail pos yang sudah terbit sahaja. Draf atau berjadual: 404. */
async function failPos(env, fileId, untuk) {
  const f = await env.DB.prepare(
    `SELECT f.* FROM post_files f JOIN posts p ON p.id = f.post_id WHERE f.id = ? AND ${untuk.syarat}`
  ).bind(fileId, nowIso()).first();
  if (!f) throw notFound('Fail tidak dijumpai.');
  return streamFile(env, f, untuk.cacheFail);
}

async function streamFile(env, f, cache) {
  const { dataB64 } = await driveDownload(env, f.drive_file_id);
  const bytes = fromB64(dataB64);
  const mime = sniffMime(bytes) || 'application/octet-stream';
  const nama = (f.nama_asal || 'fail').replace(/[^\w.\- ]/g, '_').slice(0, 80) || 'fail';
  const ext = EXT[mime] || 'bin';
  return new Response(bytes, {
    headers: {
      'Content-Type': mime,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `inline; filename="${nama.toLowerCase().endsWith('.' + ext) ? nama : nama + '.' + ext}"`,
      'Cache-Control': cache,
    },
  });
}

// ---------------- Penulis (Admin, SU) ----------------

async function loadPost(env, id) {
  const p = await env.DB.prepare(
    `SELECT p.*, u.nama_paparan AS penulis, ub.nama_paparan AS dikemaskini_oleh FROM posts p
       LEFT JOIN users u ON u.id = p.penulis_user_id LEFT JOIN users ub ON ub.id = p.updated_by WHERE p.id = ?`
  ).bind(id).first();
  if (!p) throw notFound('Pos tidak dijumpai.');
  return p;
}

export async function listPosts(request, env) {
  await requireAuth(request, env, PENULIS);
  const p = new URL(request.url).searchParams;
  const where = []; const binds = [];
  if (JENIS.includes(p.get('jenis'))) { where.push('p.jenis = ?'); binds.push(p.get('jenis')); }
  const st = p.get('status');
  const now = nowIso();
  if (st === 'draf') where.push("p.status = 'draf'");
  else if (st === 'terbit') { where.push("p.status = 'terbit' AND p.terbit_pada <= ?"); binds.push(now); }
  else if (st === 'berjadual') { where.push("p.status = 'terbit' AND p.terbit_pada > ?"); binds.push(now); }
  const page = pageNum(p.get('page'), 1000);
  const w = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const [total, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM posts p${w}`).bind(...binds),
    env.DB.prepare(`SELECT ${COL_RINGKAS}, p.status, p.updated_at, u.nama_paparan AS penulis FROM posts p LEFT JOIN users u ON u.id = p.penulis_user_id${w}
      ORDER BY CASE p.status WHEN 'draf' THEN 0 ELSE 1 END, COALESCE(p.terbit_pada, p.updated_at) DESC LIMIT 25 OFFSET ${(page - 1) * 25}`).bind(...binds),
  ]);
  return json({ ok: true, page, per_page: 25, total: total.results[0].n, kategori: KATEGORI, sekarang: now, items: rows.results });
}

export async function getPost(request, env, id) {
  await requireAuth(request, env, PENULIS);
  const p = await loadPost(env, id);
  const f = await env.DB.prepare('SELECT id, peranan, nama_asal, mime, saiz FROM post_files WHERE post_id = ? ORDER BY created_at').bind(id).all();
  return json({ ok: true, post: p, fail: f.results, kategori: KATEGORI, sekarang: nowIso() });
}

export async function createPost(request, env) {
  const s = await requireAuth(request, env, PENULIS);
  const b = await readJson(request, 128 * 1024);
  const jenis = String(b.jenis || '');
  if (!JENIS.includes(jenis)) throw bad('Jenis tidak sah.');
  const v = validate(b, jenis);
  const status = b.status === 'terbit' ? 'terbit' : 'draf';
  let terbit = parseTerbit(b.terbit_pada);
  if (status === 'terbit' && !terbit) terbit = nowIso();
  const disemat = jenis === 'pengumuman' && b.disemat ? 1 : 0;
  const khalayak = b.khalayak || 'awam';
  const id = crypto.randomUUID();
  const slug = await uniqueSlug(env, v.tajuk);
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO posts (id, jenis, slug, tajuk, ringkasan, kandungan, kategori, status, terbit_pada, disemat, penulis_user_id, updated_by, created_at, updated_at, khalayak)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, jenis, slug, v.tajuk, v.ringkasan, v.kandungan, v.kategori, status, terbit, disemat, s.user_id, s.user_id, now, now, khalayak),
    auditStmt(env, { user_id: s.user_id, tindakan: 'CIPTA_POS', entiti: 'posts', entiti_id: id, ringkasan: `${jenis} ${status}${khalayak === 'ahli' ? ' (ahli sahaja)' : ''}: ${v.tajuk.slice(0, 80)}`, ip: s.ip }),
  ]);
  return json({ ok: true, id, slug }, 201);
}

export async function updatePost(request, env, id) {
  const s = await requireAuth(request, env, PENULIS);
  const p = await loadPost(env, id);
  const b = await readJson(request, 128 * 1024);
  const v = validate({ tajuk: p.tajuk, ringkasan: p.ringkasan, kandungan: p.kandungan, kategori: p.kategori, ...b }, p.jenis);
  const status = b.status === undefined ? p.status : b.status;
  let terbit = b.terbit_pada === undefined ? p.terbit_pada : parseTerbit(b.terbit_pada);
  if (status === 'terbit' && !terbit) terbit = nowIso();
  const disemat = p.jenis === 'pengumuman' ? (b.disemat === undefined ? p.disemat : (b.disemat ? 1 : 0)) : 0;
  const khalayak = b.khalayak === undefined ? p.khalayak : b.khalayak;
  // Slug kekal selepas pos pernah terbit supaya pautan yang dikongsi tidak rosak.
  const slug = p.status === 'draf' && v.tajuk !== p.tajuk ? await uniqueSlug(env, v.tajuk, id) : p.slug;
  const now = nowIso();
  const ubah = [];
  if (v.tajuk !== p.tajuk) ubah.push('tajuk');
  if (v.kandungan !== p.kandungan) ubah.push('kandungan');
  if (status !== p.status) ubah.push(`status ${p.status}->${status}`);
  if (terbit !== p.terbit_pada) ubah.push('tarikh terbit');
  if (disemat !== p.disemat) ubah.push(disemat ? 'disemat' : 'nyahsemat');
  if (khalayak !== p.khalayak) ubah.push(`khalayak ${p.khalayak}->${khalayak}`);
  await env.DB.batch([
    env.DB.prepare('UPDATE posts SET slug = ?, tajuk = ?, ringkasan = ?, kandungan = ?, kategori = ?, status = ?, terbit_pada = ?, disemat = ?, khalayak = ?, updated_by = ?, updated_at = ? WHERE id = ?')
      .bind(slug, v.tajuk, v.ringkasan, v.kandungan, v.kategori, status, terbit, disemat, khalayak, s.user_id, now, id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_POS', entiti: 'posts', entiti_id: id, ringkasan: (ubah.join(', ') || 'tiada perubahan utama').slice(0, 200), ip: s.ip }),
  ]);
  return json({ ok: true, id, slug });
}

export async function deletePost(request, env, id) {
  const s = await requireAuth(request, env, PENULIS);
  const p = await loadPost(env, id);
  const files = await env.DB.prepare('SELECT id, drive_file_id FROM post_files WHERE post_id = ?').bind(id).all();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM post_files WHERE post_id = ?').bind(id),
    env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'PADAM_POS', entiti: 'posts', entiti_id: id, ringkasan: `${p.jenis}: ${p.tajuk.slice(0, 80)}`, ip: s.ip }),
  ]);
  // Fail Drive dipindah ke _arkib (bukan padam kekal).
  for (const f of files.results) await discardDrive(env, f);
  return json({ ok: true });
}

/** Muat naik gambar muka (ganti yang lama) atau lampiran. Body: { peranan, fail: { nama_asal, data_base64 } }. */
export async function addPostFile(request, env, id) {
  const s = await requireAuth(request, env, PENULIS);
  const p = await loadPost(env, id);
  const b = await readJson(request, 3 * 1024 * 1024);
  const peranan = b.peranan === 'gambar' ? 'gambar' : 'lampiran';
  if (!b.fail || !b.fail.data_base64) throw bad('Tiada fail.');
  if (peranan === 'lampiran') {
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM post_files WHERE post_id = ? AND peranan = 'lampiran'").bind(id).first();
    if (n.n >= MAX_LAMPIRAN) throw new HttpError(409, 'HAD_LAMPIRAN', `Maksimum ${MAX_LAMPIRAN} lampiran.`);
  }
  const f = await uploadToDrive(env, peranan === 'gambar' ? 'gambar_laman' : 'lampiran_laman', b.fail);
  const now = nowIso();
  const lama = peranan === 'gambar' && p.gambar_file_id
    ? await env.DB.prepare('SELECT id, drive_file_id FROM post_files WHERE id = ?').bind(p.gambar_file_id).first() : null;
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO post_files (id, post_id, drive_file_id, peranan, nama_asal, mime, saiz, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(f.id, id, f.drive_file_id, peranan, f.nama_asal, f.mime, f.saiz, s.user_id, now),
      ...(peranan === 'gambar' ? [env.DB.prepare('UPDATE posts SET gambar_file_id = ?, updated_by = ?, updated_at = ? WHERE id = ?').bind(f.id, s.user_id, now, id)] : []),
      ...(lama ? [env.DB.prepare('DELETE FROM post_files WHERE id = ?').bind(lama.id)] : []),
      auditStmt(env, { user_id: s.user_id, tindakan: 'TAMBAH_FAIL_POS', entiti: 'posts', entiti_id: id, ringkasan: `${peranan} ${f.saiz}B`, ip: s.ip }),
    ]);
  } catch (e) { await discardDrive(env, f); throw e; }
  if (lama) await discardDrive(env, lama);
  return json({ ok: true, file: { id: f.id, peranan, nama_asal: f.nama_asal, mime: f.mime, saiz: f.saiz } }, 201);
}

export async function removePostFile(request, env, id, fileId) {
  const s = await requireAuth(request, env, PENULIS);
  await loadPost(env, id);
  const f = await env.DB.prepare('SELECT id, drive_file_id, peranan FROM post_files WHERE id = ? AND post_id = ?').bind(fileId, id).first();
  if (!f) throw notFound('Fail tidak dijumpai.');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM post_files WHERE id = ?').bind(f.id),
    env.DB.prepare('UPDATE posts SET gambar_file_id = NULL WHERE id = ? AND gambar_file_id = ?').bind(id, f.id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'BUANG_FAIL_POS', entiti: 'posts', entiti_id: id, ringkasan: f.peranan, ip: s.ip }),
  ]);
  await discardDrive(env, f);
  return json({ ok: true });
}

/** Penulis boleh lihat fail pos draf/berjadual (untuk pratonton). */
export async function staffFile(request, env, id, fileId) {
  await requireAuth(request, env, PENULIS);
  const f = await env.DB.prepare('SELECT * FROM post_files WHERE id = ? AND post_id = ?').bind(fileId, id).first();
  if (!f) throw notFound('Fail tidak dijumpai.');
  return streamFile(env, f, 'private, no-store');
}
