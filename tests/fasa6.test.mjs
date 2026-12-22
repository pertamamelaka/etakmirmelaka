// Ujian integrasi Fasa 6: Aduan (akses ikut role, sulit, audit).
import { assert, ok, done, sql, seedUsers, loginAll, PDF_B64 } from './lib.mjs';

seedUsers();
const S = await loginAll();
let r;
console.log('Fasa 6: Hantar aduan (6.1)');
r = await S.bendahari.post('/api/complaints', { tajuk: 'Aduan bendahari', butiran: 'Bendahari cuba hantar aduan' }); assert.equal(r.status, 403); ok('bendahari tidak boleh hantar aduan (403)');
r = await S.guru.post('/api/complaints', { tajuk: 'abc', butiran: 'pendek' }); assert.equal(r.status, 400); assert.ok(r.data.ralat.tajuk && r.data.ralat.butiran); ok('validasi tajuk dan butiran');
r = await S.guru.post('/api/complaints', { tajuk: 'Masalah kemudahan surau', butiran: 'Butiran aduan sulit tentang kemudahan.', terhadap_member_id: '22222222-2222-4222-8222-222222222222', lampiran: { nama_asal: 'bukti.pdf', data_base64: PDF_B64 } });
assert.equal(r.status, 201); assert.match(r.data.no_aduan, /^AD-\d{4}-\d{4}$/); const a1 = r.data.id; ok(`guru hantar aduan + lampiran: ${r.data.no_aduan}`);
assert.equal(sql(`SELECT terhadap_member_id FROM complaints WHERE id='${a1}'`)[0].terhadap_member_id, null); ok('guru tidak boleh menetapkan guru yang diadu (medan diabaikan)');
r = await S.su.post('/api/complaints', { tajuk: 'Aduan oleh setiausaha', butiran: 'Aduan dibuat bagi pihak guru.', terhadap_member_id: '22222222-2222-4222-8222-222222222222' }); assert.equal(r.status, 201); ok('SU hantar aduan dengan guru berkaitan');

console.log('Fasa 6: Akses (6.2)');
r = await S.bendahari.get('/api/complaints'); assert.equal(r.status, 403); r = await S.bendahari.get('/api/complaints/' + a1); assert.equal(r.status, 403); ok('bendahari ditolak di API (senarai dan butiran)');
r = await S.guru2.get('/api/complaints/' + a1); assert.equal(r.status, 404); r = await S.guru2.get('/api/complaints'); assert.ok(!r.data.items.some((c) => c.id === a1)); ok('guru lain tidak nampak aduan ini (404)');
for (const k of ['admin', 'ydp', 'su']) { r = await S[k].get('/api/complaints'); assert.ok(r.data.items.some((c) => c.id === a1), k); }
ok('YDP, SU, Admin nampak semua aduan');
r = await S.ydp.put('/api/complaints/' + a1, { status: 'Dalam Semakan', catatan_dalaman: 'Nota sulit: siasat dengan pihak sekolah' }); assert.equal(r.status, 200); ok('YDP tukar status + catatan dalaman');
r = await S.guru.put('/api/complaints/' + a1, { status: 'Selesai' }); assert.equal(r.status, 403); ok('guru tidak boleh tukar status');
r = await S.guru.get('/api/complaints/' + a1); assert.equal(r.data.aduan.status, 'Dalam Semakan'); assert.ok(!('catatan_dalaman' in r.data.aduan) && !('pengadu' in r.data.aduan)); ok('guru nampak status aduan sendiri, tanpa catatan dalaman');
const fid = r.data.lampiran[0].id;
r = await S.guru.get('/api/files/' + fid); assert.equal(r.status, 200); r = await S.su.get('/api/files/' + fid); assert.equal(r.status, 200);
r = await S.guru2.get('/api/files/' + fid); assert.equal(r.status, 404); r = await S.bendahari.get('/api/files/' + fid); assert.equal(r.status, 404); ok('lampiran: pengadu + YDP/SU/Admin sahaja; guru lain dan bendahari 404');

console.log('Fasa 6: Audit (6.3)');
const before = sql(`SELECT COUNT(*) AS n FROM audit_log WHERE tindakan='LIHAT_ADUAN' AND entiti_id='${a1}'`)[0].n;
await S.admin.get('/api/complaints/' + a1); await S.su.get('/api/complaints/' + a1);
assert.equal(sql(`SELECT COUNT(*) AS n FROM audit_log WHERE tindakan='LIHAT_ADUAN' AND entiti_id='${a1}'`)[0].n, before + 2); ok('setiap kali aduan dibuka oleh pengurusan direkod (LIHAT_ADUAN)');
await S.guru.get('/api/complaints/' + a1); assert.equal(sql(`SELECT COUNT(*) AS n FROM audit_log WHERE tindakan='LIHAT_ADUAN' AND entiti_id='${a1}'`)[0].n, before + 2); ok('pengadu membuka aduan sendiri tidak diaudit sebagai LIHAT_ADUAN');
done('Fasa 6');
