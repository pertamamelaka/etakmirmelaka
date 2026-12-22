// Sesi (TRD s.5, checklist Teknik 3): token 32 bait rawak, hanya hash SHA-256 disimpan.
import { randomToken, sha256Hex } from './crypto.js';
import { nowIso, addMinutes, clientIp, maskIc } from './util.js';
import { unauthorized, forbidden } from './http.js';

export const COOKIE_NAME = '__Host-sesi';
const TTL_HOURS = { admin: 4, bendahari: 4 }; // lain-lain 12 jam

export function ttlHours(role) {
  return TTL_HOURS[role] ?? 12;
}

/** Pulangkan { token, cookie, stmts } supaya pemanggil boleh batch bersama audit. */
export async function newSession(env, user, request) {
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const hours = ttlHours(user.role);
  const now = nowIso();
  const stmts = [
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent, created_at) VALUES (?,?,?,?,?,?)')
      .bind(tokenHash, user.id, addMinutes(hours * 60), clientIp(request), (request.headers.get('User-Agent') || '').slice(0, 200), now),
    env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now, user.id),
  ];
  const cookie = `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${hours * 3600}`;
  return { token, tokenHash, cookie, stmts };
}

export const clearCookie = `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

function readToken(request) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE_NAME) return part.slice(i + 1).trim();
  }
  return null;
}

/** Baca sesi dari D1 (setiap permintaan). Pulangkan null jika tiada/tamat/akaun dinyahaktif. */
export async function getSession(request, env) {
  const token = readToken(request);
  if (!token || token.length > 100) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT s.expires_at, u.id, u.role, u.member_id, u.nama_paparan, u.ic_no, u.email, u.aktif,
            u.must_change_password, (u.password_hash IS NOT NULL) AS ada_kata_laluan,
            (SELECT nilai FROM settings WHERE kunci = 'versi_notis_privasi') AS versi_notis,
            EXISTS (SELECT 1 FROM consents c WHERE c.user_id = u.id AND c.jenis = 'umum'
                    AND c.versi_notis = (SELECT nilai FROM settings WHERE kunci = 'versi_notis_privasi')) AS ada_persetujuan
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`
  ).bind(tokenHash).first();
  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  if (!row.aktif) return null;
  return {
    user_id: row.id,
    role: row.role,
    member_id: row.member_id,
    nama: row.nama_paparan,
    ic_no: row.ic_no,
    email: row.email,
    must_change_password: !!row.must_change_password,
    ada_kata_laluan: !!row.ada_kata_laluan,
    versi_notis: row.versi_notis,
    perlu_persetujuan: !row.ada_persetujuan,
    token_hash: tokenHash,
    ip: clientIp(request),
  };
}

/**
 * requireAuth(roles): sahkan sesi dan role di server (BSD s.4 peraturan 1).
 * allowIncomplete: benarkan pengguna yang belum tukar kata laluan sementara / belum terima notis
 * (hanya untuk /api/me, /api/consent, tukar kata laluan, logout).
 */
export async function requireAuth(request, env, roles = null, { allowIncomplete = false } = {}) {
  const s = await getSession(request, env);
  if (!s) throw unauthorized();
  if (!allowIncomplete) {
    if (s.must_change_password) throw forbidden('Sila tukar kata laluan sementara dahulu.', 'TUKAR_KATA_LALUAN');
    if (s.perlu_persetujuan) throw forbidden('Sila terima notis privasi dahulu.', 'PERLU_PERSETUJUAN');
  }
  if (roles && !roles.includes(s.role)) throw forbidden();
  return s;
}

/** Paparan pengguna untuk pelayar (tiada IC penuh, tiada hash). */
export function meView(s) {
  return {
    id: s.user_id,
    nama: s.nama,
    role: s.role,
    member_id: s.member_id,
    email: s.email,
    ic_bertopeng: maskIc(s.ic_no),
    ada_kata_laluan: s.ada_kata_laluan,
    must_change_password: s.must_change_password,
    perlu_persetujuan: s.perlu_persetujuan,
    versi_notis: s.versi_notis,
  };
}
