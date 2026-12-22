// Penghantaran emel melalui Gmail API (scope gmail.send) dengan akaun Google persatuan.
// Sambungan OAuth dibuat sekali di Tetapan > Emel. Refresh token disulitkan (AES-GCM) dalam D1, sama seperti Drive.
// Gmail menulis semula pengepala From kepada akaun yang disambung; hanya nama paparan yang boleh diubah.
import { urls, clientId, driveSetupReady, openToken } from './drive.js';
import { toB64Url } from './crypto.js';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

// Tetapan Gmail dibaca sekali dan disimpan 60 saat per isolate (had subrequest pelan percuma: hantar 20 emel/panggilan).
let cfgCache = { exp: 0, v: null };
async function cfg(env) {
  if (cfgCache.v && cfgCache.exp > Date.now()) return cfgCache.v;
  const rows = await env.DB.prepare("SELECT kunci, nilai FROM settings WHERE kunci IN ('gmail_token_enc','gmail_akaun','nama_persatuan')").all();
  const v = Object.fromEntries(rows.results.map((r) => [r.kunci, r.nilai]));
  cfgCache = { exp: Date.now() + 60000, v };
  return v;
}

export async function gmailStatus(env) {
  const c = await cfg(env);
  return { disediakan: driveSetupReady(env), tersambung: !!c.gmail_token_enc, akaun: c.gmail_akaun || null };
}

let cache = { access: null, exp: 0, rt: null };
export function resetGmailCache() { cache = { access: null, exp: 0, rt: null }; cfgCache = { exp: 0, v: null }; }

async function accessToken(env) {
  if (!driveSetupReady(env)) return null;
  const sealed = (await cfg(env)).gmail_token_enc;
  const rt = sealed ? await openToken(env, sealed) : null;
  if (!rt) return null;
  if (cache.access && cache.rt === rt && cache.exp > Date.now() + 60000) return cache.access;
  const res = await fetch(urls(env).token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(env), client_secret: env.DRIVE_CLIENT_SECRET || '', grant_type: 'refresh_token', refresh_token: rt }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.access_token) {
    console.error('Refresh token Gmail gagal', res.status, d && d.error);
    return null; // invalid_grant: admin perlu sambung semula
  }
  cache = { access: d.access_token, exp: Date.now() + (Number(d.expires_in) || 3600) * 1000, rt };
  return cache.access;
}

const b64 = (s) => { let x = ''; const bytes = new TextEncoder().encode(s); for (const c of bytes) x += String.fromCharCode(c); return btoa(x); };
const wrap76 = (s) => s.replace(/(.{76})/g, '$1\r\n');
const clean = (s) => String(s).replace(/[\r\n]+/g, ' ').trim();
const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

/** Bina mesej MIME RFC 2822 (multipart/alternative, UTF-8, base64). Fungsi tulen. */
export function buildMime({ fromName, fromEmail, to, subject, text, html }) {
  const bound = 'etk_' + toB64Url(crypto.getRandomValues(new Uint8Array(12)));
  const name = clean(fromName || '').replace(/["\\]/g, '');
  const from = name ? `${/^[\x20-\x7e]*$/.test(name) ? `"${name}"` : encWord(name)} <${clean(fromEmail)}>` : clean(fromEmail);
  const part = (type, body) => `--${bound}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(b64(body))}\r\n`;
  return [
    `From: ${from}`, `To: ${clean(to)}`, `Subject: ${encWord(clean(subject))}`, 'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${bound}"`, '', part('text/plain', text || ''), part('text/html', html || ''), `--${bound}--`, '',
  ].join('\r\n');
}

/** Hantar satu emel melalui Gmail API. Pulangkan true/false; tidak melontar. */
export async function gmailSend(env, msg, retry = true) {
  try {
    const token = await accessToken(env);
    if (!token) { console.error('Gmail belum disambung atau kebenaran ditarik balik'); return false; }
    const c = await cfg(env);
    const fromEmail = c.gmail_akaun || '';
    const fromName = c.nama_persatuan || '';
    const raw = toB64Url(new TextEncoder().encode(buildMime({ fromName, fromEmail, ...msg })));
    const res = await fetch(`${urls(env).gmail}/users/me/messages/send`, { method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }) });
    if (res.status === 401 && retry) { resetGmailCache(); return gmailSend(env, msg, false); }
    if (!res.ok) { console.error('Gmail API menolak', res.status); return false; }
    return true;
  } catch (e) {
    console.error('Gmail API tidak dapat dihubungi', e && e.message);
    return false;
  }
}

export async function gmailRevoke(env, sealed) {
  const t = await openToken(env, sealed);
  if (!t) return;
  await fetch(urls(env).revoke, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t }) });
}
