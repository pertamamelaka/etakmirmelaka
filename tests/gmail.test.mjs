// Ujian penghantaran emel melalui Gmail API (OAuth, scope gmail.send). Worker mesti dimulakan TANPA EMAIL_PROVIDER
// (tests/run-all.sh memulakan semula wrangler untuk suite ini). Perlu mock-google di port 8790.
import { assert, ok, done, sql, seedUsers, loginAll, Client, U, BASE } from './lib.mjs';
import { buildMime } from '../src/lib/gmail.js';

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8790}`;
const box = async () => (await fetch(MOCK + '/_gmail_outbox')).json();
const reset = () => fetch(MOCK + '/_gmail_reset', { method: 'POST' });
const tunggu = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const r = await fn(); if (r) return r; if (Date.now() - t > ms) return null; await new Promise((x) => setTimeout(x, 150)); } };
const headerOf = (raw, n) => (raw.split('\r\n\r\n')[0].match(new RegExp(`^${n}: (.*)$`, 'mi')) || [])[1];
const bahagian = (raw) => [...raw.matchAll(/Content-Type: text\/(plain|html); charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n--/g)].map((m) => [m[1], Buffer.from(m[2].replace(/\r\n/g, ''), 'base64').toString('utf8')]);

console.log('Gmail: unit MIME');
let raw = buildMime({ fromName: 'Persatuan Guru Demo', fromEmail: 'a@gmail.com', to: 'guru@contoh.my', subject: 'Aktifkan akaun e-Guru anda', text: 'Salam', html: '<p>Salam</p>' });
assert.equal(headerOf(raw, 'From'), '"Persatuan Guru Demo" <a@gmail.com>'); assert.equal(headerOf(raw, 'To'), 'guru@contoh.my'); assert.equal(headerOf(raw, 'Subject'), 'Aktifkan akaun e-Guru anda');
raw = buildMime({ fromName: 'Persatuan Guru Négeri', fromEmail: 'a@gmail.com', to: 'guru@contoh.my', subject: 'Tajuk Ã©mel ✓ ujian', text: 'Teks UTF-8: ñ é ✓', html: '<p>✓</p>' });
assert.match(headerOf(raw, 'Subject'), /^=\?UTF-8\?B\?/); assert.match(headerOf(raw, 'From'), /^=\?UTF-8\?B\?.*\?= <a@gmail.com>$/);
assert.equal(Buffer.from(headerOf(raw, 'Subject').slice(10, -2), 'base64').toString('utf8'), 'Tajuk Ã©mel ✓ ujian');
assert.deepEqual(bahagian(raw), [['plain', 'Teks UTF-8: ñ é ✓'], ['html', '<p>✓</p>']]);
raw = buildMime({ fromName: 'Jahat\r\nBcc: x@jahat.example', fromEmail: 'a@gmail.com', to: 'guru@contoh.my', subject: 'S\r\nBcc: y@jahat.example', text: 't', html: 'h' });
assert.ok(!/^Bcc:/mi.test(raw.split('\r\n\r\n')[0])); ok('MIME: UTF-8 (subjek, nama, badan) betul; suntikan pengepala (CRLF) dineutralkan');

seedUsers();
const S = await loginAll();
const anon = new Client();
await reset();
sql("DELETE FROM settings WHERE kunci IN ('gmail_token_enc','gmail_akaun'); DELETE FROM activation_codes WHERE created_by LIKE 'emel:%'; DELETE FROM login_attempts");
let r;

async function connect(c, { email, extra = '', ubahState, tanpaCookie } = {}) {
  const s = await c.post('/api/gmail/sambung', {});
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const cookie = s.headers.get('set-cookie').split(';')[0];
  let authUrl = s.data.url + (email ? `&login_hint=${encodeURIComponent(email)}` : '') + extra;
  if (ubahState) authUrl = authUrl.replace(/state=([^&]+)/, (m, v) => 'state=' + ubahState(decodeURIComponent(v)));
  const g = await fetch(authUrl, { redirect: 'manual' });
  const cb = g.headers.get('location');
  const res = await fetch(cb, { redirect: 'manual', headers: tanpaCookie ? {} : { Cookie: cookie } });
  return { status: res.status, location: res.headers.get('location') || '', url: s.data.url };
}

console.log('Gmail: kawalan akses dan keadaan awal');
assert.equal((await anon.get('/api/gmail/status')).status, 401);
for (const k of ['ydp', 'su', 'bendahari', 'guru']) { assert.equal((await S[k].get('/api/gmail/status')).status, 403); assert.equal((await S[k].post('/api/gmail/sambung', {})).status, 403); }
r = await S.admin.post('/api/gmail/sambung', {}, { Origin: 'https://jahat.example' }); assert.equal(r.status, 403);
assert.equal((await S.admin.post('/api/gmail/putus', {})).status, 400); ok('hanya admin; Origin asing 403; putus tanpa pengesahan 400');
r = await anon.get('/api/config'); assert.equal(r.data.emel, false); ok('belum disambung: /api/config emel=false (pautan Lupa disembunyikan)');
r = await S.admin.get('/api/admin/emel'); assert.equal(r.data.sedia, false); assert.equal(r.data.gmail.disediakan, true); assert.equal(r.data.gmail.tersambung, false);
r = await S.admin.post('/api/admin/emel-uji', { kepada: 'x@contoh.my' }); assert.equal(r.status, 503); ok('status: belum disambung; emel ujian 503');
r = await anon.post('/api/auth/lupa', { ic: U.guru.ic }); assert.equal(r.status, 503); ok('lupa kata laluan: 503 selagi belum disambung');

console.log('Gmail: CSRF / state');
let c = await connect(S.admin, { ubahState: (s) => s.replace(/\.[0-9a-f]+$/, '.' + '0'.repeat(64)) }); assert.ok(c.location.includes('gmail=gagal')); ok('tandatangan salah: ditolak');
c = await connect(S.admin, { tanpaCookie: true }); assert.ok(c.location.includes('gmail=gagal')); ok('tanpa cookie nonce: ditolak');
c = await connect(S.admin, { ubahState: (s) => s.replace(/^gmail:/, '') }); assert.ok(c.location.includes('drive=gagal')); ok('state Gmail dilucutkan awalan (cuba jadi state Drive): ditolak');
c = await connect(S.admin, { ubahState: (s) => s.replace(/^gmail:/, 'gmail:' + 'x') }); assert.ok(c.location.includes('gmail=gagal')); ok('pengguna lain dalam state: ditolak');
c = await connect(S.admin, { extra: '&tolak=1' }); assert.ok(c.location.includes('gmail=gagal')); ok('Cancel di Google: gagal');
c = await connect(S.admin, { extra: '&tanpa_drive=1' }); assert.ok(c.location.includes('gmail=gagal') && decodeURIComponent(c.location).includes('Gmail')); ok('kotak kebenaran emel tidak ditanda: ditolak dengan arahan');
assert.equal(sql("SELECT COUNT(*) AS n FROM settings WHERE kunci='gmail_token_enc'")[0].n, 0); ok('tiada token disimpan selepas percubaan gagal');

console.log('Gmail: sambung berjaya');
c = await connect(S.admin, { email: 'persatuan.emel@gmail.com' });
assert.ok(c.location.endsWith('#/tetapan?gmail=ok'), c.location);
const u = new URL(c.url); assert.equal(u.searchParams.get('scope'), 'openid email https://www.googleapis.com/auth/gmail.send'); assert.ok(u.searchParams.get('state').startsWith('gmail:')); ok('sambung: scope hanya gmail.send (+ openid email); 302 ke #/tetapan?gmail=ok');
r = await S.admin.get('/api/gmail/status'); assert.equal(r.data.tersambung, true); assert.equal(r.data.akaun, 'persatuan.emel@gmail.com');
const stats = await (await fetch(MOCK + '/_stats')).json();
const rt = stats.issued.filter((x) => x.email === 'persatuan.emel@gmail.com' && x.token.startsWith('rt-')).pop().token;
const enc = sql("SELECT nilai FROM settings WHERE kunci='gmail_token_enc'")[0].nilai;
assert.ok(enc.startsWith('v1.') && !enc.includes(rt.slice(3, 15)));
assert.ok(!JSON.stringify((await S.admin.get('/api/gmail/status')).data).includes(enc.slice(0, 20)));
assert.ok(!JSON.stringify((await S.admin.get('/api/settings')).data).includes('gmail_token_enc')); ok('token disulitkan dalam D1; tidak muncul dalam API');
r = await anon.get('/api/config'); assert.equal(r.data.emel, true); ok('/api/config: emel aktif (Gmail) tanpa secret emel');
r = await S.admin.get('/api/admin/emel'); assert.equal(r.data.sedia, true); assert.equal(r.data.penyedia, 'gmail'); assert.equal(r.data.akaun, 'persatuan.emel@gmail.com'); ok('status emel: penyedia gmail + akaun');

console.log('Gmail: penghantaran');
r = await S.admin.post('/api/admin/emel-uji', { kepada: 'penerima@contoh.my' }); assert.equal(r.status, 200, JSON.stringify(r.data));
let m = (await box())[0]; assert.ok(m); assert.equal(m.akaun, 'persatuan.emel@gmail.com');
assert.equal(headerOf(m.raw, 'To'), 'penerima@contoh.my'); assert.match(headerOf(m.raw, 'From'), /<persatuan\.emel@gmail\.com>$/); assert.equal(bahagian(m.raw).length, 2); ok('emel ujian sampai ke Gmail API: To, From (akaun disambung), teks + HTML');
const beba = sql("SELECT m.id, m.ic_no, m.nama FROM members m WHERE m.id NOT IN (SELECT member_id FROM users WHERE member_id IS NOT NULL) ORDER BY m.id LIMIT 2");
const icC = '97' + String(Date.now()).slice(-10);
r = await S.admin.post('/api/members', { nama: 'GMAIL GAGAL UJIAN', ic_no: icC, daerah_id: 1, email: 'gm.c@contoh.my', no_telefon: '0120000002', alamat: 'No 1, Jalan Ujian, 75450 Ayer Keroh, Melaka', tarikh_mula_yuran: '2026-01-01' }); assert.equal(r.status, 201);
beba.push({ id: r.data.id });
const [A, B] = beba;
sql(`UPDATE members SET email='gm.a@contoh.my' WHERE id='${A.id}'; UPDATE members SET email='gm.b@contoh.my' WHERE id='${B.id}'`);
await reset();
r = await S.admin.post('/api/admin/jemputan', { member_ids: [A.id, B.id] }); assert.equal(r.data.dihantar, 2, JSON.stringify(r.data));
const mails = await tunggu(async () => { const b = await box(); return b.length >= 2 ? b : null; }); assert.ok(mails);
const teks = bahagian(mails.find((x) => /gm\.a@contoh\.my/.test(headerOf(x.raw, 'To'))).raw)[0][1];
const tok = (teks.match(/#\/tetap-semula\?t=([A-Za-z0-9_-]+)/) || [])[1]; assert.ok(tok); ok('jemputan melalui Gmail: 2 emel, pautan tetap-semula dalam badan');
const g = new Client();
r = await g.post('/api/auth/pautan', { token: tok, kata_laluan: 'KataBaru#2026x', sahkan: 'KataBaru#2026x' });
assert.ok([200, 201].includes(r.status), JSON.stringify(r.data)); ok('guru aktifkan akaun dengan pautan daripada emel Gmail');
await reset(); sql('DELETE FROM login_attempts');
r = await anon.post('/api/auth/lupa', { ic: A.ic_no }); assert.equal(r.status, 200);
const rs = await tunggu(async () => (await box())[0]); assert.ok(rs); assert.match(headerOf(rs.raw, 'Subject'), /kata laluan/i); ok('lupa kata laluan: emel reset dihantar melalui Gmail');

console.log('Gmail: kegagalan');
await fetch(MOCK + '/_gmail_gagal?n=1', { method: 'POST' });
r = await S.admin.post('/api/admin/emel-uji', { kepada: 'penerima@contoh.my' }); assert.equal(r.status, 502); ok('Gmail API ralat 500: emel ujian 502 dengan mesej, tiada ranap');
sql(`UPDATE members SET email='gm.c@contoh.my' WHERE id='${beba[2].id}'`); await fetch(MOCK + '/_gmail_gagal?n=1', { method: 'POST' });
r = await S.admin.post('/api/admin/jemputan', { member_ids: [beba[2].id] }); assert.equal(r.data.gagal, 1); assert.equal(r.data.dihantar, 0); ok('jemputan: kegagalan Gmail dilaporkan sebagai gagal');

console.log('Gmail: putus');
r = await S.admin.post('/api/gmail/putus', { sahkan: true }); assert.equal(r.status, 200);
assert.equal(sql("SELECT COUNT(*) AS n FROM settings WHERE kunci IN ('gmail_token_enc','gmail_akaun')")[0].n, 0);
assert.ok((await (await fetch(MOCK + '/_stats')).json()).issued.find((x) => x.token === rt).revoked); ok('putus: token dibuang dari D1 dan ditarik balik di Google');
r = await anon.get('/api/config'); assert.equal(r.data.emel, false);
r = await S.admin.post('/api/admin/emel-uji', { kepada: 'p@contoh.my' }); assert.equal(r.status, 503); ok('selepas putus: emel dimatikan semula');
assert.ok(sql("SELECT COUNT(*) AS n FROM audit_log WHERE tindakan IN ('SAMBUNG_GMAIL','PUTUS_GMAIL')")[0].n >= 2); ok('sambung dan putus diaudit');
done('Gmail');
