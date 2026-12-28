// Aktivasi dan lupa kata laluan melalui pautan emel (menggantikan kod WhatsApp untuk guru yang ada emel dalam rekod).
// Token: rawak 256-bit, hanya hash SHA-256 disimpan dalam activation_codes (created_by 'emel:jemputan' | 'emel:reset').
// Pautan guna fragmen (#) supaya token tidak sampai ke log pelayan atau header Referer.
import { json, readJson, bad, HttpError } from '../lib/http.js';
import { randomToken, sha256Hex, hashPassword } from '../lib/crypto.js';
import { requireAuth, newSession, getSession, meView } from '../lib/session.js';
import { normalizeIc, isValidIc, clientIp, maskIc, nowIso, addMinutes, normEmail } from '../lib/util.js';
import { auditStmt, audit } from '../lib/audit.js';
import { assertNotBlocked, recordFailure, cleanupExpired } from '../lib/ratelimit.js';
import { emailReady, emailActive, sendEmail, linkEmail } from '../lib/email.js';
import { gmailStatus } from '../lib/gmail.js';
import { validatePassword } from './auth.js';

const TEMPOH = { jemputan: { min: 7 * 24 * 60, teks: '7 hari' }, reset: { min: 30, teks: '30 minit' } };
const MAX_RESET_SEJAM = 3;
const MAX_JEMPUT_SEKALI = 5; // had 50 query D1 setiap panggilan (pelan percuma); 7 query seorang
const LUPA_MESEJ = 'Jika No. IC itu berdaftar dan ada emel dalam rekod, pautan tetapan kata laluan telah dihantar. Semak peti masuk dan folder spam. Pautan sah 30 minit.';

async function namaPersatuan(env) {
  return (await env.DB.prepare("SELECT nilai FROM settings WHERE kunci = 'nama_persatuan'").first())?.nilai || 'Persatuan Guru';
}

/** Cipta token baharu (membatalkan token emel lama yang belum digunakan) dan hantar emel. Pulangkan 'dihantar' | 'gagal'. */
export async function issueAndSend(env, origin, member, jenis, by, ip) {
  const now = nowIso();
  const token = randomToken();
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("UPDATE activation_codes SET used_at = ? WHERE member_id = ? AND used_at IS NULL AND created_by LIKE 'emel:%'").bind(now, member.id),
    env.DB.prepare('INSERT INTO activation_codes (id, member_id, code_hash, expires_at, created_by, created_at) VALUES (?,?,?,?,?,?)')
      .bind(id, member.id, await sha256Hex(token), addMinutes(TEMPOH[jenis].min), `emel:${jenis}`, now),
  ]);
  const msg = linkEmail({ jenis, nama: member.nama, persatuan: await namaPersatuan(env), url: `${origin}/#/tetap-semula?t=${token}`, tempoh: TEMPOH[jenis].teks });
  const ok = await sendEmail(env, { to: member.email, ...msg });
  if (!ok) {
    // Token tidak sampai kepada sesiapa: batalkan dan tandakan gagal supaya tidak dikira "dijemput".
    await env.DB.prepare("UPDATE activation_codes SET used_at = ?, created_by = ? WHERE id = ?").bind(now, `emel:${jenis}-gagal`, id).run();
  }
  await audit(env, { user_id: by, tindakan: ok ? (jenis === 'jemputan' ? 'JEMPUTAN_EMEL' : 'LUPA_KATA_LALUAN_EMEL') : 'EMEL_GAGAL', entiti: 'members', entiti_id: member.id,
    ringkasan: `IC ${maskIc(member.ic_no)} (${jenis})`, ip });
  return ok ? 'dihantar' : 'gagal';
}

// ---------- Lupa kata laluan (awam) ----------
export async function lupaKataLaluan(request, env, _m, ctx) {
  const ip = clientIp(request);
  const body = await readJson(request, 4 * 1024);
  const ic = normalizeIc(body.ic);
  if (!isValidIc(ic)) throw bad('No. IC mesti 12 digit tanpa sengkang.');
  if (!(await emailReady(env))) throw new HttpError(503, 'EMEL_TIADA', 'Penghantaran emel belum diaktifkan. Sila minta kod aktivasi daripada admin.');
  const icKey = `lupa:${ic}`; const ipKey = `lupa|ip:${ip}`;
  await assertNotBlocked(env, [icKey, ipKey]);
  // Setiap permintaan dikira (bukan hanya kegagalan) untuk menghalang bom emel.
  await recordFailure(env, icKey, 5);
  await recordFailure(env, ipKey, 15);
  const origin = new URL(request.url).origin;
  const kerja = (async () => {
    try {
      const m = await env.DB.prepare('SELECT id, nama, ic_no, email FROM members WHERE ic_no = ?').bind(ic).first();
      if (!m || !m.email) { await audit(env, { tindakan: 'LUPA_KATA_LALUAN_TIADA', ringkasan: `IC ${maskIc(ic)}: tiada rekod/emel`, ip }); return; }
      const u = await env.DB.prepare('SELECT aktif FROM users WHERE member_id = ?').bind(m.id).first();
      if (u && !u.aktif) { await audit(env, { tindakan: 'LUPA_KATA_LALUAN_TIADA', ringkasan: `IC ${maskIc(ic)}: akaun nyahaktif`, ip }); return; }
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM activation_codes WHERE member_id = ? AND created_by LIKE 'emel:reset%' AND created_at > ?").bind(m.id, addMinutes(-60)).first();
      if (n.n >= MAX_RESET_SEJAM) { await audit(env, { tindakan: 'LUPA_KATA_LALUAN_TIADA', ringkasan: `IC ${maskIc(ic)}: had sejam`, ip }); return; }
      await issueAndSend(env, origin, m, 'reset', null, ip);
    } catch (e) { console.error('Lupa kata laluan gagal', e && e.message); }
  })();
  if (ctx && ctx.waitUntil) ctx.waitUntil(kerja); else await kerja; // respons tidak menunggu emel: masa sama sama ada IC wujud atau tidak
  return json({ ok: true, mesej: LUPA_MESEJ });
}

// ---------- Guna pautan (awam) ----------
async function findToken(env, token) {
  if (typeof token !== 'string' || token.length < 30 || token.length > 80 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  return env.DB.prepare(
    `SELECT a.id, a.member_id, a.created_by, m.nama, m.ic_no, m.email
       FROM activation_codes a JOIN members m ON m.id = a.member_id
      WHERE a.code_hash = ? AND a.used_at IS NULL AND a.expires_at > ? AND a.created_by IN ('emel:jemputan','emel:reset')`
  ).bind(await sha256Hex(token), nowIso()).first();
}

export async function semakPautan(request, env) {
  const ip = clientIp(request);
  const ipKey = `pautan|ip:${ip}`;
  await assertNotBlocked(env, [ipKey]);
  const body = await readJson(request, 4 * 1024);
  const t = await findToken(env, body.token);
  if (!t) { await recordFailure(env, ipKey, 30); return json({ ok: true, sah: false }); }
  return json({ ok: true, sah: true, jenis: t.created_by === 'emel:jemputan' ? 'jemputan' : 'reset', nama: t.nama });
}

export async function tetapSemula(request, env) {
  const ip = clientIp(request);
  const ipKey = `pautan|ip:${ip}`;
  await assertNotBlocked(env, [ipKey]);
  const body = await readJson(request, 8 * 1024);
  const err = validatePassword(body.kata_laluan);
  if (err) throw bad(err, 'KATA_LALUAN_LEMAH');
  const t = await findToken(env, body.token);
  if (!t) {
    await recordFailure(env, ipKey, 30);
    await audit(env, { tindakan: 'PAUTAN_EMEL_GAGAL', ringkasan: 'token tidak sah/tamat', ip });
    throw new HttpError(400, 'PAUTAN_TAMAT', 'Pautan tidak sah atau telah tamat. Minta pautan baharu melalui "Lupa kata laluan".');
  }
  const existing = await env.DB.prepare('SELECT * FROM users WHERE member_id = ? OR (ic_no = ? AND member_id IS NULL) LIMIT 1').bind(t.member_id, t.ic_no).first();
  if (existing && !existing.aktif) throw new HttpError(400, 'PAUTAN_TAMAT', 'Akaun dinyahaktifkan. Hubungi admin.');
  const now = nowIso();
  // Guna token secara atomik: hanya satu permintaan boleh berjaya.
  const used = await env.DB.prepare('UPDATE activation_codes SET used_at = ? WHERE id = ? AND used_at IS NULL').bind(now, t.id).run();
  if (used.meta.changes !== 1) throw new HttpError(400, 'PAUTAN_TAMAT', 'Pautan telah digunakan. Minta pautan baharu melalui "Lupa kata laluan".');
  const { hash, salt } = await hashPassword(body.kata_laluan);
  let user; const stmts = [];
  if (existing) {
    user = existing;
    stmts.push(
      env.DB.prepare('UPDATE users SET member_id = ?, password_hash = ?, password_salt = ?, must_change_password = 0 WHERE id = ?').bind(t.member_id, hash, salt, existing.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(existing.id), // tamatkan semua sesi lama
    );
  } else {
    user = { id: crypto.randomUUID(), role: 'guru' };
    stmts.push(env.DB.prepare(
      `INSERT INTO users (id, member_id, role, nama_paparan, ic_no, email, password_hash, password_salt, aktif, must_change_password, created_at)
       VALUES (?, ?, 'guru', ?, ?, NULL, ?, ?, 1, 0, ?)`).bind(user.id, t.member_id, t.nama, t.ic_no, hash, salt, now));
  }
  // Sebarang token emel lain yang masih terbuka untuk ahli ini dibatalkan.
  stmts.push(env.DB.prepare("UPDATE activation_codes SET used_at = ? WHERE member_id = ? AND used_at IS NULL AND created_by LIKE 'emel:%'").bind(now, t.member_id));
  stmts.push(auditStmt(env, { user_id: user.id, tindakan: existing ? 'TETAP_SEMULA_EMEL' : 'AKTIVASI_EMEL', entiti: 'users', entiti_id: user.id, ringkasan: existing ? 'kata laluan ditetapkan semula melalui emel' : 'akaun diaktifkan melalui emel', ip }));
  const sess = await newSession(env, user, request);
  await env.DB.batch([...stmts, ...sess.stmts, auditStmt(env, { user_id: user.id, tindakan: 'LOGIN_BERJAYA', entiti: 'users', entiti_id: user.id, ringkasan: 'selepas pautan emel', ip })]);
  await cleanupExpired(env);
  const fake = new Request(request.url, { headers: { Cookie: sess.cookie.split(';')[0] } });
  const s = await getSession(fake, env);
  return json({ ok: true, user: meView(s) }, 200, { 'Set-Cookie': sess.cookie });
}

// ---------- Jemputan oleh admin ----------
/** Body: { member_ids: [...] } atau { belum_dijemput: true, kursor?: id }. Maks 5 setiap panggilan. */
export async function hantarJemputan(request, env) {
  const s = await requireAuth(request, env, ['admin']);
  if (!(await emailReady(env))) throw new HttpError(503, 'EMEL_TIADA', 'Penghantaran emel belum dikonfigurasi (lihat Tetapan > Emel).');
  const b = await readJson(request, 16 * 1024);
  const origin = new URL(request.url).origin;
  let members; let kursor = null;
  if (b.belum_dijemput === true) {
    const after = String(b.kursor || '');
    const r = await env.DB.prepare(
      `SELECT m.id, m.nama, m.ic_no, m.email FROM members m LEFT JOIN users u ON u.member_id = m.id
        WHERE m.id > ? AND m.email IS NOT NULL AND m.email != '' AND (u.id IS NULL OR u.password_hash IS NULL)
          AND NOT EXISTS (SELECT 1 FROM activation_codes a WHERE a.member_id = m.id AND a.created_by = 'emel:jemputan')
        ORDER BY m.id LIMIT ${MAX_JEMPUT_SEKALI + 1}`).bind(after).all();
    members = r.results.slice(0, MAX_JEMPUT_SEKALI);
    kursor = r.results.length > MAX_JEMPUT_SEKALI ? members[members.length - 1].id : null;
  } else {
    const ids = Array.isArray(b.member_ids) ? [...new Set(b.member_ids.map(String))] : [];
    if (!ids.length) throw bad('Pilih sekurang-kurangnya seorang guru.');
    if (ids.length > MAX_JEMPUT_SEKALI) throw bad(`Maksimum ${MAX_JEMPUT_SEKALI} guru setiap panggilan.`);
    const r = await env.DB.prepare(`SELECT id, nama, ic_no, email FROM members WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
    members = r.results;
  }
  const hasil = { dihantar: 0, gagal: 0, tiada_emel: 0, sudah_aktif: 0, nyahaktif: 0 };
  const gagal = [];
  for (const m of members) {
    if (!m.email) { hasil.tiada_emel++; continue; }
    const u = await env.DB.prepare('SELECT aktif, password_hash FROM users WHERE member_id = ?').bind(m.id).first();
    if (u && u.password_hash && u.aktif) { hasil.sudah_aktif++; continue; }
    if (u && !u.aktif) { hasil.nyahaktif++; continue; }
    const r = await issueAndSend(env, origin, m, 'jemputan', s.user_id, s.ip);
    if (r === 'dihantar') hasil.dihantar++; else { hasil.gagal++; gagal.push(m.nama); }
  }
  return json({ ok: true, ...hasil, nama_gagal: gagal, kursor });
}

// ---------- Status emel (admin) ----------
export async function statusEmel(request, env) {
  await requireAuth(request, env, ['admin']);
  const c = await emailActive(env);
  const stat = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM members WHERE status = 'Aktif') AS jumlah,
      (SELECT COUNT(*) FROM members WHERE status = 'Aktif' AND email IS NOT NULL AND email != '') AS ada_emel,
      (SELECT COUNT(DISTINCT member_id) FROM activation_codes WHERE created_by = 'emel:jemputan') AS dijemput`).first();
  return json({ ok: true, sedia: !!c, penyedia: c ? c.provider : null, akaun: c ? c.akaun : null, gmail: await gmailStatus(env), redirect_uri: new URL(request.url).origin + '/api/drive/callback', ...stat });
}

// ---------- Emel ujian (admin) ----------
export async function ujiEmel(request, env) {
  const s = await requireAuth(request, env, ['admin']);
  const b = await readJson(request, 4 * 1024);
  const em = normEmail(b.kepada);
  if (em.error || !em.value) throw bad('Masukkan alamat emel yang sah.');
  if (!(await emailReady(env))) throw new HttpError(503, 'EMEL_TIADA', 'Penghantaran emel belum dikonfigurasi.');
  const key = `emeluji:${s.user_id}`;
  await assertNotBlocked(env, [key]);
  await recordFailure(env, key, 5);
  const ok = await sendEmail(env, { to: em.value, subject: 'Ujian emel e-Takmir', text: 'Emel ujian dari e-Takmir. Jika anda menerima ini, penghantaran emel berfungsi.',
    html: '<p>Emel ujian dari e-Takmir. Jika anda menerima ini, penghantaran emel berfungsi.</p>' });
  await audit(env, { user_id: s.user_id, tindakan: ok ? 'EMEL_UJI' : 'EMEL_GAGAL', entiti: 'settings', ringkasan: 'emel ujian', ip: s.ip });
  if (!ok) throw new HttpError(502, 'EMEL_GAGAL', 'Penyedia emel menolak permintaan. Gmail: sambung semula akaun di Tetapan. Resend/Brevo: semak EMAIL_API_KEY, EMAIL_FROM dan pengesahan penghantar/domain.');
  return json({ ok: true });
}
