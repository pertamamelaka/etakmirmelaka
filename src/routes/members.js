// Fasa 2: Pangkalan data guru (F-03) dan import (F-04). S-05, S-06, S-07, S-08.
import { json, readJson, bad, notFound, forbidden, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import {
  normalizeIc, isValidIc, maskIc, nowIso, isDate, noFormula, normPhone, normEmail, normAlamat,
  URUS, IC_PENUH, HUBUNGAN, placeholders,
  pageNum,
} from '../lib/util.js';
import { syncDuesWithMember } from '../lib/dues.js';

const STATUS = ['Aktif', 'Berhenti', 'Pencen', 'Meninggal Dunia'];
const EDIT_ROLES = ['admin', 'su'];
const PAGE = 25;

function likeEscape(s) {
  return s.replace(/[\\%_]/g, (c) => '\\' + c);
}

/** Tapis medan ikut role (TRD s.6 jadual PDPA, BSD s.4 peraturan 5). */
export function memberView(m, s) {
  const self = s.member_id && s.member_id === m.id;
  const v = {
    id: m.id, nama: m.nama, daerah_id: m.daerah_id, daerah: m.daerah,
    ic_no: IC_PENUH.includes(s.role) || self ? m.ic_no : maskIc(m.ic_no),
    status: m.status, tarikh_status: m.tarikh_status, sekolah: m.sekolah, jawatan: m.jawatan,
    tarikh_lantik: m.tarikh_lantik, tarikh_mula_yuran: m.tarikh_mula_yuran, gambar_file_id: m.gambar_file_id,
    updated_at: m.updated_at,
  };
  if (HUBUNGAN.includes(s.role) || self) {
    Object.assign(v, { no_telefon: m.no_telefon, email: m.email, waris_nama: m.waris_nama, waris_telefon: m.waris_telefon });
  }
  // Alamat rumah: Admin, Setiausaha dan ahli sendiri sahaja (notis privasi).
  if (EDIT_ROLES.includes(s.role) || self) Object.assign(v, { alamat: m.alamat, belum_lengkap: !m.no_telefon || !m.alamat });
  if (HUBUNGAN.includes(s.role)) v.catatan = m.catatan;
  return v;
}

const SELECT = 'SELECT m.*, d.nama AS daerah FROM members m JOIN daerah d ON d.id = m.daerah_id';

export async function listMembers(request, env) {
  const s = await requireAuth(request, env, URUS);
  const p = new URL(request.url).searchParams;
  const q = (p.get('q') || '').trim().slice(0, 100);
  const daerah = Number(p.get('daerah_id') || 0);
  const status = p.get('status') || '';
  const page = pageNum(p.get('page'), 1000);
  const per = p.get('semua') === '1' ? 1000 : PAGE;
  const where = [];
  const binds = [];
  if (q) {
    const digits = q.replace(/[\s-]/g, '');
    if (/^\d{3,12}$/.test(digits)) { where.push("m.ic_no LIKE ? ESCAPE '\\'"); binds.push(likeEscape(digits) + '%'); }
    else { where.push("m.nama LIKE ? ESCAPE '\\'"); binds.push('%' + likeEscape(q.toUpperCase()) + '%'); }
  }
  if (daerah) { where.push('m.daerah_id = ?'); binds.push(daerah); }
  if (STATUS.includes(status)) { where.push('m.status = ?'); binds.push(status); }
  const w = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM members m${w}`).bind(...binds).first();
  const rows = await env.DB.prepare(`${SELECT}${w} ORDER BY d.id, m.nama LIMIT ${per} OFFSET ${(page - 1) * per}`).bind(...binds).all();
  return json({ ok: true, page, per_page: per, total: total.n, items: rows.results.map((m) => memberView(m, s)) });
}

export async function getMember(request, env, id) {
  const s = await requireAuth(request, env);
  if (!URUS.includes(s.role) && s.member_id !== id) throw forbidden();
  const m = await env.DB.prepare(`${SELECT} WHERE m.id = ?`).bind(id).first();
  if (!m) throw notFound('Rekod guru tidak dijumpai.');
  const akaun = URUS.includes(s.role)
    ? await env.DB.prepare('SELECT role, aktif, (email IS NOT NULL) AS ada_gmail FROM users WHERE member_id = ?').bind(id).first()
    : null;
  return json({ ok: true, member: memberView(m, s), akaun, boleh_edit: EDIT_ROLES.includes(s.role), sendiri: s.member_id === id });
}

/** Validasi medan penuh (admin/SU). Pulangkan { data, errors }. */
async function validateFull(env, b, existing) {
  const errors = {};
  const d = {};
  const nama = noFormula(b.nama).toUpperCase().replace(/\s+/g, ' ');
  if (nama.length < 3 || nama.length > 150) errors.nama = 'Nama wajib (3 hingga 150 aksara).';
  d.nama = nama;
  const ic = normalizeIc(b.ic_no);
  if (!isValidIc(ic)) errors.ic_no = 'No. IC mesti 12 digit.';
  else {
    const dup = await env.DB.prepare('SELECT id FROM members WHERE ic_no = ? AND id != ?').bind(ic, existing ? existing.id : '').first();
    if (dup) errors.ic_no = 'No. IC telah wujud dalam sistem.';
  }
  d.ic_no = ic;
  const daerah = await env.DB.prepare('SELECT id FROM daerah WHERE id = ?').bind(Number(b.daerah_id) || 0).first();
  if (!daerah) errors.daerah_id = 'Pilih daerah.';
  d.daerah_id = Number(b.daerah_id);
  const tel = normPhone(b.no_telefon); if (tel.error) errors.no_telefon = tel.error; d.no_telefon = tel.value;
  const em = normEmail(b.email); if (em.error) errors.email = em.error; d.email = em.value;
  const al = normAlamat(b.alamat); if (al.error && b.alamat !== (existing && existing.alamat)) errors.alamat = al.error; d.alamat = al.error ? existing?.alamat ?? null : al.value;
  // Guru baharu wajib lengkap. Rekod lama yang belum lengkap tidak disekat, hanya ditanda.
  if (!existing) {
    if (!d.no_telefon && !errors.no_telefon) errors.no_telefon = 'No. telefon wajib untuk guru baharu.';
    if (!d.alamat && !errors.alamat) errors.alamat = 'Alamat rumah wajib untuk guru baharu.';
    if (!d.email && !errors.email && b.tiada_emel !== true) errors.email = 'Isi emel, atau tandakan "Tiada emel".';
  }
  const wt = normPhone(b.waris_telefon); if (wt.error) errors.waris_telefon = wt.error; d.waris_telefon = wt.value;
  for (const [k, max] of [['sekolah', 150], ['jawatan', 100], ['waris_nama', 150], ['catatan', 1000]]) {
    const v = noFormula(b[k]);
    if (v.length > max) errors[k] = `Terlalu panjang (maks ${max}).`;
    d[k] = v || null;
  }
  for (const k of ['tarikh_lantik', 'tarikh_status']) {
    const v = b[k] ? String(b[k]) : '';
    if (v && !isDate(v)) errors[k] = 'Tarikh tidak sah.';
    d[k] = v || null;
  }
  const mula = b.tarikh_mula_yuran ? String(b.tarikh_mula_yuran) : '2020-01-01';
  if (!isDate(mula)) errors.tarikh_mula_yuran = 'Tarikh tidak sah.';
  d.tarikh_mula_yuran = mula;
  d.status = STATUS.includes(b.status) ? b.status : 'Aktif';
  if (d.status !== 'Aktif' && !d.tarikh_status) errors.tarikh_status = 'Tarikh status wajib jika status bukan Aktif.';
  if (d.status === 'Aktif') d.tarikh_status = null;
  return { d, errors };
}

export async function createMember(request, env) {
  const s = await requireAuth(request, env, EDIT_ROLES);
  const b = await readJson(request);
  const { d, errors } = await validateFull(env, b, null);
  if (Object.keys(errors).length) throw new HttpError(400, 'VALIDASI', 'Sila betulkan ralat pada borang.', { ralat: errors });
  const id = crypto.randomUUID();
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO members (id, ic_no, nama, daerah_id, no_telefon, email, sekolah, jawatan, tarikh_lantik, tarikh_mula_yuran,
        status, tarikh_status, waris_nama, waris_telefon, catatan, created_by, created_at, updated_at, alamat)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(id, d.ic_no, d.nama, d.daerah_id, d.no_telefon, d.email, d.sekolah, d.jawatan, d.tarikh_lantik, d.tarikh_mula_yuran,
      d.status, d.tarikh_status, d.waris_nama, d.waris_telefon, d.catatan, s.user_id, now, now, d.alamat),
    auditStmt(env, { user_id: s.user_id, tindakan: 'TAMBAH_GURU', entiti: 'members', entiti_id: id, ringkasan: `${d.nama} (${maskIc(d.ic_no)})`, ip: s.ip }),
  ]);
  await syncDuesWithMember(env, { id });
  return json({ ok: true, id }, 201);
}

export async function updateMember(request, env, id) {
  const s = await requireAuth(request, env);
  const m = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first();
  if (!m) throw notFound('Rekod guru tidak dijumpai.');
  const b = await readJson(request);
  const now = nowIso();

  if (EDIT_ROLES.includes(s.role)) {
    const { d, errors } = await validateFull(env, { ...m, ...b }, m);
    if (Object.keys(errors).length) throw new HttpError(400, 'VALIDASI', 'Sila betulkan ralat pada borang.', { ralat: errors });
    const changed = Object.keys(d).filter((k) => (d[k] ?? null) !== (m[k] ?? null));
    if (!changed.length) return json({ ok: true, berubah: [] });
    const stmts = [
      env.DB.prepare(`UPDATE members SET ${changed.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).bind(...changed.map((k) => d[k]), now, id),
      // Selaraskan salinan dalam users (nama paparan, IC untuk log masuk).
      env.DB.prepare('UPDATE users SET nama_paparan = ?, ic_no = ? WHERE member_id = ?').bind(d.nama, d.ic_no, id),
      ...(changed.includes('email') ? [env.DB.prepare("UPDATE activation_codes SET used_at = ? WHERE member_id = ? AND used_at IS NULL AND created_by LIKE 'emel:%'").bind(now, id)] : []),
      auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_GURU', entiti: 'members', entiti_id: id, ringkasan: `${d.nama}: ${changed.join(', ')}`, ip: s.ip }),
    ];
    await env.DB.batch(stmts);
    if (changed.some((k) => ['status', 'tarikh_status', 'tarikh_mula_yuran'].includes(k))) {
      await syncDuesWithMember(env, { ...m, ...d, id });
    }
    return json({ ok: true, berubah: changed });
  }

  // Guru: hanya telefon, email dan alamat sendiri (BSD s.4). Gambar melalui /api/files.
  if (s.member_id !== id) throw forbidden();
  const errors = {};
  const tel = normPhone(b.no_telefon); if (tel.error) errors.no_telefon = tel.error;
  const em = normEmail(b.email); if (em.error) errors.email = em.error;
  const al = b.alamat === undefined ? { value: m.alamat } : normAlamat(b.alamat); if (al.error) errors.alamat = al.error;
  if (Object.keys(errors).length) throw new HttpError(400, 'VALIDASI', 'Sila betulkan ralat pada borang.', { ralat: errors });
  await env.DB.batch([
    env.DB.prepare('UPDATE members SET no_telefon = ?, email = ?, alamat = ?, updated_at = ? WHERE id = ?').bind(tel.value, em.value, al.value, now, id),
    ...((em.value ?? null) !== (m.email ?? null) ? [env.DB.prepare("UPDATE activation_codes SET used_at = ? WHERE member_id = ? AND used_at IS NULL AND created_by LIKE 'emel:%'").bind(now, id)] : []),
    auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_PROFIL_SENDIRI', entiti: 'members', entiti_id: id, ringkasan: 'telefon/email/alamat', ip: s.ip }),
  ]);
  return json({ ok: true });
}

// ---------- Import (S-08) ----------

async function daerahMap(env) {
  const r = await env.DB.prepare('SELECT id, nama FROM daerah').all();
  const map = new Map();
  for (const d of r.results) map.set(d.nama.toUpperCase().replace(/\s+/g, ' '), d.id);
  return map;
}

/**
 * POST /api/members/import
 * { rows: [{ baris, nama, ic, daerah, emel?, telefon?, alamat?, status?, tahun_mula?, tahun_tamat? }], dry_run, batch_id?, nama_fail, selesai }
 * Maks 100 baris setiap permintaan (had D1). dry_run = semakan sahaja (pratonton).
 */
export async function importMembers(request, env) {
  const s = await requireAuth(request, env, EDIT_ROLES);
  const b = await readJson(request, 256 * 1024);
  const rows = Array.isArray(b.rows) ? b.rows : [];
  if (!rows.length || rows.length > 100) throw bad('Hantar 1 hingga 100 baris setiap kali.');
  const dmap = await daerahMap(env);

  const clean = rows.map((r, i) => {
    const baris = Number(r.baris) || i + 1;
    const nama = noFormula(r.nama).toUpperCase().replace(/\s+/g, ' ');
    const ic = normalizeIc(noFormula(r.ic));
    const daerahNama = noFormula(r.daerah).toUpperCase().replace(/\s+/g, ' ');
    const ralat = [];
    const em = normEmail(noFormula(r.emel));
    if (em.error) ralat.push('Emel tidak sah');
    if (nama.length < 3 || nama.length > 150) ralat.push('Nama kosong atau terlalu panjang');
    if (!isValidIc(ic)) ralat.push('IC tidak sah (mesti 12 digit)');
    const daerah_id = dmap.get(daerahNama);
    if (!daerah_id) ralat.push(`Daerah tidak dikenali: "${String(r.daerah ?? '').slice(0, 40)}"`);
    // Lajur pilihan: telefon, status, tahun mula dan tahun tamat keahlian.
    let telRaw = noFormula(r.telefon).replace(/[\s-]/g, '').replace(/^\+?60(?=1)/, '0');
    if (/^1\d{8,9}$/.test(telRaw)) telRaw = '0' + telRaw; // Excel membuang sifar di hadapan
    const tel = normPhone(telRaw);
    if (tel.error) ralat.push('No. telefon tidak sah');
    const al = normAlamat(r.alamat); if (al.error) ralat.push('Alamat tidak lengkap (perlu poskod)');
    const st = noFormula(r.status) || 'Aktif';
    const status = STATUS.find((x) => x.toLowerCase() === st.toLowerCase());
    if (!status) ralat.push(`Status mesti ${STATUS.join(', ')}`);
    const thn = (v, label) => { const t = String(v ?? '').trim(); if (!t) return null; const n = Number(t); if (!Number.isInteger(n) || n < 1980 || n > 2100) { ralat.push(`${label} tidak sah`); return null; } return n; };
    const mula = thn(r.tahun_mula, 'Tahun Mula'); const tamat = thn(r.tahun_tamat, 'Tahun Tamat');
    if (status && status !== 'Aktif' && !tamat) ralat.push(`Tahun Tamat wajib bagi status ${status}`);
    if (status === 'Aktif' && tamat) ralat.push('Tahun Tamat hanya untuk ahli yang tidak aktif');
    if (mula && tamat && tamat < mula) ralat.push('Tahun Tamat sebelum Tahun Mula');
    return { baris, nama, ic, daerah_id, email: em.value || null, tel: tel.value || null, alamat: al.value || null, status, mula: `${Math.max(mula || 2020, 2020)}-01-01`, tamat: tamat ? `${tamat}-12-31` : null, ralat };
  });
  // Pendua dalam kelompok ini
  const seen = new Map();
  for (const c of clean) {
    if (!isValidIc(c.ic)) continue;
    if (seen.has(c.ic)) c.ralat.push(`IC pendua dalam fail (baris ${seen.get(c.ic)})`);
    else seen.set(c.ic, c.baris);
  }
  // Pendua dengan DB
  const ics = [...seen.keys()];
  if (ics.length) {
    const r = await env.DB.prepare(`SELECT ic_no FROM members WHERE ic_no IN (${placeholders(ics.length)})`).bind(...ics).all();
    const inDb = new Set(r.results.map((x) => x.ic_no));
    for (const c of clean) if (inDb.has(c.ic) && !c.ralat.some((e) => e.startsWith('IC pendua dalam fail'))) c.ralat.push('IC telah wujud dalam sistem');
  }
  const valid = clean.filter((c) => !c.ralat.length);
  const errs = clean.filter((c) => c.ralat.length).map((c) => ({ baris: c.baris, ic: c.ic ? maskIc(c.ic) : '', nama: c.nama.slice(0, 60), ralat: c.ralat.join('; ') }));
  if (b.dry_run) return json({ ok: true, sah: valid.length, ralat: errs, pratonton: clean.slice(0, 20).map((c) => ({ baris: c.baris, nama: c.nama, ic: c.ic, daerah_id: c.daerah_id, ok: !c.ralat.length })) });

  const now = nowIso();
  let batchId = String(b.batch_id || '');
  const stmts = [];
  if (!batchId) {
    batchId = crypto.randomUUID();
    stmts.push(env.DB.prepare("INSERT INTO import_batches (id, jenis, nama_fail, bil_baris, bil_berjaya, bil_ralat, ralat_json, oleh_user_id, masa) VALUES (?, 'guru', ?, 0, 0, 0, '[]', ?, ?)")
      .bind(batchId, noFormula(b.nama_fail).slice(0, 150) || null, s.user_id, now));
  } else {
    const ib = await env.DB.prepare("SELECT oleh_user_id FROM import_batches WHERE id = ? AND jenis = 'guru'").bind(batchId).first();
    if (!ib || ib.oleh_user_id !== s.user_id) throw bad('Kelompok import tidak sah.');
  }
  for (const c of valid) {
    stmts.push(env.DB.prepare(
      'INSERT OR IGNORE INTO members (id, ic_no, nama, daerah_id, email, no_telefon, status, tarikh_mula_yuran, tarikh_status, created_by, created_at, updated_at, alamat) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
    ).bind(crypto.randomUUID(), c.ic, c.nama, c.daerah_id, c.email, c.tel, c.status, c.mula, c.tamat, s.user_id, now, now, c.alamat));
  }
  stmts.push(env.DB.prepare(
    `UPDATE import_batches SET bil_baris = bil_baris + ?, bil_berjaya = bil_berjaya + ?, bil_ralat = bil_ralat + ?,
       ralat_json = CASE WHEN length(ralat_json) > 60000 THEN ralat_json ELSE json_insert(ralat_json, '$[#]', json(?)) END WHERE id = ?`
  ).bind(rows.length, valid.length, errs.length, JSON.stringify(errs), batchId));
  if (b.selesai) {
    stmts.push(auditStmt(env, { user_id: s.user_id, tindakan: 'IMPORT_GURU', entiti: 'import_batches', entiti_id: batchId, ringkasan: `fail ${noFormula(b.nama_fail).slice(0, 80)}`, ip: s.ip }));
  }
  await env.DB.batch(stmts);
  const ib = await env.DB.prepare('SELECT bil_baris, bil_berjaya, bil_ralat FROM import_batches WHERE id = ?').bind(batchId).first();
  return json({ ok: true, batch_id: batchId, berjaya: valid.length, ralat: errs, kumulatif: ib });
}

export async function listImportBatches(request, env) {
  const s = await requireAuth(request, env, ['admin', 'su']);
  const jenis = new URL(request.url).searchParams.get('jenis') === 'bayaran' ? 'bayaran' : 'guru';
  if (jenis === 'bayaran' && s.role !== 'admin') throw forbidden();
  const r = await env.DB.prepare(
    `SELECT b.id, b.nama_fail, b.bil_baris, b.bil_berjaya, b.bil_ralat, b.masa, u.nama_paparan AS oleh
       FROM import_batches b LEFT JOIN users u ON u.id = b.oleh_user_id WHERE b.jenis = ? ORDER BY b.masa DESC LIMIT 20`
  ).bind(jenis).all();
  return json({ ok: true, items: r.results });
}
