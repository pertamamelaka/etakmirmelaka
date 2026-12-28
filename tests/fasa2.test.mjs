// Ujian integrasi Fasa 2: pangkalan data guru, akses ikut role, import, gambar, sync yuran.
import { assert, ok, done, sql, Client, seedUsers, loginAll, U, png1x1 } from './lib.mjs';

seedUsers();
const S = await loginAll();
const Y = new Date(Date.now() + 8 * 3600e3).getUTCFullYear();
let r;

console.log('Fasa 2: Senarai & akses (2.1)');
for (const k of ['admin', 'ydp', 'su', 'bendahari']) { r = await S[k].get('/api/members'); assert.equal(r.status, 200, k); }
ok('admin, YDP, SU, Bendahari boleh lihat senarai guru');
r = await S.guru.get('/api/members'); assert.equal(r.status, 403); ok('guru tidak boleh lihat senarai guru (403)');
r = await S.anon.get('/api/members'); assert.equal(r.status, 401); ok('tanpa sesi: 401');
r = await S.guru.get('/api/members/' + U.guru2.member); assert.equal(r.status, 403); ok('guru buka profil guru lain (IDOR): 403');
r = await S.guru.get('/api/members/' + U.guru.member); assert.equal(r.status, 200); assert.equal(r.data.member.ic_no, U.guru.ic); assert.ok('no_telefon' in r.data.member); assert.ok(!('catatan' in r.data.member));
ok('guru lihat profil sendiri: IC penuh + hubungan, tiada catatan dalaman');
r = await S.bendahari.get('/api/members/' + U.guru.member); assert.equal(r.data.member.ic_no, U.guru.ic); assert.ok(!('no_telefon' in r.data.member)); assert.ok(!('waris_nama' in r.data.member));
ok('bendahari: IC penuh, tiada telefon/waris (PDPA)');
r = await S.su.get('/api/members/' + U.guru.member); assert.ok('no_telefon' in r.data.member && 'catatan' in r.data.member); assert.equal(r.data.boleh_edit, true);
r = await S.ydp.get('/api/members/' + U.guru.member); assert.equal(r.data.boleh_edit, false); ok('SU nampak hubungan + boleh edit; YDP baca sahaja');

console.log('Fasa 2: Tambah & edit (2.2)');
sql(`UPDATE fee_rates SET kadar_tahunan_sen = 6000, kadar_bulanan_sen = 500, aktif = 1 WHERE tahun = ${Y}`);
const baru = { nama: '  =hyperlink("x")  zainal bin ujian', ic_no: '850505-04-5005', daerah_id: 2, no_telefon: '012-345 6789', email: 'Zainal@Contoh.MY', tarikh_mula_yuran: `${Y}-03-01`, alamat: 'No 1, Jalan Ujian, 75450 Ayer Keroh, Melaka', sekolah: 'SK Ujian' };
r = await S.bendahari.post('/api/members', baru); assert.equal(r.status, 403); ok('bendahari tidak boleh tambah guru (403)');
r = await S.su.post('/api/members', { ...baru, ic_no: '12345', email: 'bukan-email', no_telefon: '999' }); assert.equal(r.status, 400);
assert.ok(r.data.ralat.ic_no && r.data.ralat.email && r.data.ralat.no_telefon); ok('validasi: IC, email, telefon salah dipulangkan per medan');
r = await S.su.post('/api/members', baru); assert.equal(r.status, 201, JSON.stringify(r.data)); const zid = r.data.id;
const [z] = sql(`SELECT * FROM members WHERE id='${zid}'`);
assert.equal(z.nama, 'HYPERLINK("X") ZAINAL BIN UJIAN'); assert.equal(z.ic_no, '850505045005'); assert.equal(z.no_telefon, '0123456789'); assert.equal(z.email, 'zainal@contoh.my');
ok('SU tambah guru: nama huruf besar, awalan formula dibuang, IC/telefon/email dinormalkan');
r = await S.su.post('/api/members', { ...baru, nama: 'Pendua' }); assert.equal(r.status, 400); assert.ok(r.data.ralat.ic_no); ok('IC pendua ditolak');
let dues = sql(`SELECT bulan, status FROM fee_dues WHERE member_id='${zid}' AND tahun=${Y} ORDER BY bulan`);
assert.equal(dues.length, 10); assert.equal(dues[0].bulan, 3); ok('guru baharu: jadual yuran tahun aktif dijana dari bulan mula yuran (Mac-Dis = 10 bulan)');

r = await S.admin.put('/api/members/' + zid, { status: 'Berhenti' }); assert.equal(r.status, 400); assert.ok(r.data.ralat.tarikh_status); ok('status bukan Aktif tanpa tarikh status ditolak');
r = await S.admin.put('/api/members/' + zid, { status: 'Berhenti', tarikh_status: `${Y}-06-15` }); assert.equal(r.status, 200);
dues = sql(`SELECT status, COUNT(*) AS n FROM fee_dues WHERE member_id='${zid}' GROUP BY status ORDER BY status`);
assert.deepEqual(dues.map((d) => [d.status, d.n]), [['Belum Bayar', 4], ['Dikecualikan', 6]]); ok('status Berhenti 15/06: Jul-Dis dikecualikan automatik, Mac-Jun kekal');
r = await S.admin.put('/api/members/' + zid, { status: 'Aktif' }); assert.equal(r.status, 200);
dues = sql(`SELECT COUNT(*) AS n FROM fee_dues WHERE member_id='${zid}' AND status='Belum Bayar'`); assert.equal(dues[0].n, 10); ok('kembali Aktif: pengecualian AUTO dipulihkan');
r = await S.admin.put('/api/members/' + zid, { tarikh_mula_yuran: `${Y}-01-01` }); dues = sql(`SELECT COUNT(*) AS n FROM fee_dues WHERE member_id='${zid}'`); assert.equal(dues[0].n, 12); ok('ubah tarikh mula yuran ke Januari: bulan Jan-Feb dijana');

r = await S.admin.put('/api/members/' + U.guru2.member, { nama: 'Siti Binti Ujian Baharu' }); assert.equal(r.status, 200);
const [usiti] = sql(`SELECT nama_paparan FROM users WHERE member_id='${U.guru2.member}'`); assert.equal(usiti.nama_paparan, 'SITI BINTI UJIAN BAHARU'); ok('ubah nama guru: nama paparan akaun diselaraskan');
r = await S.guru.put('/api/members/' + U.guru.member, { no_telefon: '0191234567', email: 'ahmad@contoh.my', nama: 'NAMA PALSU', status: 'Berhenti' }); assert.equal(r.status, 200);
const [ah] = sql(`SELECT nama, status, no_telefon FROM members WHERE id='${U.guru.member}'`);
assert.equal(ah.nama, U.guru.nama); assert.equal(ah.status, 'Aktif'); assert.equal(ah.no_telefon, '0191234567'); ok('guru kemas kini telefon/email sendiri; medan lain diabaikan');
r = await S.guru.put('/api/members/' + U.guru2.member, { no_telefon: '0191234567' }); assert.equal(r.status, 403); ok('guru edit profil guru lain: 403');

console.log('Fasa 2: Carian');
r = await S.admin.get('/api/members?q=8505'); assert.equal(r.data.total, 1); ok('cari ikut awalan IC');
r = await S.admin.get('/api/members?q=zainal'); assert.equal(r.data.total, 1); ok('cari ikut nama (tidak sensitif huruf)');
r = await S.admin.get('/api/members?q=%25'); assert.equal(r.data.total, 0); ok('aksara wildcard % di-escape dalam LIKE');
r = await S.admin.get('/api/members?daerah_id=2&status=Aktif'); assert.ok(r.data.items.every((m) => m.daerah_id === 2 && m.status === 'Aktif')); ok('tapis daerah + status');

console.log('Fasa 2: Import (2.3)');
const rows = [
  { baris: 2, nama: 'Guru Import Satu', ic: '760101045101', daerah: 'Melaka Tengah' },
  { baris: 3, nama: 'Guru Import Dua', ic: '760101045102', daerah: 'alor gajah' },
  { baris: 4, nama: '@SUM(A1:A2)', ic: '760101045103', daerah: 'JASIN' },
  { baris: 5, nama: 'IC Salah', ic: '7601', daerah: 'Jasin' },
  { baris: 6, nama: 'Daerah Salah', ic: '760101045105', daerah: 'Muar' },
  { baris: 7, nama: 'Pendua Fail', ic: '760101045101', daerah: 'Jasin' },
  { baris: 8, nama: 'Sudah Wujud', ic: U.guru.ic, daerah: 'Jasin' },
];
r = await S.bendahari.post('/api/members/import', { rows, dry_run: true }); assert.equal(r.status, 403); ok('bendahari tidak boleh import (403)');
r = await S.su.post('/api/members/import', { rows: Array.from({ length: 101 }, (_, i) => rows[0]), dry_run: true }); assert.equal(r.status, 400); ok('lebih 100 baris setiap permintaan ditolak (had D1)');
r = await S.su.post('/api/members/import', { rows, dry_run: true }); assert.equal(r.status, 200);
assert.equal(r.data.sah, 3); assert.deepEqual(r.data.ralat.map((e) => e.baris), [5, 6, 7, 8]); assert.ok(!JSON.stringify(r.data.ralat).includes(U.guru.ic));
ok('semak: 3 sah, 4 ralat (IC, daerah, pendua fail, wujud) dengan nombor baris; IC bertopeng');
const before = sql('SELECT COUNT(*) AS n FROM members')[0].n;
assert.equal(sql("SELECT COUNT(*) AS n FROM members WHERE nama LIKE 'GURU IMPORT%'")[0].n, 0); ok('dry run tidak menyimpan apa-apa');
r = await S.su.post('/api/members/import', { rows: rows.slice(0, 4), nama_fail: 'guru.xlsx' }); const bid = r.data.batch_id; assert.equal(r.data.berjaya, 3);
r = await S.su.post('/api/members/import', { rows: rows.slice(4), batch_id: bid, nama_fail: 'guru.xlsx', selesai: true }); assert.equal(r.data.berjaya, 0);
assert.deepEqual(r.data.kumulatif, { bil_baris: 7, bil_berjaya: 3, bil_ralat: 4 }); ok('import 2 kelompok: kumulatif 7 baris, 3 berjaya, 4 ralat');
assert.equal(sql('SELECT COUNT(*) AS n FROM members')[0].n, before + 3);
const [f] = sql("SELECT nama FROM members WHERE ic_no='760101045103'"); assert.equal(f.nama, 'SUM(A1:A2)'); ok('formula Excel dineutralkan semasa import');
r = await S.admin.post('/api/members/import', { rows: rows.slice(0, 1), batch_id: bid }); assert.equal(r.status, 400); ok('batch_id milik pengguna lain ditolak');
r = await S.su.get('/api/import-batches?jenis=guru'); assert.equal(r.data.items[0].bil_berjaya, 3); ok('sejarah import direkod (import_batches)');

console.log('Fasa 2: Gambar (2.2)');
const png = png1x1();
r = await S.guru.post('/api/files', { jenis: 'gambar', kaitan_id: U.guru.member, data_base64: png }); assert.equal(r.status, 201); const g1 = r.data.file.id;
let [gm] = sql(`SELECT gambar_file_id FROM members WHERE id='${U.guru.member}'`); assert.equal(gm.gambar_file_id, g1); ok('muat naik gambar dipautkan ke profil');
r = await S.guru.post('/api/files', { jenis: 'gambar', kaitan_id: U.guru.member, data_base64: png }); const g2 = r.data.file.id;
[gm] = sql(`SELECT gambar_file_id FROM members WHERE id='${U.guru.member}'`); assert.equal(gm.gambar_file_id, g2);
assert.equal(sql(`SELECT COUNT(*) AS n FROM files WHERE id='${g1}'`)[0].n, 0); ok('tukar gambar: fail lama diarkib di Drive dan rekodnya dibuang');

console.log('Fasa 2: Audit');
const acts = Object.fromEntries(sql("SELECT tindakan, COUNT(*) AS n FROM audit_log WHERE tindakan IN ('TAMBAH_GURU','UBAH_GURU','UBAH_PROFIL_SENDIRI','IMPORT_GURU') GROUP BY tindakan").map((a) => [a.tindakan, a.n]));
assert.ok(acts.TAMBAH_GURU && acts.UBAH_GURU && acts.UBAH_PROFIL_SENDIRI && acts.IMPORT_GURU); ok('audit: TAMBAH_GURU, UBAH_GURU, UBAH_PROFIL_SENDIRI, IMPORT_GURU');
assert.equal(sql("SELECT COUNT(*) AS n FROM audit_log WHERE ringkasan LIKE '%850505045005%'")[0].n, 0); ok('audit tanpa IC penuh');

done('Fasa 2');
