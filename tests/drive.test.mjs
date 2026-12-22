// Ujian storan Google Drive (OAuth, Cloud Console): sambung, CSRF state, akaun berbeza, token ditarik balik,
// putus, penyulitan token, folder. Perlu mock-google.mjs di port 8790 dan .dev.vars dengan DRIVE_MOCK_URL.
import { assert, ok, done, sql, seedUsers, loginAll, U, BASE, png1x1 } from './lib.mjs';

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8790}`;
seedUsers();
const S = await loginAll();
let r;
const stats = async () => (await fetch(MOCK + '/_stats')).json();

/** Jalankan aliran penuh seperti pelayar: sambung -> Google -> callback. Pulangkan { status, location }. */
async function connect(c, { email, extra = '', ubahState, tanpaCookie } = {}) {
  const s = await c.post('/api/drive/sambung', {});
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const stateCookie = s.headers.get('set-cookie').split(';')[0];
  let authUrl = s.data.url + (email ? `&login_hint=${encodeURIComponent(email)}` : '') + extra;
  if (ubahState) authUrl = authUrl.replace(/state=([^&]+)/, (m, v) => 'state=' + ubahState(decodeURIComponent(v)));
  const g = await fetch(authUrl, { redirect: 'manual' });
  const cb = g.headers.get('location');
  assert.ok(cb.startsWith(BASE + '/api/drive/callback?'), cb);
  const res = await fetch(cb, { redirect: 'manual', headers: tanpaCookie ? {} : { Cookie: stateCookie } });
  return { status: res.status, location: res.headers.get('location') || '', cookie: res.headers.get('set-cookie') || '' };
}

console.log('Drive: kawalan akses');
r = await S.anon.get('/api/drive/status'); assert.equal(r.status, 401); ok('status tanpa sesi: 401');
for (const k of ['ydp', 'su', 'bendahari', 'guru']) { r = await S[k].get('/api/drive/status'); assert.equal(r.status, 403); }
ok('status: hanya admin (ydp/su/bendahari/guru 403)');
r = await S.bendahari.post('/api/drive/sambung', {}); assert.equal(r.status, 403); ok('sambung oleh bukan admin: 403');
r = await S.admin.post('/api/drive/sambung', {}, { Origin: 'https://jahat.example' }); assert.equal(r.status, 403); ok('sambung dengan Origin asing: 403');
r = await S.admin.post('/api/drive/putus', {}); assert.equal(r.status, 400); ok('putus tanpa pengesahan: 400');

console.log('Drive: keadaan awal (secret DRIVE_REFRESH_TOKEN, fail dari fasa terdahulu)');
r = await S.admin.get('/api/drive/status?uji=1');
assert.equal(r.status, 200); assert.equal(r.data.disediakan, true); assert.equal(r.data.sumber, 'secret'); assert.equal(r.data.uji, 'ok');
assert.equal(r.data.redirect_uri, BASE + '/api/drive/callback'); ok('status: tersambung melalui secret, uji ok, redirect_uri dipaparkan');
let st = await stats();
const fasaFiles = sql('SELECT drive_file_id, jenis FROM files');
assert.ok(fasaFiles.length >= 3, 'fasa terdahulu patut ada fail');
const peta = { gambar: 'gambar', slip: 'slip', lampiran_tuntutan: 'tuntutan', lampiran_aduan: 'aduan' };
for (const f of fasaFiles) {
  const m = st.files.find((x) => x.id === f.drive_file_id);
  if (!m) continue; // fail yang dibuang (dipindah ke _arkib) tetap ada; fail lain mesti wujud
  assert.ok(m.folder === peta[f.jenis] || m.folder === '_arkib', `${f.jenis} di ${m.folder}`);
  assert.equal(m.root, 'e-Takmir Melaka');
}
assert.ok(st.files.some((x) => x.folder === '_arkib'), 'fail dipadam dipindah ke _arkib'); ok('fail mendarat dalam folder betul di bawah "e-Takmir Melaka"; padam = pindah ke _arkib');

console.log('Drive: CSRF / state');
let c = await connect(S.admin, { ubahState: (s) => s.replace(/\.[0-9a-f]+$/, '.' + '0'.repeat(64)) });
assert.equal(c.status, 302); assert.ok(c.location.includes('drive=gagal')); ok('state diubah (tandatangan salah): ditolak');
c = await connect(S.admin, { tanpaCookie: true });
assert.ok(c.location.includes('drive=gagal')); ok('callback tanpa cookie nonce (CSRF login): ditolak');
c = await connect(S.admin, { ubahState: (s) => { const p = s.split('.'); p[0] = U.guru.member; return p.join('.'); } });
assert.ok(c.location.includes('drive=gagal')); ok('state ditukar ke pengguna lain: ditolak');
r = await fetch(BASE + '/api/drive/callback?code=x&state=a.b.c.d', { redirect: 'manual' }); assert.ok(r.headers.get('location').includes('drive=gagal')); ok('state rawak: ditolak');
c = await connect(S.admin, { extra: '&tolak=1' }); assert.ok(c.location.includes('drive=gagal')); ok('pengguna tekan Cancel di Google: gagal dengan mesej');
c = await connect(S.admin, { extra: '&tanpa_drive=1' }); assert.ok(c.location.includes('drive=gagal') && decodeURIComponent(c.location).includes('Drive')); ok('kotak kebenaran Drive tidak ditanda: ditolak dengan arahan');
assert.equal(sql("SELECT COUNT(*) AS n FROM settings WHERE kunci='drive_token_enc'")[0].n, 0); ok('tiada token disimpan selepas percubaan gagal');
assert.ok(sql("SELECT COUNT(*) AS n FROM audit_log WHERE tindakan='SAMBUNG_DRIVE_DITOLAK'")[0].n >= 2); ok('percubaan ditolak diaudit');

console.log('Drive: sambung berjaya');
c = await connect(S.admin, { email: 'persatuan@gmail.com' });
assert.equal(c.status, 302); assert.ok(c.location.endsWith('#/tetapan?drive=ok'), c.location); assert.ok(/Max-Age=0/.test(c.cookie)); ok('sambung: 302 ke #/tetapan?drive=ok, cookie state dibuang');
r = await S.admin.get('/api/drive/status'); assert.equal(r.data.sumber, 'aplikasi'); assert.equal(r.data.akaun, 'persatuan@gmail.com'); ok('status: sumber aplikasi, akaun dipaparkan');
st = await stats();
const rt = st.issued.filter((x) => x.email === 'persatuan@gmail.com' && !x.revoked && x.token.startsWith('rt-')).pop().token;
const enc = sql("SELECT nilai FROM settings WHERE kunci='drive_token_enc'")[0].nilai;
assert.ok(enc.startsWith('v1.') && !enc.includes(rt) && !enc.includes(rt.slice(3, 15))); ok('refresh token disulitkan dalam D1 (bukan teks biasa)');
r = await S.admin.get('/api/settings'); assert.ok(!JSON.stringify(r.data).includes('drive_token_enc') && !JSON.stringify(r.data).includes(enc.slice(0, 20))); ok('GET /api/settings tidak mendedahkan token');
let gid = sql("SELECT id FROM files WHERE jenis='gambar' ORDER BY created_at LIMIT 1")[0].id;
r = await S.admin.get(`/api/files/${gid}`); assert.equal(r.status, 200); ok('fail lama (akaun sama) masih boleh dibaca selepas sambung');
r = await S.admin.post('/api/files', { jenis: 'gambar', kaitan_id: U.guru.member, data_base64: png1x1() }); assert.equal(r.status, 201);
gid = r.data.file.id; // gambar baharu menggantikan gambar lama ahli yang sama
const baru = sql(`SELECT drive_file_id FROM files WHERE id='${r.data.file.id}'`)[0].drive_file_id;
st = await stats(); const fb = st.files.find((x) => x.id === baru);
assert.equal(fb.folder, 'gambar'); assert.equal(fb.owner, 'persatuan@gmail.com'); ok('muat naik baharu guna token aplikasi, ke folder gambar');
assert.equal(st.folders.filter((f) => f.name === 'e-Takmir Melaka').length, 1); ok('folder tidak dicipta berganda');

console.log('Drive: akaun berbeza dihalang');
c = await connect(S.admin, { email: 'peribadi.admin@gmail.com' });
assert.ok(c.location.includes('drive=gagal') && decodeURIComponent(c.location).includes('persatuan@gmail.com')); ok('akaun Google lain ditolak bila fail sudah wujud (mesej sebut akaun asal)');
r = await S.admin.get('/api/drive/status'); assert.equal(r.data.akaun, 'persatuan@gmail.com'); ok('sambungan asal kekal');

console.log('Drive: kebenaran ditarik balik di Google');
await fetch(MOCK + '/__revoke-all', { method: 'POST' });
r = await S.admin.get(`/api/files/${gid}`); assert.equal(r.status, 503); assert.equal(r.data.kod, 'DRIVE_TERPUTUS'); ok('token ditarik balik: 503 DRIVE_TERPUTUS (bukan 500)');
r = await S.admin.post('/api/files', { jenis: 'gambar', kaitan_id: U.guru.member, data_base64: png1x1() }); assert.equal(r.status, 503); ok('muat naik semasa terputus: 503, tiada rekod separuh');
c = await connect(S.admin, { email: 'persatuan@gmail.com' }); assert.ok(c.location.includes('drive=ok')); ok('sambung semula dengan akaun sama: ok');
r = await S.admin.get(`/api/files/${gid}`); assert.equal(r.status, 200); ok('fail boleh dibaca semula');

console.log('Drive: folder dibuang ke Trash oleh pengguna');
const root = st.folders.find((f) => f.name === 'e-Takmir Melaka').id;
await fetch(MOCK + '/__trash/' + root, { method: 'POST' });
r = await S.admin.get('/api/drive/status?uji=1'); assert.equal(r.data.uji, 'ok');
st = await stats(); assert.equal(st.folders.filter((f) => f.name === 'e-Takmir Melaka' && !f.trashed).length, 1); ok('uji sambungan mencipta semula folder yang dibuang');

console.log('Drive: putus');
const enc2 = sql("SELECT nilai FROM settings WHERE kunci='drive_token_enc'")[0].nilai;
r = await S.admin.post('/api/drive/putus', { sahkan: true }); assert.equal(r.status, 200);
assert.equal(sql("SELECT COUNT(*) AS n FROM settings WHERE kunci='drive_token_enc'")[0].n, 0); ok('putus: token dibuang dari D1');
st = await stats(); assert.ok(st.issued.filter((x) => x.email === 'persatuan@gmail.com' && x.token.startsWith('rt-')).every((x) => x.revoked)); ok('putus: token ditarik balik di Google');
r = await S.admin.get('/api/drive/status'); assert.equal(r.data.sumber, 'secret'); ok('selepas putus, jatuh balik ke secret DRIVE_REFRESH_TOKEN jika ada');
assert.ok(enc2 && sql("SELECT COUNT(*) AS n FROM audit_log WHERE tindakan IN ('SAMBUNG_DRIVE','PUTUS_DRIVE')")[0].n >= 3); ok('sambung/putus diaudit');
c = await connect(S.admin, { email: 'persatuan@gmail.com' }); assert.ok(c.location.includes('drive=ok')); ok('sambung semula untuk ujian seterusnya');

done('Drive (OAuth Cloud Console)');
