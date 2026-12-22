// Tetapan > Sambung Google Drive (admin). Aliran OAuth 2.0 authorization code, scope drive.file + email.
// Callback ialah navigasi dari accounts.google.com: cookie sesi (SameSite=Strict) tidak dihantar,
// jadi pengesahan guna state bertandatangan HMAC + cookie nonce khas (SameSite=Lax, 10 minit).
import { json, readJson, bad, HttpError } from '../lib/http.js';
import { requireAuth } from '../lib/session.js';
import { auditStmt, audit } from '../lib/audit.js';
import { hmacSha256Hex, safeEqual, randomToken, fromB64Url } from '../lib/crypto.js';
import { clientIp } from '../lib/util.js';
import { GMAIL_SCOPE, gmailStatus, gmailRevoke, resetGmailCache } from '../lib/gmail.js';
import { DRIVE_SCOPE, urls, clientId, driveSetupReady, sealToken, ensureFolders, resetDriveCache, driveStatus, drivePing, driveRevoke } from '../lib/drive.js';

const COOKIE = '__Host-drive-state';
const redirectUri = (request) => new URL(request.url).origin + '/api/drive/callback';

export async function getDriveStatus(request, env) {
  await requireAuth(request, env, ['admin']);
  const st = await driveStatus(env);
  if (new URL(request.url).searchParams.get('uji') === '1' && st.tersambung) {
    try { await drivePing(env); st.uji = 'ok'; } catch (e) { st.uji = e.message; }
  }
  return json({ ok: true, ...st, redirect_uri: redirectUri(request) });
}

async function begin(request, env, jenis) {
  const s = await requireAuth(request, env, ['admin']);
  if (!driveSetupReady(env)) throw new HttpError(503, 'DRIVE_TIADA', 'DRIVE_CLIENT_SECRET (dan Client ID) belum ditetapkan di Cloudflare.');
  const nonce = randomToken();
  const exp = Date.now() + 10 * 60000;
  const who = jenis === 'gmail' ? `gmail:${s.user_id}` : s.user_id; // format lama (Drive) tidak berubah
  const payload = `${who}.${exp}.${nonce}`;
  const state = `${payload}.${await hmacSha256Hex(env.DRIVE_CLIENT_SECRET, 'drive-state|' + payload)}`;
  const q = new URLSearchParams({
    client_id: clientId(env), redirect_uri: redirectUri(request), response_type: 'code',
    scope: `openid email ${jenis === 'gmail' ? GMAIL_SCOPE : DRIVE_SCOPE}`, access_type: 'offline', prompt: 'consent', state,
  });
  return json({ ok: true, url: `${urls(env).auth}?${q}` }, 200, {
    'Set-Cookie': `${COOKIE}=${nonce}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
  });
}
export const startConnect = (request, env) => begin(request, env, 'drive');
export const startGmailConnect = (request, env) => begin(request, env, 'gmail');

function back(request, hasil, sebab = '', param = 'drive') {
  const u = new URL('/', request.url);
  u.hash = `/tetapan?${param}=${hasil}${sebab ? '&sebab=' + encodeURIComponent(sebab) : ''}`;
  return new Response(null, { status: 302, headers: { Location: u.toString(), 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` } });
}

function emailFromIdToken(idToken) {
  try { return JSON.parse(new TextDecoder().decode(fromB64Url(String(idToken).split('.')[1]))).email || null; } catch { return null; }
}

export async function connectCallback(request, env) {
  const url = new URL(request.url);
  const p = url.searchParams;
  const ip = clientIp(request);
  if (p.get('error')) return back(request, 'gagal', 'Kebenaran tidak diberi.', String(p.get('state') || '').startsWith('gmail:') ? 'gmail' : 'drive');
  const state = String(p.get('state') || '');
  const parts = state.split('.');
  if (parts.length !== 4 || !driveSetupReady(env)) return back(request, 'gagal', 'Permintaan tidak sah.');
  const [who, exp, nonce, sig] = parts;
  const gmail = who.startsWith('gmail:');
  const userId = gmail ? who.slice(6) : who;
  const expect = await hmacSha256Hex(env.DRIVE_CLIENT_SECRET, `drive-state|${who}.${exp}.${nonce}`);
  const cookieNonce = (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  if (!safeEqual(sig, expect) || Number(exp) < Date.now() || !cookieNonce || !safeEqual(cookieNonce, nonce)) {
    await audit(env, { user_id: null, tindakan: 'SAMBUNG_DRIVE_DITOLAK', entiti: 'settings', ringkasan: 'state tidak sah/tamat', ip });
    return back(request, 'gagal', 'Sesi sambungan tamat atau tidak sah. Cuba lagi.', gmail ? 'gmail' : 'drive');
  }
  const u = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'admin' AND aktif = 1").bind(userId).first();
  if (!u) return back(request, 'gagal', 'Hanya admin boleh menyambung storan.', gmail ? 'gmail' : 'drive');
  if (gmail) return finishGmail(request, env, p.get('code'), userId, ip);

  const res = await fetch(urls(env).token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(env), client_secret: env.DRIVE_CLIENT_SECRET, code: String(p.get('code') || ''),
      grant_type: 'authorization_code', redirect_uri: redirectUri(request) }) }).catch(() => null);
  const tok = res ? await res.json().catch(() => ({})) : {};
  if (!res || !res.ok || !tok.refresh_token) {
    console.error('Tukar kod Drive gagal', res && res.status, tok.error);
    return back(request, 'gagal', 'Google tidak memberi token. Cuba lagi.');
  }
  if (!String(tok.scope || '').split(' ').includes(DRIVE_SCOPE)) return back(request, 'gagal', 'Kebenaran Google Drive tidak ditanda. Sila benarkan akses Drive.');
  const email = emailFromIdToken(tok.id_token);
  // drive.file: fail lama hanya boleh dibaca oleh akaun yang memuat naiknya. Halang tukar akaun jika sudah ada fail.
  const lama = (await env.DB.prepare("SELECT nilai FROM settings WHERE kunci = 'drive_akaun'").first())?.nilai;
  const adaFail = (await env.DB.prepare('SELECT (SELECT COUNT(*) FROM files) + (SELECT COUNT(*) FROM post_files) + (SELECT COUNT(*) FROM expenses WHERE drive_file_id IS NOT NULL) AS n').first()).n > 0;
  if (lama && email && lama.toLowerCase() !== email.toLowerCase() && adaFail) {
    await audit(env, { user_id: userId, tindakan: 'SAMBUNG_DRIVE_DITOLAK', entiti: 'settings', ringkasan: `akaun berbeza (${email})`, ip });
    return back(request, 'gagal', `Sila guna akaun Google yang sama (${lama}). Fail sedia ada tidak boleh dibaca oleh akaun lain.`);
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO settings (kunci, nilai) VALUES ('drive_token_enc', ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai").bind(await sealToken(env, tok.refresh_token)),
    env.DB.prepare("INSERT INTO settings (kunci, nilai) VALUES ('drive_akaun', ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai").bind(email || ''),
    auditStmt(env, { user_id: userId, tindakan: 'SAMBUNG_DRIVE', entiti: 'settings', ringkasan: email || '-', ip }),
  ]);
  resetDriveCache();
  try { await ensureFolders(env, { semak: true }); } catch (e) {
    console.error('Cipta folder Drive gagal', e);
    return back(request, 'gagal', 'Tersambung, tetapi folder tidak dapat dicipta. Tekan "Uji sambungan".');
  }
  return back(request, 'ok');
}

export async function disconnect(request, env) {
  const s = await requireAuth(request, env, ['admin']);
  const b = await readJson(request);
  if (b.sahkan !== true) throw bad('Sila sahkan.');
  const sealed = (await env.DB.prepare("SELECT nilai FROM settings WHERE kunci = 'drive_token_enc'").first())?.nilai;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM settings WHERE kunci = 'drive_token_enc'"),
    auditStmt(env, { user_id: s.user_id, tindakan: 'PUTUS_DRIVE', entiti: 'settings', ip: s.ip }),
  ]);
  resetDriveCache();
  // Tarik balik di Google (best effort). drive_akaun dan folder dikekalkan supaya sambung semula guna akaun sama.
  if (sealed) {
    try { await driveRevoke(env, sealed); } catch (e) { console.error('Revoke Drive gagal', e); }
  }
  return json({ ok: true });
}

async function finishGmail(request, env, code, userId, ip) {
  const res = await fetch(urls(env).token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(env), client_secret: env.DRIVE_CLIENT_SECRET, code: String(code || ''),
      grant_type: 'authorization_code', redirect_uri: redirectUri(request) }) }).catch(() => null);
  const tok = res ? await res.json().catch(() => ({})) : {};
  if (!res || !res.ok || !tok.refresh_token) {
    console.error('Tukar kod Gmail gagal', res && res.status, tok.error);
    return back(request, 'gagal', 'Google tidak memberi token. Cuba lagi.', 'gmail');
  }
  if (!String(tok.scope || '').split(' ').includes(GMAIL_SCOPE)) return back(request, 'gagal', 'Kebenaran menghantar emel tidak ditanda. Sila benarkan akses Gmail.', 'gmail');
  const email = emailFromIdToken(tok.id_token);
  if (!email) return back(request, 'gagal', 'Alamat emel akaun tidak dapat dipastikan. Cuba lagi.', 'gmail');
  await env.DB.batch([
    env.DB.prepare("INSERT INTO settings (kunci, nilai) VALUES ('gmail_token_enc', ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai").bind(await sealToken(env, tok.refresh_token)),
    env.DB.prepare("INSERT INTO settings (kunci, nilai) VALUES ('gmail_akaun', ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai").bind(email),
    auditStmt(env, { user_id: userId, tindakan: 'SAMBUNG_GMAIL', entiti: 'settings', ringkasan: email, ip }),
  ]);
  resetGmailCache();
  return back(request, 'ok', '', 'gmail');
}

export async function getGmailStatus(request, env) {
  await requireAuth(request, env, ['admin']);
  return json({ ok: true, ...(await gmailStatus(env)), redirect_uri: redirectUri(request) });
}

export async function disconnectGmail(request, env) {
  const s = await requireAuth(request, env, ['admin']);
  const b = await readJson(request);
  if (b.sahkan !== true) throw bad('Sila sahkan.');
  const sealed = (await env.DB.prepare("SELECT nilai FROM settings WHERE kunci = 'gmail_token_enc'").first())?.nilai;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM settings WHERE kunci IN ('gmail_token_enc','gmail_akaun')"),
    auditStmt(env, { user_id: s.user_id, tindakan: 'PUTUS_GMAIL', entiti: 'settings', ip: s.ip }),
  ]);
  resetGmailCache();
  if (sealed) { try { await gmailRevoke(env, sealed); } catch (e) { console.error('Revoke Gmail gagal', e); } }
  return json({ ok: true });
}
