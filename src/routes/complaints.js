// Fasa 6: Aduan (F-12). S-22 senarai, S-23 borang, S-24 butiran. Bendahari ditolak di server.
import { json, readJson, bad, forbidden, notFound, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { nowIso, noFormula, maskIc, pageNum } from '../lib/util.js';
import { nextRef } from '../lib/counters.js';
import { uploadToDrive, fileInsertStmt, discardDrive } from '../lib/storage.js';

export const ADUAN_STAFF = ['admin', 'ydp', 'su'];
const BOLEH = ['guru', ...ADUAN_STAFF];
const STATUS = ['Baharu', 'Dalam Semakan', 'Selesai'];

export async function createComplaint(request, env) {
  const s = await requireAuth(request, env, BOLEH);
  const b = await readJson(request, 3 * 1024 * 1024);
  const tajuk = noFormula(b.tajuk).slice(0, 150);
  const butiran = noFormula(b.butiran).slice(0, 5000);
  const ralat = {};
  if (tajuk.length < 5) ralat.tajuk = 'Tajuk wajib (sekurang-kurangnya 5 aksara).';
  if (butiran.length < 10) ralat.butiran = 'Butiran wajib (sekurang-kurangnya 10 aksara).';
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila lengkapkan borang.', { ralat });
  let terhadap = null;
  if (b.terhadap_member_id && ADUAN_STAFF.includes(s.role)) {
    const m = await env.DB.prepare('SELECT id FROM members WHERE id = ?').bind(String(b.terhadap_member_id)).first();
    if (!m) throw bad('Guru yang diadu tidak dijumpai.');
    terhadap = m.id;
  }
  const f = b.lampiran && b.lampiran.data_base64 ? await uploadToDrive(env, 'lampiran_aduan', b.lampiran) : null;
  const id = crypto.randomUUID();
  const no = await nextRef(env, 'aduan', 'AD', 4);
  const now = nowIso();
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO complaints (id, no_aduan, pengadu_user_id, terhadap_member_id, tajuk, butiran, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(id, no, s.user_id, terhadap, tajuk, butiran, 'Baharu', now, now),
      ...(f ? [fileInsertStmt(env, f, id, s.user_id)] : []),
      auditStmt(env, { user_id: s.user_id, tindakan: 'HANTAR_ADUAN', entiti: 'complaints', entiti_id: id, ringkasan: no, ip: s.ip }),
    ]);
  } catch (e) { if (f) await discardDrive(env, f); throw e; }
  return json({ ok: true, id, no_aduan: no }, 201);
}

export async function listComplaints(request, env) {
  const s = await requireAuth(request, env, BOLEH);
  const p = new URL(request.url).searchParams;
  const staff = ADUAN_STAFF.includes(s.role);
  const where = []; const binds = [];
  if (!staff) { where.push('c.pengadu_user_id = ?'); binds.push(s.user_id); }
  if (STATUS.includes(p.get('status'))) { where.push('c.status = ?'); binds.push(p.get('status')); }
  const page = pageNum(p.get('page'), 1000);
  const w = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const cols = staff
    ? 'c.id, c.no_aduan, c.tajuk, c.status, c.created_at, c.updated_at, u.nama_paparan AS pengadu, m.nama AS terhadap'
    : 'c.id, c.no_aduan, c.tajuk, c.status, c.created_at, c.updated_at';
  const [total, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM complaints c${w}`).bind(...binds),
    env.DB.prepare(`SELECT ${cols} FROM complaints c LEFT JOIN users u ON u.id = c.pengadu_user_id LEFT JOIN members m ON m.id = c.terhadap_member_id${w}
      ORDER BY CASE c.status WHEN 'Baharu' THEN 0 WHEN 'Dalam Semakan' THEN 1 ELSE 2 END, c.created_at DESC LIMIT 25 OFFSET ${(page - 1) * 25}`).bind(...binds),
  ]);
  return json({ ok: true, page, per_page: 25, total: total.results[0].n, items: rows.results });
}

async function load(env, s, id) {
  const c = await env.DB.prepare(
    `SELECT c.*, u.nama_paparan AS pengadu, m.nama AS terhadap, m.ic_no AS terhadap_ic, ub.nama_paparan AS dikemaskini_oleh
       FROM complaints c LEFT JOIN users u ON u.id = c.pengadu_user_id LEFT JOIN members m ON m.id = c.terhadap_member_id
       LEFT JOIN users ub ON ub.id = c.updated_by WHERE c.id = ?`
  ).bind(id).first();
  if (!c) throw notFound('Aduan tidak dijumpai.');
  const staff = ADUAN_STAFF.includes(s.role);
  if (!staff && c.pengadu_user_id !== s.user_id) throw notFound('Aduan tidak dijumpai.');
  return { c, staff };
}

export async function getComplaint(request, env, id) {
  const s = await requireAuth(request, env, BOLEH);
  const { c, staff } = await load(env, s, id);
  const files = await env.DB.prepare("SELECT id, nama_asal, mime, saiz FROM files WHERE kaitan_jenis = 'complaint' AND kaitan_id = ?").bind(id).all();
  if (staff) {
    await auditStmt(env, { user_id: s.user_id, tindakan: 'LIHAT_ADUAN', entiti: 'complaints', entiti_id: id, ringkasan: c.no_aduan, ip: s.ip }).run();
    return json({ ok: true, staff: true, aduan: { ...c, terhadap_ic: maskIc(c.terhadap_ic) }, lampiran: files.results });
  }
  return json({ ok: true, staff: false, aduan: { id: c.id, no_aduan: c.no_aduan, tajuk: c.tajuk, butiran: c.butiran, status: c.status, created_at: c.created_at, updated_at: c.updated_at }, lampiran: files.results });
}

export async function updateComplaint(request, env, id) {
  const s = await requireAuth(request, env, ADUAN_STAFF);
  const { c } = await load(env, s, id);
  const b = await readJson(request);
  const status = b.status === undefined ? c.status : b.status;
  if (!STATUS.includes(status)) throw bad('Status tidak sah.');
  const catatan = b.catatan_dalaman === undefined ? c.catatan_dalaman : noFormula(b.catatan_dalaman).slice(0, 3000) || null;
  await env.DB.batch([
    env.DB.prepare('UPDATE complaints SET status = ?, catatan_dalaman = ?, updated_by = ?, updated_at = ? WHERE id = ?').bind(status, catatan, s.user_id, nowIso(), id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_ADUAN', entiti: 'complaints', entiti_id: id, ringkasan: `${c.no_aduan}: ${c.status} -> ${status}`, ip: s.ip }),
  ]);
  return json({ ok: true });
}

/** Kebenaran fail lampiran aduan (dipanggil dari files-authz). */
export async function canReadComplaintFile(env, p, f) {
  if (f.jenis !== 'lampiran_aduan') return false;
  if (ADUAN_STAFF.includes(p.role)) return true;
  const c = await env.DB.prepare('SELECT pengadu_user_id FROM complaints WHERE id = ?').bind(f.kaitan_id).first();
  return !!c && c.pengadu_user_id === p.user_id;
}
