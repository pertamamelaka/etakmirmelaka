// /setup sekali guna (BSD s.6 langkah 3): cipta admin pertama, kemudian terkunci kekal.
import { json, readJson, bad, forbidden, HttpError } from '../lib/http.js';
import { safeEqual, hashPassword, randomCode } from '../lib/crypto.js';
import { normalizeIc, isValidIc, str, clientIp, maskIc, nowIso } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { assertNotBlocked, recordFailure } from '../lib/ratelimit.js';

export async function usersExist(env) {
  const r = await env.DB.prepare('SELECT 1 AS x FROM users LIMIT 1').first();
  return !!r;
}

export async function setupAdmin(request, env) {
  const ip = clientIp(request);
  const key = `setup|ip:${ip}`;
  await assertNotBlocked(env, [key]);
  const body = await readJson(request);
  if (!env.SETUP_TOKEN || env.SETUP_TOKEN.length < 16) throw new HttpError(404, 'TIDAK_DIJUMPAI', 'Tidak dijumpai.');
  if (await usersExist(env)) throw new HttpError(409, 'SETUP_DIKUNCI', 'Setup telah dikunci.');
  if (!safeEqual(String(body.setup_token || ''), env.SETUP_TOKEN)) {
    await recordFailure(env, key, 5);
    throw forbidden('Token setup tidak sah.');
  }
  const nama = str(body.nama, { min: 3, max: 150, name: 'Nama' });
  if (nama.error) throw bad(nama.error);
  const ic = normalizeIc(body.ic);
  if (!isValidIc(ic)) throw bad('No. IC mesti 12 digit.');

  // Kata laluan sementara: dipaparkan sekali, wajib ditukar pada log masuk pertama.
  const temp = randomCode(12);
  const { hash, salt } = await hashPassword(temp);
  const id = crypto.randomUUID();
  const ins = await env.DB.prepare(
    `INSERT INTO users (id, member_id, role, nama_paparan, ic_no, password_hash, password_salt, aktif, must_change_password, created_at)
     SELECT ?, NULL, 'admin', ?, ?, ?, ?, 1, 1, ? WHERE NOT EXISTS (SELECT 1 FROM users)`
  ).bind(id, nama.value.toUpperCase(), ic, hash, salt, nowIso()).run();
  if (!ins.meta || ins.meta.changes !== 1) throw new HttpError(409, 'SETUP_DIKUNCI', 'Setup telah dikunci.');
  await auditStmt(env, { user_id: id, tindakan: 'SETUP_ADMIN', entiti: 'users', entiti_id: id, ringkasan: `Admin pertama dicipta (IC ${maskIc(ic)})`, ip }).run();
  return json({ ok: true, kata_laluan_sementara: temp, mesej: 'Admin pertama dicipta. Simpan kata laluan sementara ini; anda perlu menukarnya pada log masuk pertama. Kemudian padam secret SETUP_TOKEN.' }, 201);
}
