// S-29 Akaun Saya: tukar kata laluan, paut/nyahpaut Gmail, log keluar semua peranti.
import { json, readJson, bad, HttpError } from '../lib/http.js';
import { hashPassword, verifyPassword } from '../lib/crypto.js';
import { requireAuth, meView, clearCookie } from '../lib/session.js';
import { assertNotBlocked, recordFailure, clearFailures } from '../lib/ratelimit.js';
import { verifyGoogleIdToken } from '../lib/google.js';
import { auditStmt } from '../lib/audit.js';
import { validatePassword } from './auth.js';

export async function changePassword(request, env) {
  const s = await requireAuth(request, env, null, { allowIncomplete: true });
  const key = `pw:${s.user_id}`;
  await assertNotBlocked(env, [key]);
  const body = await readJson(request);
  const err = validatePassword(body.baharu);
  if (err) throw bad(err, 'KATA_LALUAN_LEMAH');
  const user = await env.DB.prepare('SELECT password_hash, password_salt FROM users WHERE id = ?').bind(s.user_id).first();
  if (user.password_hash) {
    const ok = typeof body.semasa === 'string' && body.semasa.length <= 128 && await verifyPassword(body.semasa, user.password_hash, user.password_salt);
    if (!ok) {
      await recordFailure(env, key, 8);
      throw new HttpError(400, 'KATA_LALUAN_SALAH', 'Kata laluan semasa tidak betul.');
    }
    if (body.semasa === body.baharu) throw bad('Kata laluan baharu mesti berbeza daripada kata laluan semasa.');
  }
  await clearFailures(env, key);
  const { hash, salt } = await hashPassword(body.baharu);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 0 WHERE id = ?').bind(hash, salt, s.user_id),
    // Tukar kata laluan memadam semua sesi lain pengguna ini (TRD s.5).
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(s.user_id, s.token_hash),
    auditStmt(env, { user_id: s.user_id, tindakan: 'TUKAR_KATA_LALUAN', entiti: 'users', entiti_id: s.user_id, ringkasan: 'sesi lain dipadam', ip: s.ip }),
  ]);
  return json({ ok: true, user: { ...meView(s), must_change_password: false, ada_kata_laluan: true } });
}

export async function linkGoogle(request, env) {
  const s = await requireAuth(request, env);
  if (!env.GOOGLE_CLIENT_ID) throw new HttpError(503, 'GOOGLE_TIADA', 'Log masuk Google belum dikonfigurasi.');
  const body = await readJson(request, 16 * 1024);
  let g;
  try {
    g = await verifyGoogleIdToken(body.credential, env.GOOGLE_CLIENT_ID);
  } catch {
    throw new HttpError(400, 'GOOGLE_GAGAL', 'Pengesahan Google gagal. Sila cuba lagi.');
  }
  const other = await env.DB.prepare('SELECT id FROM users WHERE email = ? AND id != ?').bind(g.email, s.user_id).first();
  if (other) throw new HttpError(409, 'EMAIL_DIGUNAKAN', 'Akaun Google ini telah dipautkan kepada akaun lain.');
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET email = ? WHERE id = ?').bind(g.email, s.user_id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'PAUT_GMAIL', entiti: 'users', entiti_id: s.user_id, ip: s.ip }),
  ]);
  return json({ ok: true, user: { ...meView(s), email: g.email } });
}

export async function unlinkGoogle(request, env) {
  const s = await requireAuth(request, env);
  if (!s.ada_kata_laluan) throw bad('Tetapkan kata laluan dahulu sebelum nyahpaut Gmail, supaya anda masih boleh log masuk.');
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET email = NULL WHERE id = ?').bind(s.user_id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'NYAHPAUT_GMAIL', entiti: 'users', entiti_id: s.user_id, ip: s.ip }),
  ]);
  return json({ ok: true, user: { ...meView(s), email: null } });
}

export async function logoutAll(request, env) {
  const s = await requireAuth(request, env, null, { allowIncomplete: true });
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(s.user_id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'LOGOUT_SEMUA', entiti: 'users', entiti_id: s.user_id, ip: s.ip }),
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
}
