// Ujian integrasi Fasa 1: setup, auth, sesi, aktivasi, persetujuan, role, had percubaan, audit, fail.
// Jalankan pada DB local yang baru (schema + seed + tests/fixtures/members-ujian.sql).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';

const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const SETUP_TOKEN = process.env.SETUP_TOKEN || 'dev-setup-token-0123456789abcdef';
const M = { ahmad: '11111111-1111-4111-8111-111111111111', siti: '22222222-2222-4222-8222-222222222222', ali: '33333333-3333-4333-8333-333333333333', fatimah: '44444444-4444-4444-8444-444444444444', adminm: '55555555-5555-4555-8555-555555555555' };
const IC = { ahmad: '800101045001', siti: '810202045002', ali: '820303045003', fatimah: '830404045004', admin: '900909045009' };
let pass = 0;
const ok = (n) => { pass++; console.log('  ✓', n); };

function sql(q) {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'etakmir', '--local', '--json', '--command', q], { stdio: ['ignore', 'pipe', 'ignore'] });
  return JSON.parse(out.toString())[0].results;
}

class Client {
  constructor(ip) { this.cookie = null; this.ip = ip || '10.0.0.' + Math.floor(Math.random() * 250 + 1); }
  async req(method, path, body, extraHeaders = {}) {
    const headers = { 'CF-Connecting-IP': this.ip, ...extraHeaders };
    if (this.cookie) headers.Cookie = this.cookie;
    if (body !== undefined) { headers['Content-Type'] = 'application/json'; }
    if (method !== 'GET' && !('Origin' in extraHeaders)) headers.Origin = BASE;
    if (extraHeaders.Origin === null) delete headers.Origin;
    const r = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
    const sc = r.headers.get('set-cookie');
    if (sc) { this.lastSetCookie = sc; const v = sc.split(';')[0]; this.cookie = v.endsWith('=') ? null : v; }
    let data = null; const text = await r.text(); try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers };
  }
  get(p) { return this.req('GET', p); }
  post(p, b = {}, h) { return this.req('POST', p, b, h); }
}

function png1x1() {
  const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const b of buf) x = t[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])), chunk('IDAT', deflateSync(Buffer.from([0, 0x1b, 0x5e, 0x43]))), chunk('IEND', Buffer.alloc(0))]);
}

console.log('Fasa 1: Setup (1.1)');
const anon = new Client();
assert.equal((await fetch(BASE + '/setup')).status, 200); ok('GET /setup tersedia bila users kosong');
let r = await anon.post('/api/setup', { setup_token: 'salah-salah-salah', nama: 'Admin', ic: IC.admin });
assert.equal(r.status, 403); ok('token setup salah: 403');
r = await anon.post('/api/setup', { setup_token: SETUP_TOKEN, nama: 'Admin Pertama Ujian', ic: IC.admin });
assert.equal(r.status, 201, JSON.stringify(r.data)); const tempPw = r.data.kata_laluan_sementara;
assert.ok(tempPw && tempPw.length === 12); ok('admin pertama dicipta, kata laluan sementara dipulangkan sekali');
r = await anon.post('/api/setup', { setup_token: SETUP_TOKEN, nama: 'Admin Kedua', ic: '700101045000' });
assert.equal(r.status, 409); ok('setup kali kedua ditolak (409, terkunci)');
assert.equal((await fetch(BASE + '/setup')).status, 404); assert.equal((await fetch(BASE + '/setup.html', { redirect: 'manual' })).status !== 200, true); ok('GET /setup kini 404');
const [u0] = sql("SELECT password_hash, password_salt, must_change_password FROM users WHERE role='admin'");
assert.match(u0.password_hash, /^pbkdf2-sha256\$100000\$/); assert.ok(u0.password_salt && !u0.password_hash.includes(tempPw)); assert.equal(u0.must_change_password, 1);
ok('kata laluan disimpan sebagai PBKDF2 (100000 iterasi) + salt, bukan plaintext');

console.log('Fasa 1: Log masuk IC + sesi (1.2-1.4)');
const admin = new Client('10.1.1.1');
r = await admin.post('/api/auth/login', { ic: IC.admin, kata_laluan: 'salah123' });
assert.equal(r.status, 401); assert.equal(r.data.mesej, 'No. IC atau kata laluan tidak sah.');
const r2 = await admin.post('/api/auth/login', { ic: '999999999999', kata_laluan: 'apa-apa' });
assert.equal(r2.data.mesej, r.data.mesej); ok('mesej ralat generik sama untuk IC salah dan kata laluan salah');
r = await admin.post('/api/auth/login', { ic: IC.admin, kata_laluan: tempPw }, { Origin: null });
assert.equal(r.status, 403); ok('POST tanpa header Origin ditolak (403)');
let t0 = Date.now();
r = await admin.post('/api/auth/login', { ic: IC.admin, kata_laluan: tempPw });
const loginMs = Date.now() - t0;
assert.equal(r.status, 200); assert.equal(r.data.user.must_change_password, true);
const sc = admin.lastSetCookie;
assert.match(sc, /^__Host-sesi=/); assert.match(sc, /HttpOnly/); assert.match(sc, /Secure/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Max-Age=14400/);
ok(`log masuk berjaya; cookie HttpOnly Secure SameSite=Strict, TTL admin 4 jam (${loginMs} ms)`);
const [srow] = sql('SELECT token_hash FROM sessions LIMIT 1');
assert.equal(srow.token_hash.length, 64); assert.ok(!admin.cookie.includes(srow.token_hash)); ok('hanya hash SHA-256 token disimpan dalam sessions');
r = await admin.get('/api/dashboard'); assert.equal(r.status, 403); assert.equal(r.data.kod, 'TUKAR_KATA_LALUAN'); ok('kata laluan sementara: akses disekat sehingga ditukar');
r = await admin.post('/api/account/password', { semasa: 'salah', baharu: 'AdminBaru#2026' }); assert.equal(r.status, 400); ok('tukar kata laluan dengan kata laluan semasa salah ditolak');
r = await admin.post('/api/account/password', { semasa: tempPw, baharu: 'pendek' }); assert.equal(r.status, 400); ok('kata laluan < 8 aksara ditolak');
r = await admin.post('/api/account/password', { semasa: tempPw, baharu: 'AdminBaru#2026' }); assert.equal(r.status, 200); ok('kata laluan sementara ditukar');

console.log('Fasa 1: Notis privasi (1.7)');
r = await admin.get('/api/dashboard'); assert.equal(r.data.kod, 'PERLU_PERSETUJUAN'); ok('belum terima notis: akses disekat (403 PERLU_PERSETUJUAN)');
r = await admin.post('/api/consent', { setuju: true, versi: '0.9' }); assert.equal(r.status, 409); ok('versi notis tidak sepadan ditolak');
r = await admin.post('/api/consent', { setuju: true, versi: '1.0' }); assert.equal(r.status, 200); ok('notis diterima dan direkod dengan versi');
r = await admin.get('/api/dashboard'); assert.equal(r.status, 200); assert.ok(Number.isInteger(r.data.kad.find((k) => k.kunci === 'guru_aktif').nilai)); ok('dashboard admin boleh diakses (kad guru aktif)');

console.log('Fasa 1: Urus pengguna & kod aktivasi (1.6)');
r = await admin.get('/api/admin/users'); assert.equal(r.status, 200); assert.equal(r.data.total, 5); ok('senarai guru untuk admin (IC penuh untuk admin)');
r = await admin.get('/api/admin/users?q=siti'); assert.equal(r.data.total, 1); r = await admin.get('/api/admin/users?daerah_id=1'); assert.equal(r.data.total, 3); ok('carian nama dan tapis daerah');
r = await admin.post('/api/admin/activation-codes', { member_ids: [M.ahmad, M.siti, M.ali, M.fatimah] });
assert.equal(r.status, 200); assert.equal(r.data.kod.length, 4);
const kod = Object.fromEntries(r.data.kod.map((k) => [k.member_id, k.kod]));
assert.ok(Object.values(kod).every((k) => /^[A-HJ-KM-NP-Z2-9]{8}$/.test(k))); ok('4 kod aktivasi 8 aksara dijana');
const codeRows = sql(`SELECT code_hash, expires_at FROM activation_codes WHERE member_id='${M.ahmad}'`);
assert.equal(codeRows[0].code_hash.length, 64); assert.notEqual(codeRows[0].code_hash, kod[M.ahmad]);
const days = (new Date(codeRows[0].expires_at) - Date.now()) / 86400000; assert.ok(days > 6.9 && days <= 7.01); ok('hanya hash kod disimpan; sah 7 hari');
r = await admin.get('/api/admin/users?akaun=kod'); assert.equal(r.data.total, 4); ok('tapis status "kod belum digunakan"');

console.log('Fasa 1: Aktivasi (S-02)');
const ahmad = new Client('10.2.2.2');
r = await ahmad.post('/api/auth/activate', { ic: IC.ahmad, kod: 'AAAAAAAA', kata_laluan: 'GuruAhmad#1' });
assert.equal(r.status, 400); const genericAct = r.data.mesej; ok('kod salah ditolak (mesej generik)');
r = await ahmad.post('/api/auth/activate', { ic: IC.siti, kod: kod[M.ahmad], kata_laluan: 'GuruAhmad#1' });
assert.equal(r.data.mesej, genericAct); ok('kod milik guru lain ditolak (mesej sama)');
r = await ahmad.post('/api/auth/activate', { ic: '123456789012', kod: kod[M.ahmad], kata_laluan: 'GuruAhmad#1' });
assert.equal(r.data.mesej, genericAct); ok('IC tidak wujud ditolak (mesej sama)');
r = await ahmad.post('/api/auth/activate', { ic: IC.ahmad, kod: kod[M.ahmad] }); assert.equal(r.status, 400); ok('tanpa kata laluan atau Gmail ditolak');
r = await ahmad.post('/api/auth/activate', { ic: IC.ahmad, kod: kod[M.ahmad].toLowerCase(), kata_laluan: 'GuruAhmad#1' });
assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.user.role, 'guru'); assert.equal(r.data.user.perlu_persetujuan, true); ok('aktivasi berjaya (kod tidak sensitif huruf), terus log masuk, notis privasi diminta');
assert.match(ahmad.lastSetCookie, /Max-Age=43200/); ok('TTL sesi guru 12 jam');
const again = new Client('10.2.2.3');
r = await again.post('/api/auth/activate', { ic: IC.ahmad, kod: kod[M.ahmad], kata_laluan: 'Lain12345' }); assert.equal(r.status, 400); assert.equal(r.data.mesej, genericAct); ok('kod yang sama tidak boleh diguna dua kali');
sql(`UPDATE activation_codes SET expires_at='2020-01-01T00:00:00Z' WHERE member_id='${M.fatimah}'`);
r = await again.post('/api/auth/activate', { ic: IC.fatimah, kod: kod[M.fatimah], kata_laluan: 'Fatimah#123' }); assert.equal(r.status, 400); assert.equal(r.data.mesej, genericAct); ok('kod tamat tempoh ditolak');

console.log('Fasa 1: Kawalan role di server (1.4)');
r = await ahmad.get('/api/dashboard'); assert.equal(r.data.kod, 'PERLU_PERSETUJUAN');
await ahmad.post('/api/consent', { setuju: true, versi: '1.0' });
r = await ahmad.get('/api/dashboard'); assert.equal(r.status, 200); ok('guru masuk dashboard selepas terima notis');
for (const [m, p, b] of [['GET', '/api/admin/users'], ['GET', '/api/admin/users/lain'], ['POST', '/api/admin/activation-codes', { member_ids: [M.ahmad] }]]) {
  r = await ahmad.req(m, p, b); assert.equal(r.status, 403, p);
}
const [ahmadUser] = sql(`SELECT id FROM users WHERE member_id='${M.ahmad}'`);
r = await ahmad.post(`/api/admin/users/${ahmadUser.id}/role`, { role: 'admin' }); assert.equal(r.status, 403); ok('guru panggil API admin terus (curl): 403, termasuk cuba naikkan role sendiri');
for (const p of ['/api/admin/users', '/api/dashboard', '/api/me', '/api/daerah']) { r = await anon.get(p); assert.equal(r.status, 401, p); }
ok('tanpa sesi: 401');
r = await admin.get('/api/me'); assert.equal(r.data.user.ic_bertopeng, '******-**-5009'); assert.ok(!JSON.stringify(r.data).includes(IC.admin)); ok('/api/me tidak dedahkan IC penuh');

console.log('Fasa 1: Ubah role');
const ali = new Client('10.3.3.3');
r = await ali.post('/api/auth/activate', { ic: IC.ali, kod: kod[M.ali], kata_laluan: 'GuruAli#123' }); assert.equal(r.status, 200);
await ali.post('/api/consent', { setuju: true, versi: '1.0' });
const [aliUser] = sql(`SELECT id FROM users WHERE member_id='${M.ali}'`);
r = await admin.post(`/api/admin/users/${aliUser.id}/role`, { role: 'superadmin' }); assert.equal(r.status, 400); ok('role tidak sah ditolak');
r = await admin.post(`/api/admin/users/${aliUser.id}/role`, { role: 'bendahari' }); assert.equal(r.status, 200);
r = await ali.get('/api/dashboard'); assert.equal(r.status, 401); ok('role ditukar ke bendahari; sesi lama ditamatkan');
r = await ali.post('/api/auth/login', { ic: IC.ali, kata_laluan: 'GuruAli#123' }); assert.equal(r.data.user.role, 'bendahari'); assert.match(ali.lastSetCookie, /Max-Age=14400/);
r = await ali.get('/api/admin/users'); assert.equal(r.status, 403); ok('bendahari log masuk dengan role baharu (TTL 4 jam), API admin tetap 403');
const [adminUser] = sql("SELECT id FROM users WHERE role='admin'");
r = await admin.post(`/api/admin/users/${adminUser.id}/role`, { role: 'guru' }); assert.equal(r.status, 409); ok('admin terakhir tidak boleh diturunkan (elak terkunci)');
r = await admin.post(`/api/admin/users/${adminUser.id}/aktif`, { aktif: false }); assert.equal(r.status, 400); ok('admin tidak boleh nyahaktif diri sendiri');

console.log('Fasa 1: Had percubaan 8/5 minit (1.3)');
const attacker = new Client('10.9.9.9');
for (let i = 1; i <= 8; i++) { r = await attacker.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'teka' + i }); assert.equal(r.status, 401, 'cubaan ' + i); }
r = await attacker.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'teka9' }); assert.equal(r.status, 429);
r = await attacker.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'GuruAhmad#1' }); assert.equal(r.status, 429); ok('9 percubaan salah: disekat (429), kata laluan betul pun disekat dari IP itu');
const other = new Client('10.8.8.8');
r = await other.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'GuruAhmad#1' }); assert.equal(r.status, 200); ok('guru sebenar dari IP lain masih boleh log masuk');
const [blk] = sql("SELECT bil, disekat_hingga FROM login_attempts WHERE kunci LIKE 'ic:800101045001|ip:10.9.9.9'");
const mins = (new Date(blk.disekat_hingga) - Date.now()) / 60000; assert.ok(mins > 14 && mins <= 15.1); ok('tempoh sekatan 15 minit');
const actAtk = new Client('10.7.7.7');
for (let i = 0; i < 8; i++) await actAtk.post('/api/auth/activate', { ic: IC.siti, kod: 'ZZZZZZZ' + (i % 9 + 1), kata_laluan: 'Apa-apa123' });
r = await actAtk.post('/api/auth/activate', { ic: IC.siti, kod: kod[M.siti], kata_laluan: 'Apa-apa123' }); assert.equal(r.status, 429); ok('had percubaan juga pada aktivasi kod');

console.log('Fasa 1: Sesi, logout, tukar kata laluan (1.4, 1.8)');
const a1 = new Client('10.4.4.1'), a2 = new Client('10.4.4.2');
await a1.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'GuruAhmad#1' });
await a2.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'GuruAhmad#1' });
const oldCookie = a2.cookie;
r = await a1.post('/api/account/password', { semasa: 'GuruAhmad#1', baharu: 'GuruAhmad#2' }); assert.equal(r.status, 200);
r = await a1.get('/api/me'); assert.equal(r.status, 200);
r = await a2.get('/api/me'); assert.equal(r.status, 401); ok('tukar kata laluan memadam sesi lain; sesi semasa kekal');
const a3 = new Client('10.4.4.3'); await a3.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'GuruAhmad#2' });
const stale = a3.cookie;
r = await a3.post('/api/auth/logout'); assert.equal(r.status, 200); assert.match(a3.lastSetCookie, /Max-Age=0/);
a3.cookie = stale; r = await a3.get('/api/me'); assert.equal(r.status, 401); ok('logout memadam sesi di server; cookie lama ditolak');
const tamat = new Client('10.4.4.4'); await tamat.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'GuruAhmad#2' });
sql("UPDATE sessions SET expires_at='2020-01-01T00:00:00Z' WHERE ip='10.4.4.4'");
r = await tamat.get('/api/me'); assert.equal(r.status, 401); ok('sesi tamat tempoh ditolak di server');
r = await a1.post('/api/account/logout-all'); assert.equal(r.status, 200); r = await a1.get('/api/me'); assert.equal(r.status, 401); ok('log keluar semua peranti');

console.log('Fasa 1: Nyahaktif akaun & reset melalui kod baharu');
const ahmadS = new Client('10.5.5.5'); await ahmadS.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'GuruAhmad#2' });
r = await admin.post(`/api/admin/users/${ahmadUser.id}/aktif`, { aktif: false }); assert.equal(r.status, 200);
r = await ahmadS.get('/api/me'); assert.equal(r.status, 401);
r = await new Client('10.5.5.6').post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'GuruAhmad#2' }); assert.equal(r.status, 401); ok('akaun dinyahaktif: sesi tamat, log masuk ditolak (mesej generik)');
r = await admin.post('/api/admin/activation-codes', { member_ids: [M.ahmad] }); assert.equal(r.data.kod.length, 0); assert.equal(r.data.dilangkau.length, 1); ok('kod tidak dijana untuk akaun dinyahaktif');
await admin.post(`/api/admin/users/${ahmadUser.id}/aktif`, { aktif: true });
r = await admin.post('/api/admin/activation-codes', { member_ids: [M.ahmad] }); const kodReset1 = r.data.kod[0].kod;
r = await admin.post('/api/admin/activation-codes', { member_ids: [M.ahmad] }); const kodReset2 = r.data.kod[0].kod;
r = await new Client('10.5.5.7').post('/api/auth/activate', { ic: IC.ahmad, kod: kodReset1, kata_laluan: 'Reset#Ahmad1' }); assert.equal(r.status, 400); ok('jana kod baharu membatalkan kod lama');
r = await new Client('10.5.5.8').post('/api/auth/activate', { ic: IC.ahmad, kod: kodReset2, kata_laluan: 'Reset#Ahmad1' }); assert.equal(r.status, 200); assert.equal(r.data.user.perlu_persetujuan, false);
r = await new Client('10.5.5.9').post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'GuruAhmad#2' }); assert.equal(r.status, 401);
r = await new Client('10.5.5.10').post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'Reset#Ahmad1' }); assert.equal(r.status, 200); ok('reset kata laluan melalui kod baharu: kata laluan lama tidak sah lagi');
assert.equal(sql(`SELECT COUNT(*) AS n FROM users WHERE member_id='${M.ahmad}'`)[0].n, 1); ok('reset tidak mencipta akaun pendua');

console.log('Fasa 1: Admin pertama dipautkan ke rekod guru');
r = await admin.post('/api/admin/activation-codes', { member_ids: [M.adminm] });
const adminSelf = new Client('10.6.6.6');
r = await adminSelf.post('/api/auth/activate', { ic: IC.admin, kod: r.data.kod[0].kod, kata_laluan: 'AdminBaru#2027' });
assert.equal(r.status, 200); assert.equal(r.data.user.role, 'admin'); assert.equal(r.data.user.member_id, M.adminm); ok('admin pertama dengan IC sama dipautkan ke rekod guru (tiada akaun pendua, role kekal admin)');
await admin.post('/api/auth/login', { ic: IC.admin, kata_laluan: 'AdminBaru#2027' });

console.log('Fasa 1: Versi notis baharu');
sql("UPDATE settings SET nilai='1.1' WHERE kunci='versi_notis_privasi'");
const ahmad2 = new Client('10.5.5.11'); await ahmad2.post('/api/auth/login', { ic: IC.ahmad, kata_laluan: 'Reset#Ahmad1' });
r = await ahmad2.get('/api/dashboard'); assert.equal(r.data.kod, 'PERLU_PERSETUJUAN');
await ahmad2.post('/api/consent', { setuju: true, versi: '1.1' }); r = await ahmad2.get('/api/dashboard'); assert.equal(r.status, 200); ok('versi notis baharu: semua pengguna perlu terima semula');
sql("UPDATE settings SET nilai='1.0' WHERE kunci='versi_notis_privasi'");

console.log('Fasa 1: Fail ikut sesi + role');
await admin.get('/api/me');
const png = png1x1().toString('base64');
r = await anon.post('/api/files', { jenis: 'gambar', kaitan_id: M.ahmad, data_base64: png }); assert.equal(r.status, 401); ok('upload tanpa sesi: 401');
r = await ahmad2.post('/api/files', { jenis: 'gambar', kaitan_id: M.siti, data_base64: png }); assert.equal(r.status, 403); ok('guru upload gambar untuk guru lain (IDOR): 403');
r = await ahmad2.post('/api/files', { jenis: 'gambar', kaitan_id: M.ahmad, data_base64: png }); assert.equal(r.status, 201); const gid = r.data.file.id; ok('guru upload gambar sendiri: 201');
r = await ahmad2.post('/api/files', { jenis: 'slip', kaitan_id: 'x', data_base64: png }); assert.equal(r.status, 403); ok('jenis fail modul belum siap (slip) ditolak');
const adminLogin = new Client('10.1.1.2'); await adminLogin.post('/api/auth/login', { ic: IC.admin, kata_laluan: 'AdminBaru#2027' });
r = await adminLogin.post('/api/files', { jenis: 'gambar', kaitan_id: M.siti, data_base64: png }); assert.equal(r.status, 201); ok('admin upload gambar mana-mana guru: 201');
r = await ali.get(`/api/files/${gid}`); assert.equal(r.status, 200); r = await anon.get(`/api/files/${gid}`); assert.equal(r.status, 401); ok('gambar boleh dibaca pengguna log masuk sahaja');

console.log('Fasa 1: Audit log (1.9)');
const acts = sql('SELECT tindakan, COUNT(*) AS n FROM audit_log GROUP BY tindakan');
const have = Object.fromEntries(acts.map((a) => [a.tindakan, a.n]));
for (const t of ['SETUP_ADMIN', 'LOGIN_BERJAYA', 'LOGIN_GAGAL', 'LOGIN_DISEKAT', 'AKTIVASI', 'AKTIVASI_GAGAL', 'AKTIVASI_RESET', 'TUKAR_KATA_LALUAN', 'UBAH_ROLE', 'NYAHAKTIF_AKAUN', 'JANA_KOD_AKTIVASI', 'PERSETUJUAN_PRIVASI', 'LOGOUT'])
  assert.ok(have[t] > 0, 'audit ' + t);
ok('audit direkod: ' + Object.keys(have).sort().join(', '));
const leak = sql(`SELECT COUNT(*) AS n FROM audit_log WHERE ringkasan LIKE '%${IC.ahmad}%' OR ringkasan LIKE '%${IC.admin}%' OR ringkasan LIKE '%GuruAhmad%' OR ringkasan LIKE '%${tempPw}%'`);
assert.equal(leak[0].n, 0); ok('audit tiada IC penuh atau kata laluan');

console.log(`\nLULUS ${pass} ujian Fasa 1`);
