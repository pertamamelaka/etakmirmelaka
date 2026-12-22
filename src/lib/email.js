// Penghantaran emel melalui API penyedia. Worker tidak boleh menghantar SMTP terus.
// 1) Gmail API (lalai bila tiada EMAIL_PROVIDER): admin sambung akaun Google di Tetapan > Emel. Tiada secret emel diperlukan.
// 2) Resend / Brevo: EMAIL_PROVIDER (resend|brevo), EMAIL_API_KEY, EMAIL_FROM ("Nama <alamat@domain>" atau "alamat@domain").
// Mod ujian: EMAIL_PROVIDER=mock dengan EMAIL_MOCK_URL (hanya localhost).
import { gmailStatus, gmailSend } from './gmail.js';

function mockBase(env) {
  const u = env.EMAIL_MOCK_URL;
  return u && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(u) ? u : null;
}

export function emailConfig(env) {
  const provider = String(env.EMAIL_PROVIDER || '').toLowerCase();
  const from = String(env.EMAIL_FROM || '').trim();
  if (provider === 'mock') return mockBase(env) && from ? { provider, from } : null;
  if ((provider === 'resend' || provider === 'brevo') && env.EMAIL_API_KEY && from) return { provider, from, key: env.EMAIL_API_KEY };
  return null;
}
/** Penyedia aktif: EMAIL_PROVIDER yang dinyatakan; jika kosong, Gmail jika sudah disambung. Pulangkan { provider, akaun } atau null. */
export async function emailActive(env) {
  const p = String(env.EMAIL_PROVIDER || '').toLowerCase();
  if (p === '' || p === 'gmail') {
    const g = await gmailStatus(env);
    return g.disediakan && g.tersambung ? { provider: 'gmail', akaun: g.akaun } : null;
  }
  const c = emailConfig(env);
  return c ? { provider: c.provider, akaun: null } : null;
}
export const emailReady = async (env) => !!(await emailActive(env));

/** "Nama <a@b.com>" -> { name, email } */
export function parseFrom(from) {
  const m = String(from).match(/^\s*(?:"?([^"<]*?)"?\s*)?<([^<>\s]+@[^<>\s]+)>\s*$/);
  return m ? { name: (m[1] || '').trim(), email: m[2] } : { name: '', email: String(from).trim() };
}

/** Bina permintaan HTTP untuk penyedia (fungsi tulen, diuji unit). */
export function buildRequest(env, { to, subject, text, html }) {
  const c = emailConfig(env);
  if (!c) return null;
  const json = (o) => JSON.stringify(o);
  if (c.provider === 'resend') {
    return { url: 'https://api.resend.com/emails', init: { method: 'POST', headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' },
      body: json({ from: c.from, to: [to], subject, text, html }) } };
  }
  if (c.provider === 'brevo') {
    const f = parseFrom(c.from);
    return { url: 'https://api.brevo.com/v3/smtp/email', init: { method: 'POST', headers: { 'api-key': c.key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: json({ sender: f.name ? { name: f.name, email: f.email } : { email: f.email }, to: [{ email: to }], subject, textContent: text, htmlContent: html }) } };
  }
  return { url: mockBase(env) + '/emails', init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json({ from: c.from, to, subject, text, html }) } };
}

/** Hantar satu emel. Pulangkan true/false; tidak melontar dan tidak mencatat alamat penerima. */
export async function sendEmail(env, msg) {
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(msg.to)) return false;
  const a = await emailActive(env);
  if (!a) return false;
  if (a.provider === 'gmail') return gmailSend(env, msg);
  const r = buildRequest(env, msg);
  if (!r) return false;
  try {
    const res = await fetch(r.url, r.init);
    if (!res.ok) { console.error('Penyedia emel menolak', res.status); return false; }
    return true;
  } catch (e) {
    console.error('Penyedia emel tidak dapat dihubungi', e && e.message);
    return false;
  }
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Emel pautan tetapkan kata laluan. jenis: 'jemputan' | 'reset'. */
export function linkEmail({ jenis, nama, persatuan, url, tempoh }) {
  const jemput = jenis === 'jemputan';
  const subject = jemput ? 'Aktifkan akaun e-Takmir anda' : 'Tetapkan semula kata laluan e-Takmir';
  const intro = jemput
    ? `${persatuan} telah menyediakan akaun e-Takmir untuk anda. Tekan pautan di bawah untuk menetapkan kata laluan dan mula menggunakan sistem.`
    : 'Kami menerima permintaan untuk menetapkan semula kata laluan akaun e-Takmir anda. Tekan pautan di bawah untuk memilih kata laluan baharu.';
  const nota = `Pautan ini sah ${tempoh} dan hanya boleh digunakan sekali. Jika anda tidak menjangka emel ini, abaikan sahaja; tiada apa-apa berubah dan kata laluan anda kekal selamat. Jangan kongsikan pautan ini kepada sesiapa.`;
  const text = `Salam ${nama},\n\n${intro}\n\n${url}\n\n${nota}\n\n${persatuan}`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1c2a24;line-height:1.5">
<p>Salam ${esc(nama)},</p><p>${esc(intro)}</p>
<p style="margin:24px 0"><a href="${esc(url)}" style="background:#1B5E43;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${jemput ? 'Aktifkan akaun' : 'Tetapkan kata laluan'}</a></p>
<p style="font-size:13px;color:#555">Jika butang tidak berfungsi, salin pautan ini ke pelayar:<br><span style="word-break:break-all">${esc(url)}</span></p>
<p style="font-size:13px;color:#555">${esc(nota)}</p><p style="font-size:13px;color:#555">${esc(persatuan)}</p></div>`;
  return { subject, text, html };
}
