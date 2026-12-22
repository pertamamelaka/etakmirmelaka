// Log masuk (F-01), aktivasi (F-02), persetujuan (F-16), /api/me, /api/config.
import { json, readJson, bad, HttpError } from '../lib/http.js';
import { hashPassword, verifyPassword, dummyPasswordWork, sha256Hex, normalizeCode, safeEqual } from '../lib/crypto.js';
import { normalizeIc, isValidIc, clientIp, maskIc, nowIso } from '../lib/util.js';
import { newSession, clearCookie, getSession, requireAuth, meView } from '../lib/session.js';
import { assertNotBlocked, recordFailure, clearFailures, cleanupExpired } from '../lib/ratelimit.js';
import { verifyGoogleIdToken } from '../lib/google.js';
import { auditStmt, audit } from '../lib/audit.js';
import { emailReady } from '../lib/email.js';

const GENERIC_LOGIN = 'No. IC atau kata laluan tidak sah.';
const GENERIC_ACT = 'Maklumat tidak sah atau kod telah tamat.';

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Kata laluan mesti sekurang-kurangnya 8 aksara.';
  if (pw.length > 128) return 'Kata laluan terlalu panjang (maks 128).';
  return null;
}

export async function loginResponse(env, request, user, auditEntry) {
  const sess = await newSession(env, user, request);
  await env.DB.batch([...sess.stmts, auditStmt(env, auditEntry)]);
  await cleanupExpired(env);
  // Baca semula sebagai sesi supaya status persetujuan/kata laluan tepat.
  const fake = new Request(request.url, { headers: { Cookie: sess.cookie.split(';')[0] } });
  const s = await getSession(fake, env);
  return json({ ok: true, user: meView(s) }, 200, { 'Set-Cookie': sess.cookie });
}

export async function config(request, env) {
  const r = await env.DB.prepare("SELECT kunci, nilai FROM settings WHERE kunci IN ('nama_persatuan','addon_semak_resit','addon_whatsapp')").all();
  const st = Object.fromEntries(r.results.map((x) => [x.kunci, x.nilai]));
  return json({ ok: true, google_client_id: env.GOOGLE_CLIENT_ID || null, emel: await emailReady(env), nama_persatuan: st.nama_persatuan ?? null,
    semak_resit: st.addon_semak_resit !== '0', whatsapp: st.addon_whatsapp !== '0' });
}

export async function login(request, env) {
  const ip = clientIp(request);
  const body = await readJson(request);
  const ic = normalizeIc(body.ic);
  const pw = typeof body.kata_laluan === 'string' ? body.kata_laluan : '';
  const key = `ic:${ic.slice(0, 20)}|ip:${ip}`;
  const ipKey = `ip:${ip}`;
  try {
    await assertNotBlocked(env, [key, ipKey]);
  } catch (e) {
    await audit(env, { tindakan: 'LOGIN_DISEKAT', entiti: 'users', ringkasan: `IC ${maskIc(ic)}`, ip });
    throw e;
  }

  let user = null;
  if (isValidIc(ic) && pw && pw.length <= 128) {
    user = await env.DB.prepare('SELECT * FROM users WHERE ic_no = ?').bind(ic).first();
  }
  let ok = false;
  if (user && user.password_hash) ok = await verifyPassword(pw, user.password_hash, user.password_salt);
  else await dummyPasswordWork(); // masa respons sama walaupun IC tiada

  if (!ok || !user.aktif) {
    await recordFailure(env, key, 8);
    await recordFailure(env, ipKey, 30);
    await audit(env, { user_id: user ? user.id : null, tindakan: 'LOGIN_GAGAL', entiti: 'users', entiti_id: user ? user.id : null, ringkasan: `IC ${maskIc(ic)}${user && !user.aktif ? ' (akaun nyahaktif)' : ''}`, ip });
    throw new HttpError(401, 'LOGIN_GAGAL', GENERIC_LOGIN);
  }
  await clearFailures(env, key);
  return loginResponse(env, request, user, { user_id: user.id, tindakan: 'LOGIN_BERJAYA', entiti: 'users', entiti_id: user.id, ringkasan: 'IC + kata laluan', ip });
}

export async function loginGoogle(request, env) {
  const ip = clientIp(request);
  const ipKey = `g|ip:${ip}`;
  await assertNotBlocked(env, [ipKey]);
  if (!env.GOOGLE_CLIENT_ID) throw new HttpError(503, 'GOOGLE_TIADA', 'Log masuk Google belum dikonfigurasi.');
  const body = await readJson(request, 16 * 1024);
  let g;
  try {
    g = await verifyGoogleIdToken(body.credential, env.GOOGLE_CLIENT_ID);
  } catch (e) {
    await recordFailure(env, ipKey, 30);
    await audit(env, { tindakan: 'LOGIN_GOOGLE_GAGAL', ringkasan: `token tidak sah (${e.message})`, ip });
    throw new HttpError(401, 'LOGIN_GAGAL', 'Log masuk Google gagal. Sila cuba lagi.');
  }
  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ? AND aktif = 1').bind(g.email).first();
  if (!user) {
    await recordFailure(env, ipKey, 30);
    await audit(env, { tindakan: 'LOGIN_GOOGLE_GAGAL', ringkasan: 'email tidak didaftar', ip });
    throw new HttpError(401, 'GOOGLE_TIDAK_DIDAFTAR', 'Akaun Google ini belum dipautkan. Aktifkan akaun dengan kod aktivasi dahulu, kemudian pautkan Gmail.');
  }
  return loginResponse(env, request, user, { user_id: user.id, tindakan: 'LOGIN_BERJAYA', entiti: 'users', entiti_id: user.id, ringkasan: 'Google', ip });
}

export async function activate(request, env) {
  const ip = clientIp(request);
  const body = await readJson(request, 16 * 1024);
  const ic = normalizeIc(body.ic);
  const kod = normalizeCode(body.kod);
  const key = `act:${ic.slice(0, 20)}|ip:${ip}`;
  const ipKey = `act|ip:${ip}`;
  await assertNotBlocked(env, [key, ipKey]);

  const pw = body.kata_laluan;
  const hasPw = typeof pw === 'string' && pw.length > 0;
  if (!hasPw && !body.google_credential) throw bad('Tetapkan kata laluan atau pautkan Gmail.');
  if (hasPw) {
    const err = validatePassword(pw);
    if (err) throw bad(err, 'KATA_LALUAN_LEMAH');
  }

  const fail = async (sebab) => {
    await recordFailure(env, key, 8);
    await recordFailure(env, ipKey, 30);
    await audit(env, { tindakan: 'AKTIVASI_GAGAL', entiti: 'members', ringkasan: `IC ${maskIc(ic)}: ${sebab}`, ip });
    return new HttpError(400, 'AKTIVASI_GAGAL', GENERIC_ACT);
  };

  let email = null;
  if (body.google_credential) {
    if (!env.GOOGLE_CLIENT_ID) throw new HttpError(503, 'GOOGLE_TIADA', 'Log masuk Google belum dikonfigurasi.');
    try {
      email = (await verifyGoogleIdToken(body.google_credential, env.GOOGLE_CLIENT_ID)).email;
    } catch {
      throw new HttpError(400, 'GOOGLE_GAGAL', 'Pengesahan Google gagal. Sila cuba lagi.');
    }
  }

  if (!isValidIc(ic) || kod.length !== 8) throw await fail('format');
  const member = await env.DB.prepare('SELECT id, nama, ic_no FROM members WHERE ic_no = ?').bind(ic).first();
  if (!member) throw await fail('IC tiada');
  const now = nowIso();
  const codes = await env.DB.prepare('SELECT id, code_hash FROM activation_codes WHERE member_id = ? AND used_at IS NULL AND expires_at > ?').bind(member.id, now).all();
  const kodHash = await sha256Hex(kod);
  const match = (codes.results || []).find((c) => safeEqual(c.code_hash, kodHash));
  if (!match) throw await fail('kod salah/tamat/digunakan');

  // Akaun sedia ada: dipautkan kepada guru ini, atau admin pertama dengan IC sama (belum dipautkan).
  const existing = await env.DB.prepare('SELECT * FROM users WHERE member_id = ? OR (ic_no = ? AND member_id IS NULL) LIMIT 1').bind(member.id, ic).first();
  if (existing && !existing.aktif) throw await fail('akaun nyahaktif');
  if (email) {
    const other = await env.DB.prepare('SELECT id FROM users WHERE email = ? AND id != ?').bind(email, existing ? existing.id : '').first();
    if (other) throw new HttpError(409, 'EMAIL_DIGUNAKAN', 'Akaun Google ini telah dipautkan kepada akaun lain.');
  }

  // Guna kod secara atomik: hanya satu permintaan boleh berjaya.
  const used = await env.DB.prepare('UPDATE activation_codes SET used_at = ? WHERE id = ? AND used_at IS NULL').bind(now, match.id).run();
  if (used.meta.changes !== 1) throw await fail('kod digunakan serentak');

  const pwData = hasPw ? await hashPassword(pw) : null;
  let user;
  const stmts = [];
  if (existing) {
    user = existing;
    stmts.push(env.DB.prepare(
      `UPDATE users SET member_id = ?, password_hash = COALESCE(?, password_hash), password_salt = COALESCE(?, password_salt),
              must_change_password = CASE WHEN ? IS NULL THEN must_change_password ELSE 0 END, email = COALESCE(?, email)
        WHERE id = ?`
    ).bind(member.id, pwData && pwData.hash, pwData && pwData.salt, pwData && pwData.hash, email, existing.id));
    stmts.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(existing.id)); // reset: tamatkan sesi lama
  } else {
    user = { id: crypto.randomUUID(), role: 'guru' };
    stmts.push(env.DB.prepare(
      `INSERT INTO users (id, member_id, role, nama_paparan, ic_no, email, password_hash, password_salt, aktif, must_change_password, created_at)
       VALUES (?, ?, 'guru', ?, ?, ?, ?, ?, 1, 0, ?)`
    ).bind(user.id, member.id, member.nama, ic, email, pwData && pwData.hash, pwData && pwData.salt, now));
  }
  stmts.push(auditStmt(env, { user_id: user.id, tindakan: existing ? 'AKTIVASI_RESET' : 'AKTIVASI', entiti: 'users', entiti_id: user.id, ringkasan: `${existing ? 'Reset akaun' : 'Akaun diaktifkan'}${hasPw ? ', kata laluan ditetapkan' : ''}${email ? ', Gmail dipautkan' : ''}`, ip }));
  await env.DB.batch(stmts);
  await clearFailures(env, key);
  return loginResponse(env, request, user, { user_id: user.id, tindakan: 'LOGIN_BERJAYA', entiti: 'users', entiti_id: user.id, ringkasan: 'selepas aktivasi', ip });
}

export async function logout(request, env) {
  const s = await getSession(request, env);
  if (s) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(s.token_hash),
      auditStmt(env, { user_id: s.user_id, tindakan: 'LOGOUT', entiti: 'users', entiti_id: s.user_id, ip: s.ip }),
    ]);
  }
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
}

export async function me(request, env) {
  const s = await requireAuth(request, env, null, { allowIncomplete: true });
  return json({ ok: true, user: meView(s) });
}

export async function consent(request, env) {
  const s = await requireAuth(request, env, null, { allowIncomplete: true });
  if (s.must_change_password) throw new HttpError(403, 'TUKAR_KATA_LALUAN', 'Sila tukar kata laluan sementara dahulu.');
  const body = await readJson(request);
  if (body.setuju !== true) throw bad('Anda perlu bersetuju untuk menggunakan sistem.');
  if (String(body.versi || '') !== String(s.versi_notis)) throw new HttpError(409, 'VERSI_BERUBAH', 'Notis privasi telah dikemas kini. Sila muat semula.');
  if (s.perlu_persetujuan) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO consents (user_id, versi_notis, jenis, masa) VALUES (?, ?, 'umum', ?)").bind(s.user_id, s.versi_notis, nowIso()),
      auditStmt(env, { user_id: s.user_id, tindakan: 'PERSETUJUAN_PRIVASI', entiti: 'consents', ringkasan: `versi ${s.versi_notis}`, ip: s.ip }),
    ]);
  }
  return json({ ok: true, user: { ...meView(s), perlu_persetujuan: false } });
}
