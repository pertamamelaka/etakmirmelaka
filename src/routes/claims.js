// Fasa 7: Tuntutan (F-11). S-19 senarai, S-20 borang, S-21 butiran & kelulusan.
// Aliran sementara (PRD andaian 7): Guru Hantar -> SU Semak/Pulang -> Bendahari Sahkan -> YDP Lulus/Tolak -> Bendahari Bayar.
// Peralihan status hanya di server; claim_events hanya ditambah (tiada UPDATE/DELETE).
import { json, readJson, bad, forbidden, notFound, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt } from '../lib/audit.js';
import { nowIso, noFormula, maskIc, isDate, myToday, myYm, URUS, pageNum } from '../lib/util.js';
import { nextRef } from '../lib/counters.js';
import { uploadToDrive, fileInsertStmt, discardDrive } from '../lib/storage.js';
import { guardStmt, isGuardError } from '../lib/payments.js';

const STAFF = URUS; // admin (baca sahaja), ydp, su, bendahari
const MAX_LAMPIRAN = 5;

// tindakan -> { role, dari, ke }
const ALIRAN = {
  Hantar: { role: 'pemohon', dari: ['Draf'], ke: 'Dihantar' },
  Semak: { role: 'su', dari: ['Dihantar'], ke: 'Disemak' },
  Pulang: { role: 'su', dari: ['Dihantar'], ke: 'Draf' },
  Sahkan: { role: 'bendahari', dari: ['Disemak'], ke: 'Disahkan' },
  Lulus: { role: 'ydp', dari: ['Disahkan'], ke: 'Diluluskan' },
  Tolak: { role: 'ydp', dari: ['Disahkan'], ke: 'Ditolak' },
  Bayar: { role: 'bendahari', dari: ['Diluluskan'], ke: 'Dibayar' },
};
// Status yang menunggu tindakan role ini.
const MENUNGGU = { su: ['Dihantar'], bendahari: ['Disemak', 'Diluluskan'], ydp: ['Disahkan'] };

function senFromRm(v, label) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) throw bad(`${label} tidak sah.`);
  return Math.round(n * 100);
}

async function needMember(s) {
  if (!s.member_id) throw forbidden('Akaun anda tidak dipautkan kepada rekod guru.');
  return s.member_id;
}

async function loadType(env, id, { aktif = true } = {}) {
  const t = await env.DB.prepare('SELECT * FROM claim_types WHERE id = ?').bind(Number(id) || 0).first();
  if (!t || (aktif && !t.aktif)) throw bad('Jenis tuntutan tidak sah atau tidak aktif.');
  return t;
}

/** Sahkan medan borang. Pulangkan nilai yang dibersihkan. */
function validateFields(b, t) {
  const ralat = {};
  const tarikh = String(b.tarikh_kejadian || '');
  if (!isDate(tarikh)) ralat.tarikh_kejadian = 'Tarikh kejadian wajib.';
  else if (tarikh > myToday()) ralat.tarikh_kejadian = 'Tarikh kejadian tidak boleh pada masa hadapan.';
  else if (tarikh < '2015-01-01') ralat.tarikh_kejadian = 'Tarikh kejadian terlalu lama.';
  const butiran = noFormula(b.butiran).slice(0, 3000);
  if (butiran.length < 10) ralat.butiran = 'Butiran wajib (sekurang-kurangnya 10 aksara).';
  let jumlah = null;
  try { jumlah = senFromRm(b.jumlah_dituntut, 'Jumlah dituntut'); } catch (e) { ralat.jumlah_dituntut = e.message; }
  if (t.kadar_tetap_sen != null) jumlah = t.kadar_tetap_sen;
  else if (jumlah != null && t.had_maksimum_sen != null && jumlah > t.had_maksimum_sen) ralat.jumlah_dituntut = `Melebihi had maksimum RM${(t.had_maksimum_sen / 100).toFixed(2)}.`;
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila semak borang.', { ralat });
  return { tarikh, butiran, jumlah };
}

/** Persetujuan data kesihatan (F-16): wajib bagi jenis berkaitan; direkod dalam consents. */
function consentStmts(env, s, t, b) {
  if (!t.perlu_persetujuan_kesihatan) return [];
  if (b.persetujuan_kesihatan !== true) throw new HttpError(400, 'PERLU_PERSETUJUAN_KESIHATAN', 'Sila tandakan persetujuan pemprosesan data kesihatan.');
  return [env.DB.prepare(
    `INSERT INTO consents (user_id, versi_notis, jenis, masa)
     SELECT ?, (SELECT nilai FROM settings WHERE kunci = 'versi_notis_privasi'), 'kesihatan', ?
     WHERE NOT EXISTS (SELECT 1 FROM consents WHERE user_id = ? AND jenis = 'kesihatan'
       AND versi_notis = (SELECT nilai FROM settings WHERE kunci = 'versi_notis_privasi'))`
  ).bind(s.user_id, nowIso(), s.user_id)];
}

export async function createClaim(request, env) {
  const s = await requireAuth(request, env);
  const memberId = await needMember(s);
  const b = await readJson(request, 3 * 1024 * 1024);
  const t = await loadType(env, b.claim_type_id);
  const v = validateFields(b, t);
  const consent = consentStmts(env, s, t, b);
  const f = b.lampiran && b.lampiran.data_base64 ? await uploadToDrive(env, 'lampiran_tuntutan', b.lampiran) : null;
  const id = crypto.randomUUID();
  const now = nowIso();
  try {
    const no = await nextRef(env, 'tuntutan', 'TN', 4);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO claims (id, no_tuntutan, member_id, claim_type_id, tarikh_kejadian, butiran, jumlah_dituntut_sen, status, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,'Draf',?,?)`).bind(id, no, memberId, t.id, v.tarikh, v.butiran, v.jumlah, now, now),
      ...consent,
      ...(f ? [fileInsertStmt(env, f, id, s.user_id)] : []),
      auditStmt(env, { user_id: s.user_id, tindakan: 'CIPTA_TUNTUTAN', entiti: 'claims', entiti_id: id, ringkasan: `${no} ${t.nama}`, ip: s.ip }),
    ]);
    return json({ ok: true, id, no_tuntutan: no }, 201);
  } catch (e) { if (f) await discardDrive(env, f); throw e; }
}

async function load(env, s, id) {
  const c = await env.DB.prepare(
    `SELECT c.*, t.nama AS jenis, t.kadar_tetap_sen, t.had_maksimum_sen, t.syarat, t.dokumen_diperlukan, t.perlu_persetujuan_kesihatan,
            m.nama AS pemohon, m.ic_no, m.no_telefon AS telefon, d.nama AS daerah
       FROM claims c JOIN claim_types t ON t.id = c.claim_type_id JOIN members m ON m.id = c.member_id LEFT JOIN daerah d ON d.id = m.daerah_id
      WHERE c.id = ?`
  ).bind(id).first();
  if (!c) throw notFound('Tuntutan tidak dijumpai.');
  const sendiri = !!s.member_id && s.member_id === c.member_id;
  const staff = STAFF.includes(s.role);
  // Draf hanya dilihat pemohon. Pengurusan nampak selepas dihantar.
  if (!sendiri && (!staff || c.status === 'Draf')) throw notFound('Tuntutan tidak dijumpai.');
  return { c, sendiri, staff };
}

export async function updateClaim(request, env, id) {
  const s = await requireAuth(request, env);
  const { c, sendiri } = await load(env, s, id);
  if (!sendiri) throw notFound('Tuntutan tidak dijumpai.');
  if (c.status !== 'Draf') throw new HttpError(409, 'BUKAN_DRAF', 'Tuntutan hanya boleh diubah semasa Draf.');
  const b = await readJson(request);
  const t = await loadType(env, b.claim_type_id ?? c.claim_type_id);
  const v = validateFields(b, t);
  const consent = consentStmts(env, s, t, b);
  try {
    await env.DB.batch([
      env.DB.prepare(`UPDATE claims SET claim_type_id = ?, tarikh_kejadian = ?, butiran = ?, jumlah_dituntut_sen = ?, updated_at = ? WHERE id = ? AND status = 'Draf'`)
        .bind(t.id, v.tarikh, v.butiran, v.jumlah, nowIso(), id),
      guardStmt(env, 'changes() = 0', []),
      ...consent,
    ]);
  } catch (e) { if (isGuardError(e)) throw new HttpError(409, 'BUKAN_DRAF', 'Tuntutan hanya boleh diubah semasa Draf.'); throw e; }
  return json({ ok: true });
}

export async function addAttachment(request, env, id) {
  const s = await requireAuth(request, env);
  const { c, sendiri } = await load(env, s, id);
  if (!sendiri) throw notFound('Tuntutan tidak dijumpai.');
  if (c.status !== 'Draf') throw new HttpError(409, 'BUKAN_DRAF', 'Lampiran hanya boleh ditambah semasa Draf.');
  const b = await readJson(request, 3 * 1024 * 1024);
  const consent = consentStmts(env, s, c, b);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM files WHERE kaitan_jenis = 'claim' AND kaitan_id = ?").bind(id).first();
  if (n.n >= MAX_LAMPIRAN) throw new HttpError(409, 'HAD_LAMPIRAN', `Maksimum ${MAX_LAMPIRAN} lampiran.`);
  if (!b.lampiran || !b.lampiran.data_base64) throw bad('Tiada fail.');
  const f = await uploadToDrive(env, 'lampiran_tuntutan', b.lampiran);
  try {
    await env.DB.batch([
      fileInsertStmt(env, f, id, s.user_id),
      guardStmt(env, "(SELECT status FROM claims WHERE id = ?) != 'Draf' OR (SELECT COUNT(*) FROM files WHERE kaitan_jenis = 'claim' AND kaitan_id = ?) > ?", [id, id, MAX_LAMPIRAN]),
      ...consent,
    ]);
  } catch (e) {
    await discardDrive(env, f);
    if (isGuardError(e)) throw new HttpError(409, 'BUKAN_DRAF', 'Lampiran tidak dapat ditambah (status berubah atau had dicapai).');
    throw e;
  }
  return json({ ok: true, id: f.id }, 201);
}

export async function removeAttachment(request, env, id, fileId) {
  const s = await requireAuth(request, env);
  const { c, sendiri } = await load(env, s, id);
  if (!sendiri) throw notFound('Tuntutan tidak dijumpai.');
  if (c.status !== 'Draf') throw new HttpError(409, 'BUKAN_DRAF', 'Lampiran hanya boleh dibuang semasa Draf.');
  const f = await env.DB.prepare("SELECT id, drive_file_id FROM files WHERE id = ? AND kaitan_jenis = 'claim' AND kaitan_id = ?").bind(fileId, id).first();
  if (!f) throw notFound('Lampiran tidak dijumpai.');
  await env.DB.prepare('DELETE FROM files WHERE id = ?').bind(f.id).run();
  await discardDrive(env, f);
  return json({ ok: true });
}

export async function listClaims(request, env) {
  const s = await requireAuth(request, env);
  const p = new URL(request.url).searchParams;
  const staff = STAFF.includes(s.role) && p.get('skop') !== 'saya';
  const where = []; const binds = [];
  if (!staff) {
    if (!s.member_id) return json({ ok: true, page: 1, per_page: 25, total: 0, items: [] });
    where.push('c.member_id = ?'); binds.push(s.member_id);
  } else {
    where.push("c.status != 'Draf'");
  }
  const st = p.get('status');
  if (st === 'menunggu' && staff) {
    const list = MENUNGGU[s.role] || [];
    if (!list.length) where.push('0');
    else { where.push(`c.status IN (${list.map(() => '?').join(',')})`); binds.push(...list); }
  } else if (st && Object.values(ALIRAN).some((a) => a.ke === st || a.dari.includes(st))) { where.push('c.status = ?'); binds.push(st); }
  if (p.get('jenis')) { where.push('c.claim_type_id = ?'); binds.push(Number(p.get('jenis')) || 0); }
  const page = pageNum(p.get('page'), 1000);
  const w = ' WHERE ' + where.join(' AND ');
  const [total, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM claims c${w}`).bind(...binds),
    env.DB.prepare(`SELECT c.id, c.no_tuntutan, c.status, c.tarikh_kejadian, c.jumlah_dituntut_sen, c.jumlah_diluluskan_sen, c.created_at, c.updated_at,
        t.nama AS jenis${staff ? ', m.nama AS pemohon, d.nama AS daerah' : ''}
        FROM claims c JOIN claim_types t ON t.id = c.claim_type_id JOIN members m ON m.id = c.member_id LEFT JOIN daerah d ON d.id = m.daerah_id${w}
        ORDER BY c.updated_at DESC LIMIT 25 OFFSET ${(page - 1) * 25}`).bind(...binds),
  ]);
  return json({ ok: true, staff, page, per_page: 25, total: total.results[0].n, items: rows.results });
}

export async function getClaim(request, env, id) {
  const s = await requireAuth(request, env);
  const { c, sendiri, staff } = await load(env, s, id);
  const [files, events] = await env.DB.batch([
    env.DB.prepare("SELECT id, nama_asal, mime, saiz, created_at FROM files WHERE kaitan_jenis = 'claim' AND kaitan_id = ? ORDER BY created_at").bind(id),
    env.DB.prepare('SELECT e.tindakan, e.catatan, e.masa, u.nama_paparan AS oleh, u.role FROM claim_events e LEFT JOIN users u ON u.id = e.oleh_user_id WHERE e.claim_id = ? ORDER BY e.id').bind(id),
  ]);
  const { ic_no, ...rest } = c;
  const out = { ...rest, ic: staff ? maskIc(ic_no) : undefined, telefon: staff || sendiri ? c.telefon : undefined };
  // Bendahari perlu status yuran pemohon untuk peringkat Sahkan.
  let yuran = null;
  if (staff && ['bendahari', 'ydp', 'admin'].includes(s.role)) {
    const ym = myYm();
    yuran = await env.DB.prepare(
      `SELECT SUM(CASE WHEN status = 'Belum Bayar' AND (tahun * 100 + bulan) <= ? THEN 1 ELSE 0 END) AS bulan_tertunggak,
              SUM(CASE WHEN status = 'Belum Bayar' AND (tahun * 100 + bulan) <= ? THEN jumlah_sen - dibayar_sen ELSE 0 END) AS tunggakan_sen,
              SUM(CASE WHEN status = 'Menunggu Pengesahan' THEN 1 ELSE 0 END) AS bulan_menunggu
         FROM fee_dues WHERE member_id = ?`
    ).bind(ym, ym, c.member_id).first();
  }
  const boleh = [];
  for (const [k, a] of Object.entries(ALIRAN)) {
    if (!a.dari.includes(c.status)) continue;
    if (a.role === 'pemohon' ? sendiri : (a.role === s.role && !sendiri)) boleh.push(k);
  }
  return json({ ok: true, staff, sendiri, tuntutan: out, lampiran: files.results, sejarah: events.results, yuran, boleh });
}

export async function actOnClaim(request, env, id) {
  const s = await requireAuth(request, env);
  const b = await readJson(request);
  const tindakan = String(b.tindakan || '');
  const a = ALIRAN[tindakan];
  if (!a) throw bad('Tindakan tidak sah.');
  const { c, sendiri } = await load(env, s, id);
  if (a.role === 'pemohon') {
    if (!sendiri) throw forbidden();
  } else {
    if (s.role !== a.role) throw forbidden('Tindakan ini bukan untuk peranan anda.');
    // Pengasingan tugas: pegawai tidak memproses tuntutan sendiri.
    if (sendiri) throw forbidden('Anda tidak boleh memproses tuntutan anda sendiri.', 'PENGASINGAN_TUGAS');
  }
  if (!a.dari.includes(c.status)) throw new HttpError(409, 'STATUS_BERUBAH', `Tuntutan berstatus ${c.status}; tindakan ${tindakan} tidak dibenarkan.`);

  const catatan = noFormula(b.catatan).slice(0, 1000) || null;
  const now = nowIso();
  const sets = ['status = ?', 'updated_at = ?']; const vals = [a.ke, now];
  let ringkas = '';
  if (tindakan === 'Hantar') {
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM files WHERE kaitan_jenis = 'claim' AND kaitan_id = ?").bind(id).first();
    if (n.n < 1) throw bad('Sila muat naik sekurang-kurangnya satu dokumen sokongan sebelum menghantar.', 'PERLU_LAMPIRAN');
  }
  if ((tindakan === 'Pulang' || tindakan === 'Tolak') && (!catatan || catatan.length < 5)) throw bad('Sila nyatakan sebab (sekurang-kurangnya 5 aksara).');
  if (tindakan === 'Lulus') {
    let j;
    try { j = senFromRm(b.jumlah_diluluskan, 'Jumlah diluluskan'); } catch (e) { throw bad(e.message); }
    if (!j || j <= 0) throw bad('Jumlah diluluskan wajib dan mesti lebih daripada RM0.');
    if (c.had_maksimum_sen != null && j > c.had_maksimum_sen) throw bad(`Melebihi had maksimum RM${(c.had_maksimum_sen / 100).toFixed(2)}.`);
    sets.push('jumlah_diluluskan_sen = ?'); vals.push(j);
    ringkas = ` RM${(j / 100).toFixed(2)}`;
  }
  if (tindakan === 'Bayar') {
    const tarikh = String(b.bayar_tarikh || '');
    const ruj = noFormula(b.bayar_rujukan).slice(0, 100);
    if (!isDate(tarikh) || tarikh > myToday()) throw bad('Tarikh bayaran tidak sah.');
    if (ruj.length < 3) throw bad('Rujukan bayaran wajib (cth no. transaksi bank).');
    const akaun = b.bayar_akaun === 'Tunai' ? 'Tunai' : 'Bank';
    sets.push('bayar_tarikh = ?', 'bayar_rujukan = ?', 'bayar_akaun = ?'); vals.push(tarikh, ruj, akaun);
    ringkas = ` ${tarikh} ${ruj} (${akaun})`;
  }
  const statusAsal = c.status;
  try {
    await env.DB.batch([
      env.DB.prepare(`UPDATE claims SET ${sets.join(', ')} WHERE id = ? AND status = ?`).bind(...vals, id, statusAsal),
      guardStmt(env, 'changes() = 0', []),
      env.DB.prepare('INSERT INTO claim_events (claim_id, tindakan, oleh_user_id, catatan, masa) VALUES (?,?,?,?,?)').bind(id, tindakan, s.user_id, catatan, now),
      auditStmt(env, { user_id: s.user_id, tindakan: 'TUNTUTAN_' + tindakan.toUpperCase(), entiti: 'claims', entiti_id: id, ringkasan: `${c.no_tuntutan}: ${statusAsal} -> ${a.ke}${ringkas}`, ip: s.ip }),
    ]);
  } catch (e) {
    if (isGuardError(e)) throw new HttpError(409, 'STATUS_BERUBAH', 'Tuntutan telah diproses oleh orang lain. Sila muat semula.');
    throw e;
  }
  return json({ ok: true, status: a.ke });
}

/** Kebenaran fail lampiran tuntutan: pemohon, SU, Bendahari, YDP; Admin baca. Draf: pemohon sahaja. */
export async function canReadClaimFile(env, p, f) {
  if (f.jenis !== 'lampiran_tuntutan') return false;
  const c = await env.DB.prepare('SELECT member_id, status FROM claims WHERE id = ?').bind(f.kaitan_id).first();
  if (!c) return false;
  if (p.member_id && c.member_id === p.member_id) return true;
  return STAFF.includes(p.role) && c.status !== 'Draf';
}

// ---- Jenis tuntutan (S-27, admin) ----
export async function listClaimTypes(request, env) {
  const s = await requireAuth(request, env);
  const semua = s.role === 'admin' && new URL(request.url).searchParams.get('semua') === '1';
  const r = await env.DB.prepare(`SELECT * FROM claim_types${semua ? '' : ' WHERE aktif = 1'} ORDER BY nama`).all();
  return json({ ok: true, items: r.results });
}

function typeFields(b) {
  const nama = noFormula(b.nama).slice(0, 80);
  if (nama.length < 2) throw bad('Nama jenis wajib.');
  const kadar = senFromRm(b.kadar_tetap, 'Kadar tetap');
  const had = senFromRm(b.had_maksimum, 'Had maksimum');
  if (kadar != null && had != null && kadar > had) throw bad('Kadar tetap tidak boleh melebihi had maksimum.');
  return [nama, b.aktif === false || b.aktif === 0 ? 0 : 1, kadar, had,
    noFormula(b.syarat).slice(0, 2000) || null, noFormula(b.dokumen_diperlukan).slice(0, 1000) || null, b.perlu_persetujuan_kesihatan ? 1 : 0];
}

export async function createClaimType(request, env) {
  const s = await requireAuth(request, env, ['admin']);
  const v = typeFields(await readJson(request));
  try {
    const r = await env.DB.prepare(`INSERT INTO claim_types (nama, aktif, kadar_tetap_sen, had_maksimum_sen, syarat, dokumen_diperlukan, perlu_persetujuan_kesihatan)
      VALUES (?,?,?,?,?,?,?) RETURNING id`).bind(...v).first();
    await auditStmt(env, { user_id: s.user_id, tindakan: 'TAMBAH_JENIS_TUNTUTAN', entiti: 'claim_types', entiti_id: String(r.id), ringkasan: v[0], ip: s.ip }).run();
    return json({ ok: true, id: r.id }, 201);
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new HttpError(409, 'NAMA_WUJUD', 'Nama jenis tuntutan sudah wujud.');
    throw e;
  }
}

export async function updateClaimType(request, env, id) {
  const s = await requireAuth(request, env, ['admin']);
  const v = typeFields(await readJson(request));
  try {
    const r = await env.DB.prepare(`UPDATE claim_types SET nama = ?, aktif = ?, kadar_tetap_sen = ?, had_maksimum_sen = ?, syarat = ?, dokumen_diperlukan = ?, perlu_persetujuan_kesihatan = ?
      WHERE id = ?`).bind(...v, Number(id)).run();
    if (!r.meta.changes) throw notFound('Jenis tuntutan tidak dijumpai.');
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new HttpError(409, 'NAMA_WUJUD', 'Nama jenis tuntutan sudah wujud.');
    throw e;
  }
  await auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_JENIS_TUNTUTAN', entiti: 'claim_types', entiti_id: String(id), ringkasan: `${v[0]} aktif=${v[1]}`, ip: s.ip }).run();
  return json({ ok: true });
}
