// Borang maklumat ahli: borang awam, kelulusan Admin/SU, jemputan emel, medan wajib guru baharu.
import { assert, ok, done, sql, seedUsers, loginAll, Client, U, PW } from './lib.mjs';
import { bandingNama } from '../src/lib/nama.js';
import { normAlamat } from '../src/lib/util.js';

const MAIL = `http://127.0.0.1:${process.env.MOCK_EMAIL_PORT || 8792}`;
const outbox = async () => (await fetch(MAIL + '/_outbox')).json();
seedUsers(); const S = await loginAll(); const anon = new Client(); let r;
const bersih = () => sql("DELETE FROM login_attempts; DELETE FROM borang_ahli; DELETE FROM settings WHERE kunci LIKE 'borang_ahli_%'");
bersih(); await fetch(MAIL + '/_reset', { method: 'POST' });

console.log('Borang: unit');
for (const [a, b, h] of [['Mohd Ali bin Abu', 'MUHAMMAD ALI ABU', 'sama'], ["Nor Aini Bt. Sa'ad", 'NUR AINI BINTI SAAD', 'sama'], ['Hj. Ahmad bin Ujian', 'AHMAD BIN UJIAN', 'sama'], ['SITI AMINAH', 'SITI AMINAH BINTI OMAR', 'hampir'], ['ALI BIN ABU', 'SITI BINTI OMAR', 'lain'], ['bin', 'ALI', 'lain'], ['MUTHU A/L RAJU', 'MUTHU AL RAJU', 'sama']]) assert.equal(bandingNama(a, b), h, `${a} ~ ${b}`);
ok('banding nama: ejaan Mohd/Nor, bin/binti, gelaran dan tanda baca');
assert.equal(normAlamat('No 5\n Jalan Mawar,\n\n75450  Melaka ').value, 'No 5, Jalan Mawar, 75450 Melaka'); assert.ok(normAlamat('No 5 Jalan Mawar Melaka').error); assert.ok(normAlamat('x'.repeat(290) + ' 75450 Melaka').error); assert.equal(normAlamat('').value, null); assert.ok(!normAlamat('=HYPERLINK("a") 75450 Melaka').value.startsWith('='));
ok('alamat: baris disatukan, poskod wajib, had panjang, formula dibuang');

console.log('Borang: suis dan pautan');
const AL = 'No 12, Jalan Ujian 3, Taman Contoh, 75450 Ayer Keroh, Melaka';
const bebas = sql("SELECT id, ic_no, nama FROM members WHERE status='Aktif' AND id NOT IN (SELECT member_id FROM users WHERE member_id IS NOT NULL) AND ic_no NOT IN (SELECT ic_no FROM users WHERE ic_no IS NOT NULL) ORDER BY id LIMIT 8");
assert.ok(bebas.length >= 5); const [A, B, C, D] = bebas;
sql(`UPDATE members SET email=NULL, no_telefon=NULL, alamat=NULL WHERE id IN (${bebas.map((x) => `'${x.id}'`).join(',')}); DELETE FROM activation_codes WHERE member_id IN (${bebas.map((x) => `'${x.id}'`).join(',')})`);
const asas = (m, n, lain = {}) => ({ kod: K, ic: m.ic_no, nama: m.nama, email: `b${n}@contoh.my`, no_telefon: `01311110${n}0`, alamat: AL, setuju: true, ...lain });
let K = 'x';
r = await anon.post('/api/public/borang-ahli/semak', { kod: '' }); assert.deepEqual([r.status, r.data.buka], [200, false]);
r = await anon.post('/api/public/borang-ahli', asas(A, 1)); assert.equal(r.status, 403); assert.equal(sql('SELECT COUNT(*) AS n FROM borang_ahli')[0].n, 0); ok('tertutup secara lalai; hantar ditolak');
for (const [k, st] of [['guru', 403], ['bendahari', 403], ['ydp', 403], ['anon', 401]]) {
  assert.equal((await S[k].get('/api/borang-ahli')).status, st, k); assert.equal((await S[k].put('/api/borang-ahli/tetapan', { buka: true })).status, st, k);
  assert.equal((await S[k].post('/api/borang-ahli/lulus', { ids: ['x'] })).status, st, k); assert.equal((await S[k].post('/api/borang-ahli/00000000-0000-4000-8000-000000000000/tolak', {})).status, st, k);
}
ok('urus borang: Admin dan Setiausaha sahaja (guru, bendahari, YDP 403; tanpa sesi 401)');
r = await S.su.put('/api/borang-ahli/tetapan', { buka: true, tamat: '2020-01-01' }); assert.equal(r.status, 400);
r = await S.su.put('/api/borang-ahli/tetapan', { buka: true, tamat: '2099-12-31' }); assert.equal(r.status, 200);
r = await S.su.get('/api/borang-ahli'); K = r.data.tetapan.kod; assert.equal(K.length, 10); assert.equal(r.data.tetapan.buka, true); assert.match(r.headers.get('cache-control') || '', /no-store/);
r = await anon.post('/api/public/borang-ahli/semak', { kod: K }); assert.deepEqual([r.data.buka, r.data.tamat], [true, '2099-12-31']); assert.deepEqual(Object.keys(r.data).sort(), ['buka', 'ok', 'tamat']);
r = await anon.post('/api/public/borang-ahli/semak', { kod: K + 'x' }); assert.equal(r.data.buka, false);
r = await anon.post('/api/public/borang-ahli', asas(A, 1, { kod: 'SALAH' })); assert.equal(r.status, 403); ok('buka dengan tarikh tutup; hanya kod pautan yang betul diterima');
sql("UPDATE settings SET nilai='2020-01-01' WHERE kunci='borang_ahli_tamat'"); r = await anon.post('/api/public/borang-ahli', asas(A, 1)); assert.equal(r.status, 403); sql("UPDATE settings SET nilai='' WHERE kunci='borang_ahli_tamat'"); ok('selepas tarikh tutup: ditolak sendiri');

console.log('Borang: hantar');
r = await anon.post('/api/public/borang-ahli', { kod: K, ic: '123', nama: 'A', email: 'x', no_telefon: '99', alamat: 'Melaka' }); assert.equal(r.status, 400); assert.deepEqual(Object.keys(r.data.ralat).sort(), ['alamat', 'email', 'ic', 'nama', 'no_telefon', 'setuju']);
r = await anon.post('/api/public/borang-ahli', asas(A, 1, { email: '' })); assert.equal(r.status, 400); assert.ok(r.data.ralat.email); ok('validasi setiap medan; emel wajib kecuali ditanda tiada');
const sebelum = JSON.stringify(sql('SELECT * FROM members ORDER BY id'));
const r1 = await anon.post('/api/public/borang-ahli', asas(A, 1)); const TIADA = { ic_no: '990101045999', nama: 'ORANG TIADA REKOD' }; const r2 = await anon.post('/api/public/borang-ahli', asas(TIADA, 2));
assert.equal(r1.status, 200); assert.equal(r1.text ?? JSON.stringify(r1.data), r2.text ?? JSON.stringify(r2.data)); assert.equal(r2.status, 200); assert.match(r1.headers.get('cache-control') || '', /no-store/);
const r3 = await anon.post('/api/public/borang-ahli', asas(A, 1)); assert.deepEqual(r3.data, r1.data); ok('respons sama tepat: IC wujud, IC tiada, hantar kali kedua');
assert.equal(JSON.stringify(sql('SELECT * FROM members ORDER BY id')), sebelum); assert.equal((await outbox()).length, 0); ok('tiada rekod ahli berubah dan tiada emel dihantar sebelum diluluskan');
assert.equal(sql(`SELECT COUNT(*) AS n FROM audit_log WHERE tindakan='BORANG_DIHANTAR' AND ringkasan LIKE '%${A.ic_no}%'`)[0].n, 0); ok('audit: IC bertopeng');
await anon.post('/api/public/borang-ahli', asas(B, 3, { nama: 'NAMA LANGSUNG BERLAINAN' })); await anon.post('/api/public/borang-ahli', asas(C, 4, { email: '', tiada_emel: true, no_telefon: '+60 13-111 1040' }));
await anon.post('/api/public/borang-ahli', asas(D, 5)); await anon.post('/api/public/borang-ahli', asas({ ic_no: U.guru.ic, nama: U.guru.nama }, 6, { email: 'penceroboh@contoh.my' }));

console.log('Borang: semak');
r = await S.su.get('/api/borang-ahli'); const cari = (ic) => r.data.items.filter((x) => x.ic_no === ic); const am = (ic) => cari(ic)[0].amaran.join(' | ');
assert.equal(r.data.items.length, 7); assert.match(am(A.ic_no), /2 borang/); assert.match(am(TIADA.ic_no), /tiada dalam Senarai Guru/); assert.equal(cari(TIADA.ic_no)[0].ahli, null);
assert.match(am(B.ic_no), /TIDAK sepadan/); assert.deepEqual(cari(C.ic_no)[0].amaran, []); assert.equal(cari(C.ic_no)[0].no_telefon, '0131111040'); assert.deepEqual(cari(D.ic_no)[0].amaran, []); assert.match(am(U.guru.ic), /sudah ada akaun/); ok('amaran: pendua, tiada rekod, nama lain, sudah ada akaun; yang sepadan bersih');
const km = (id) => r.data.kemajuan.find((x) => x.id === id).borang; assert.equal(km(A.id), 'Menunggu semakan'); assert.equal(km(bebas[4].id), 'Belum isi'); ok('kemajuan setiap ahli aktif');
const id = (ic) => cari(ic)[0].id; const [iA, iB, iC, iD, iG, iT] = [A.ic_no, B.ic_no, C.ic_no, D.ic_no, U.guru.ic, TIADA.ic_no].map(id);

console.log('Borang: lulus dan tolak');
assert.equal((await S.su.post('/api/borang-ahli/lulus', { ids: ['1', '2', '3', '4'] })).status, 400);
r = await S.su.post('/api/borang-ahli/lulus', { ids: [iB, iC, iD] }); assert.deepEqual([r.data.diluluskan, r.data.dijemput, r.data.perlu_kod, r.data.dilangkau.length], [2, 1, 1, 1]); assert.match(r.data.dilangkau[0].sebab, /amaran/);
let m = sql(`SELECT email, no_telefon, alamat FROM members WHERE id='${D.id}'`)[0]; assert.deepEqual({ ...m }, { email: 'b5@contoh.my', no_telefon: '0131111050', alamat: AL });
let box = await outbox(); assert.equal(box.length, 1); assert.ok(JSON.stringify(box[0].to).includes('b5@contoh.my')); ok('SU lulus pukal: rekod dikemas kini, jemputan dihantar; ada amaran dilangkau; tiada emel perlu kod');
assert.deepEqual({ ...sql(`SELECT status, email, no_telefon, alamat FROM borang_ahli WHERE id='${iD}'`)[0] }, { status: 'Diluluskan', email: null, no_telefon: null, alamat: null }); ok('salinan maklumat dalam borang dibuang selepas diproses');
r = await S.su.post('/api/borang-ahli/lulus', { ids: [iD] }); assert.equal(r.data.diluluskan, 0); assert.equal((await outbox()).length, 1); ok('lulus kali kedua: tiada kesan');
const emelGuru = sql(`SELECT email FROM members WHERE id='${U.guru.member}'`)[0].email;
r = await S.admin.post('/api/borang-ahli/lulus', { ids: [iG], sahkan: true }); assert.deepEqual([r.data.diluluskan, r.data.dijemput], [1, 0]); m = sql(`SELECT email, alamat FROM members WHERE id='${U.guru.member}'`)[0]; assert.equal(m.email, emelGuru); assert.equal(m.alamat, AL); assert.equal((await outbox()).length, 1); ok('ahli yang ada akaun: emel TIDAK ditukar walau disahkan (elak ambil alih akaun)');
r = await S.admin.post('/api/borang-ahli/lulus', { ids: [iT], sahkan: true }); assert.equal(r.data.diluluskan, 0); assert.match(r.data.dilangkau[0].sebab, /tiada dalam/); ok('IC tiada rekod: tidak boleh diluluskan');
r = await S.admin.post('/api/borang-ahli/lulus', { ids: [iA], sahkan: true }); assert.equal(r.data.dijemput, 1); assert.deepEqual(sql(`SELECT status FROM borang_ahli WHERE ic_no='${A.ic_no}' ORDER BY status`).map((x) => x.status), ['Diluluskan', 'Ditolak']); ok('borang pendua yang lain ditutup sekali');
r = await S.su.post(`/api/borang-ahli/${iB}/tolak`, {}); assert.equal(r.status, 200); r = await S.su.post(`/api/borang-ahli/${iB}/tolak`, {}); assert.equal(r.status, 404); assert.equal(sql(`SELECT email FROM members WHERE id='${B.id}'`)[0].email, null); ok('tolak: rekod kekal, kali kedua 404');
box = await outbox(); const token = box.map((x) => (JSON.stringify(x.to).includes('b1@contoh.my') ? /t=([\w-]+)/.exec(x.text)[1] : null)).find(Boolean);
r = await new Client().post('/api/auth/pautan', { token, kata_laluan: 'Kata Laluan 789 Baharu' }); assert.equal(r.status, 200, JSON.stringify(r.data)); r = await S.su.get('/api/borang-ahli'); assert.equal(r.data.kemajuan.find((x) => x.id === A.id).ada_akaun, true); assert.equal(r.data.kemajuan.find((x) => x.id === A.id).borang, 'Selesai'); ok('hujung ke hujung: ahli aktifkan akaun melalui pautan emel');
sql(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE member_id='${A.id}'); UPDATE consents SET user_id=user_id; DELETE FROM users WHERE member_id='${A.id}' AND id NOT IN (SELECT user_id FROM audit_log WHERE user_id IS NOT NULL)`);

console.log('Borang: had dan pautan baharu');
sql('DELETE FROM login_attempts'); for (let i = 0; i < 5; i++) assert.equal((await anon.post('/api/public/borang-ahli', asas(bebas[4], 7))).status, 200); r = await anon.post('/api/public/borang-ahli', asas(bebas[4], 7)); assert.equal(r.status, 409); ok('maksimum 5 borang menunggu bagi satu IC');
sql('DELETE FROM login_attempts'); for (let i = 0; i < 60; i++) r = await anon.post('/api/public/borang-ahli', asas({ ic_no: String(910101040000 + i), nama: 'AHLI WIFI SAMA' }, 8)); assert.equal(r.status, 200); ok('60 ahli dari WiFi yang sama: tidak disekat');
await S.admin.put('/api/borang-ahli/tetapan', { buka: true, pautan_baharu: true }); r = await anon.post('/api/public/borang-ahli/semak', { kod: K }); assert.equal(r.data.buka, false); await S.admin.put('/api/borang-ahli/tetapan', { buka: false }); ok('tukar pautan: pautan lama mati');
for (const n of ['abc', 'Guru Takmir', 'guru_takmir', '-gurutakmir', 'a'.repeat(31), '../../x1']) assert.equal((await S.admin.put('/api/borang-ahli/tetapan', { buka: true, nama_pautan: n })).status, 400, n);
r = await S.su.put('/api/borang-ahli/tetapan', { buka: true, nama_pautan: 'GuruTakmir' }); assert.equal(r.status, 200); K = (await S.su.get('/api/borang-ahli')).data.tetapan.kod; assert.equal(K, 'gurutakmir'); for (const k of ['gurutakmir', 'GuruTakmir']) assert.equal((await anon.post('/api/public/borang-ahli/semak', { kod: k })).data.buka, true); ok('nama pautan sendiri: format disemak, huruf besar atau kecil sama');
const nB = sql('SELECT COUNT(*) AS n FROM borang_ahli')[0].n; r = await anon.post('/api/public/borang-ahli', asas(D, 5, { semak: true })); assert.deepEqual([r.status, r.data.semak], [200, true]); assert.equal(sql('SELECT COUNT(*) AS n FROM borang_ahli')[0].n, nB); r = await anon.post('/api/public/borang-ahli', asas(D, 5, { semak: true, email: 'x' })); assert.equal(r.status, 400); await S.admin.put('/api/borang-ahli/tetapan', { buka: false }); ok('semakan sebelum hantar: medan disahkan tanpa menyimpan');
r = await S.guru.get('/api/config'); assert.ok(!JSON.stringify(r.data).includes('borang')); ok('kod pautan tidak bocor dalam /api/config');

console.log('Alamat dan medan wajib guru baharu');
for (const [k, ada] of [['admin', true], ['su', true], ['guru', true], ['ydp', false], ['bendahari', false]]) { r = await S[k].get('/api/members/' + U.guru.member); assert.equal('alamat' in r.data.member, ada, k); }
r = await S.ydp.get('/api/members'); assert.ok(r.data.items.length > 3 && r.data.items.every((i) => i.id === U.ydp.member || !('alamat' in i))); ok('alamat: Admin, SU dan ahli sendiri sahaja');
const G = { nama: 'GURU BORANG UJIAN', ic_no: '900101045321', daerah_id: 1, tarikh_mula_yuran: '2026-01-01' };
r = await S.su.post('/api/members', G); assert.equal(r.status, 400); assert.deepEqual(Object.keys(r.data.ralat).sort(), ['alamat', 'email', 'no_telefon']);
r = await S.su.post('/api/members', { ...G, no_telefon: '0131112222', alamat: AL, tiada_emel: true }); assert.equal(r.status, 201, JSON.stringify(r.data)); ok('guru baharu: telefon, alamat, emel wajib; "Tiada emel" dibenarkan');
r = await S.guru.put('/api/members/' + U.guru.member, { no_telefon: '0191234567', email: 'ahmad@contoh.my', alamat: 'pendek' }); assert.equal(r.status, 400); r = await S.guru.put('/api/members/' + U.guru.member, { no_telefon: '0191234567', email: 'ahmad@contoh.my', alamat: AL + ' Baru' }); assert.equal(r.status, 200); r = await S.guru.put('/api/members/' + U.guru.member, { no_telefon: '0191234567', email: 'ahmad@contoh.my' }); assert.equal(sql(`SELECT alamat FROM members WHERE id='${U.guru.member}'`)[0].alamat, AL + ' Baru'); ok('ahli kemas kini alamat sendiri; klien lama tanpa medan alamat tidak memadam');
sql("UPDATE members SET no_telefon=NULL, email=NULL, alamat=NULL WHERE ic_no='900101045321'"); r = await S.su.get('/api/members/' + sql("SELECT id FROM members WHERE ic_no='900101045321'")[0].id); const x = r.data.member; assert.equal(x.belum_lengkap, true); r = await S.su.put('/api/members/' + x.id, { ...x, sekolah: 'SK LAMA' }); assert.equal(r.status, 200, JSON.stringify(r.data)); ok('rekod lama yang belum lengkap masih boleh disunting');
r = await S.admin.post('/api/members/import', { rows: [{ nama: 'IMPORT ALAMAT', ic: '900101045654', daerah: 'JASIN', alamat: AL }], selesai: true }); assert.equal(r.data.berjaya, 1, JSON.stringify(r.data)); assert.equal(sql("SELECT alamat FROM members WHERE ic_no='900101045654'")[0].alamat, AL); ok('import guru: lajur Alamat pilihan');
bersih();
done('Borang maklumat ahli');
