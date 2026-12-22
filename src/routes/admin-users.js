// S-26 Urus Pengguna & Kod Aktivasi (F-02). Admin sahaja.
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { randomCode, sha256Hex } from '../lib/crypto.js';
import { requireAuth } from '../lib/session.js';
import { nowIso, addMinutes, maskIc, ROLES, pageNum } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { emailReady } from '../lib/email.js';

const ADMIN = ['admin'];
const PAGE = 25;
const CODE_DAYS = 7;

function likeEscape(s) {
  return s.replace(/[\\%_]/g, (c) => '\\' + c);
}

export async function listUsers(request, env) {
  await requireAuth(request, env, ADMIN);
  const p = new URL(request.url).searchParams;
  const q = (p.get('q') || '').trim().slice(0, 100);
  const daerah = Number(p.get('daerah_id') || 0);
  const akaun = p.get('akaun') || '';
  const page = pageNum(p.get('page'), 1000);
  const now = nowIso();

  const where = [];
  const binds = [];
  if (q) {
    const digits = q.replace(/[\s-]/g, '');
    if (/^\d{3,12}$/.test(digits)) { where.push("m.ic_no LIKE ? ESCAPE '\\'"); binds.push(likeEscape(digits) + '%'); }
    else { where.push("m.nama LIKE ? ESCAPE '\\'"); binds.push('%' + likeEscape(q.toUpperCase()) + '%'); }
  }
  if (daerah) { where.push('m.daerah_id = ?'); binds.push(daerah); }
  if (akaun === 'tiada') where.push('u.id IS NULL');
  else if (akaun === 'aktif') where.push('u.aktif = 1');
  else if (akaun === 'nyahaktif') where.push('u.aktif = 0');
  else if (akaun === 'tiada-emel') where.push("u.id IS NULL AND (m.email IS NULL OR m.email = '')");
  else if (akaun === 'kod') { where.push('u.id IS NULL AND EXISTS (SELECT 1 FROM activation_codes a WHERE a.member_id = m.id AND a.used_at IS NULL AND a.expires_at > ?)'); binds.push(now); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM members m LEFT JOIN users u ON u.member_id = m.id ${w}`).bind(...binds).first();
  const rows = await env.DB.prepare(
    `SELECT m.id AS member_id, m.nama, m.ic_no, m.status AS status_ahli, d.nama AS daerah,
            m.email AS emel_ahli, u.id AS user_id, u.role, u.aktif, u.email, u.last_login_at, (u.password_hash IS NOT NULL) AS ada_kata_laluan,
            (SELECT MAX(a.expires_at) FROM activation_codes a WHERE a.member_id = m.id AND a.used_at IS NULL AND a.expires_at > ?) AS kod_sah_hingga,
            (SELECT MAX(a.created_at) FROM activation_codes a WHERE a.member_id = m.id AND a.created_by = 'emel:jemputan') AS dijemput_pada
       FROM members m
       JOIN daerah d ON d.id = m.daerah_id
       LEFT JOIN users u ON u.member_id = m.id
       ${w}
      ORDER BY d.id, m.nama
      LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`
  ).bind(now, ...binds).all();
  return json({ ok: true, emel_sedia: await emailReady(env), page, per_page: PAGE, total: total.n, items: rows.results.map((r) => ({ ...r, aktif: r.aktif === null ? null : !!r.aktif, ada_kata_laluan: !!r.ada_kata_laluan, ada_gmail: !!r.email })) });
}

/** Akaun yang tidak dipautkan kepada rekod guru (cth admin pertama). */
export async function listOtherUsers(request, env) {
  await requireAuth(request, env, ADMIN);
  const rows = await env.DB.prepare(
    'SELECT id AS user_id, nama_paparan AS nama, ic_no, role, aktif, email, last_login_at FROM users WHERE member_id IS NULL ORDER BY created_at'
  ).all();
  return json({ ok: true, items: rows.results.map((r) => ({ ...r, aktif: !!r.aktif, ada_gmail: !!r.email })) });
}

export async function generateCodes(request, env) {
  const s = await requireAuth(request, env, ADMIN);
  const body = await readJson(request, 64 * 1024);
  const ids = Array.isArray(body.member_ids) ? [...new Set(body.member_ids.map(String))] : [];
  if (!ids.length) throw bad('Pilih sekurang-kurangnya seorang guru.');
  if (ids.length > 400) throw bad('Maksimum 400 guru sekali jana.');

  const members = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const r = await env.DB.prepare(
      `SELECT m.id, m.nama, m.ic_no, d.nama AS daerah, u.aktif AS akaun_aktif
         FROM members m JOIN daerah d ON d.id = m.daerah_id LEFT JOIN users u ON u.member_id = m.id
        WHERE m.id IN (${chunk.map(() => '?').join(',')})`
    ).bind(...chunk).all();
    members.push(...r.results);
  }
  const now = nowIso();
  const expires = addMinutes(CODE_DAYS * 24 * 60);
  const out = [];
  const dilangkau = [];
  let stmts = [];
  for (const m of members) {
    if (m.akaun_aktif === 0) { dilangkau.push({ member_id: m.id, nama: m.nama, sebab: 'Akaun dinyahaktifkan. Aktifkan akaun dahulu.' }); continue; }
    const kod = randomCode(8);
    stmts.push(
      // Kod lama yang belum digunakan ditamatkan supaya hanya satu kod sah pada satu masa.
      env.DB.prepare('UPDATE activation_codes SET expires_at = ? WHERE member_id = ? AND used_at IS NULL AND expires_at > ?').bind(now, m.id, now),
      env.DB.prepare('INSERT INTO activation_codes (id, member_id, code_hash, expires_at, created_by, created_at) VALUES (?,?,?,?,?,?)')
        .bind(crypto.randomUUID(), m.id, await sha256Hex(kod), expires, s.user_id, now),
      auditStmt(env, { user_id: s.user_id, tindakan: 'JANA_KOD_AKTIVASI', entiti: 'members', entiti_id: m.id, ringkasan: `IC ${maskIc(m.ic_no)}, sah hingga ${expires}`, ip: s.ip }),
    );
    // Kod asal hanya dipulangkan sekali; hanya hash disimpan.
    out.push({ member_id: m.id, nama: m.nama, ic_no: m.ic_no, daerah: m.daerah, kod, sah_hingga: expires });
    if (stmts.length >= 90) { await env.DB.batch(stmts); stmts = []; }
  }
  if (stmts.length) await env.DB.batch(stmts);
  const tidakWujud = ids.length - members.length;
  return json({ ok: true, kod: out, dilangkau, tidak_wujud: tidakWujud });
}

async function activeAdminCount(env) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND aktif = 1").first();
  return r.n;
}

export async function setRole(request, env, userId) {
  const s = await requireAuth(request, env, ADMIN);
  const body = await readJson(request);
  const role = String(body.role || '');
  if (!ROLES.includes(role)) throw bad('Role tidak sah.');
  const u = await env.DB.prepare('SELECT id, role, aktif, nama_paparan FROM users WHERE id = ?').bind(userId).first();
  if (!u) throw notFound('Pengguna tidak dijumpai.');
  if (u.role === role) return json({ ok: true, role });
  if (u.role === 'admin' && u.aktif && (await activeAdminCount(env)) <= 1) {
    throw new HttpError(409, 'ADMIN_TERAKHIR', 'Tidak boleh tukar role admin terakhir. Lantik admin lain dahulu.');
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(role, userId),
    // Tamatkan sesi supaya TTL dan menu ikut role baharu.
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_ROLE', entiti: 'users', entiti_id: userId, ringkasan: `${u.nama_paparan}: ${u.role} -> ${role}`, ip: s.ip }),
  ]);
  return json({ ok: true, role });
}

export async function setActive(request, env, userId) {
  const s = await requireAuth(request, env, ADMIN);
  const body = await readJson(request);
  if (typeof body.aktif !== 'boolean') throw bad('Nilai aktif tidak sah.');
  if (userId === s.user_id && !body.aktif) throw bad('Anda tidak boleh menyahaktifkan akaun sendiri.');
  const u = await env.DB.prepare('SELECT id, role, aktif, nama_paparan FROM users WHERE id = ?').bind(userId).first();
  if (!u) throw notFound('Pengguna tidak dijumpai.');
  if (!body.aktif && u.role === 'admin' && u.aktif && (await activeAdminCount(env)) <= 1) {
    throw new HttpError(409, 'ADMIN_TERAKHIR', 'Tidak boleh nyahaktif admin terakhir.');
  }
  const stmts = [
    env.DB.prepare('UPDATE users SET aktif = ? WHERE id = ?').bind(body.aktif ? 1 : 0, userId),
    auditStmt(env, { user_id: s.user_id, tindakan: body.aktif ? 'AKTIFKAN_AKAUN' : 'NYAHAKTIF_AKAUN', entiti: 'users', entiti_id: userId, ringkasan: u.nama_paparan, ip: s.ip }),
  ];
  if (!body.aktif) stmts.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId));
  await env.DB.batch(stmts);
  return json({ ok: true, aktif: body.aktif });
}
