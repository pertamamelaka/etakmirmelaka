// Ujian integrasi Fasa 4: bayaran manual + slip, kelulusan bendahari, resit, pengasingan tugas, serentak.
import { assert, ok, done, sql, seedUsers, loginAll, U, png1x1, PDF_B64 } from './lib.mjs';

seedUsers();
const S = await loginAll();
const Y0 = 2025;
for (const y of [2023, Y0]) { await S.admin.put(`/api/fee-rates/${y}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 500 }); await S.admin.post(`/api/fee-rates/${y}/jana`, {}); }
const mids = `'${U.guru.member}','${U.guru2.member}','${U.bendahari.member}'`;
sql(`DELETE FROM receipts WHERE payment_id IN (SELECT id FROM payments WHERE member_id IN (${mids}));
     UPDATE fee_dues SET status='Belum Bayar', dibayar_sen=0, payment_id=NULL, cara_bayar=NULL, tarikh_bayar=NULL, catatan=NULL WHERE member_id IN (${mids});
     DELETE FROM payment_items WHERE payment_id IN (SELECT id FROM payments WHERE member_id IN (${mids}));
     DELETE FROM payments WHERE member_id IN (${mids});`);
const dues = (m, y, months) => sql(`SELECT id FROM fee_dues WHERE member_id='${m}' AND tahun=${y} AND bulan IN (${months.join(',')}) ORDER BY bulan`).map((x) => x.id);
const slip = { nama_asal: 'slip.png', data_base64: png1x1() };
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
let r;

console.log('Fasa 4: Hantar slip (4.1)');
const d123 = dues(U.guru.member, Y0, [1, 2, 3]);
r = await S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: d123, tarikh_bayar: '2099-01-01', slip }); assert.equal(r.status, 400); ok('tarikh bayar akan datang ditolak');
r = await S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: d123, tarikh_bayar: today }); assert.equal(r.status, 400); ok('tanpa slip ditolak');
r = await S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: d123, tarikh_bayar: today, slip: { nama_asal: 'x.exe', data_base64: Buffer.from('MZ fake exe').toString('base64') } }); assert.equal(r.status, 415); ok('fail bukan gambar/PDF (magic bytes) ditolak 415');
const files0 = sql("SELECT COUNT(*) AS n FROM files WHERE jenis='slip'")[0].n;
r = await S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: d123, tarikh_bayar: today, catatan: '=cmd|x', slip, jumlah_sen: 1 });
assert.equal(r.status, 201, JSON.stringify(r.data)); const p1 = r.data.id; assert.match(r.data.rujukan, /^PY-\d{4}-\d{6}$/); assert.equal(r.data.jumlah_sen, 1500);
ok('guru hantar slip 3 bulan: 201, rujukan PY-YYYY-NNNNNN, jumlah dikira server (RM15)');
let st = sql(`SELECT status, payment_id FROM fee_dues WHERE id IN ('${d123.join("','")}')`); assert.ok(st.every((x) => x.status === 'Menunggu Pengesahan' && x.payment_id === p1));
const [pp] = sql(`SELECT status, slip_file_id, catatan_guru FROM payments WHERE id='${p1}'`); assert.equal(pp.status, 'Menunggu Kelulusan'); assert.equal(pp.catatan_guru, 'cmd|x');
ok('bulan -> Menunggu Pengesahan, bayaran -> Menunggu Kelulusan, slip dipautkan, formula dineutralkan');
r = await S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: d123, tarikh_bayar: today, slip }); assert.equal(r.status, 409); ok('hantar semula bulan yang sama: 409');
const d45 = dues(U.guru.member, Y0, [4, 5]);
const [c1, c2] = await Promise.all([
  S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: d45, tarikh_bayar: today, slip }),
  S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: [d45[1]], tarikh_bayar: today, slip }),
]);
assert.deepEqual([c1.status, c2.status].sort(), [201, 409]); ok('dua permintaan serentak untuk bulan bertindih: satu 201, satu 409 (tiada due dalam dua bayaran)');
assert.equal(sql(`SELECT COUNT(*) AS n FROM payments WHERE member_id='${U.guru.member}'`)[0].n, 2); ok('tiada rekod bayaran separa/yatim selepas konflik');
assert.equal(sql("SELECT COUNT(*) AS n FROM files WHERE jenis='slip'")[0].n, files0 + 2); ok('slip konflik tidak disimpan dalam files (dibuang dari Drive)');
const pSerentak = (c1.status === 201 ? c1 : c2).data.id;

console.log('Fasa 4: Akses (BSD s.4)');
r = await S.guru2.get('/api/payments'); assert.ok(!r.data.items.some((x) => x.id === p1)); ok('guru lain tidak nampak bayaran ini dalam senarai');
r = await S.guru2.get('/api/payments/' + p1); assert.equal(r.status, 404); ok('guru lain buka bayaran (IDOR payment_id): 404');
r = await S.guru2.get('/api/files/' + pp.slip_file_id); assert.equal(r.status, 404); ok('guru lain buka slip (IDOR file_id): 404');
r = await S.guru.get('/api/files/' + pp.slip_file_id); assert.equal(r.status, 200); r = await S.bendahari.get('/api/files/' + pp.slip_file_id); assert.equal(r.status, 200); ok('pemilik dan bendahari boleh lihat slip');
r = await S.guru.post(`/api/payments/${p1}/lulus`, {}); assert.equal(r.status, 403); r = await S.su.post(`/api/payments/${p1}/lulus`, {}); assert.equal(r.status, 403); r = await S.admin.post(`/api/payments/${p1}/lulus`, {}); assert.equal(r.status, 403);
ok('guru, SU, admin tidak boleh lulus (bendahari sahaja)');
r = await S.bendahari.get('/api/payments?status=Menunggu Kelulusan'); assert.ok(r.data.items.find((x) => x.id === p1).boleh_lulus); ok('giliran kelulusan bendahari');

console.log('Fasa 4: Lulus + resit (4.2, 4.3)');
r = await S.bendahari.post(`/api/payments/${p1}/lulus`, {}); assert.equal(r.status, 200); assert.match(r.data.no_resit, /^RS-\d{4}-\d{6}$/); const rs1 = r.data.no_resit;
st = sql(`SELECT status, cara_bayar, tarikh_bayar FROM fee_dues WHERE payment_id='${p1}'`); assert.ok(st.every((x) => x.status === 'Dibayar' && x.cara_bayar === 'Bulanan' && x.tarikh_bayar === today));
ok(`lulus: resit ${rs1}, 3 bulan Dibayar`);
r = await S.bendahari.post(`/api/payments/${p1}/lulus`, {}); assert.equal(r.status, 409); assert.equal(sql(`SELECT COUNT(*) AS n FROM receipts WHERE payment_id='${p1}'`)[0].n, 1); ok('lulus kali kedua: 409, satu resit sahaja');
const aa = await Promise.all(Array.from({ length: 6 }, () => S.bendahari.post(`/api/payments/${pSerentak}/lulus`, {})));
assert.deepEqual(aa.map((x) => x.status).sort(), [200, 409, 409, 409, 409, 409]); assert.equal(sql(`SELECT COUNT(*) AS n FROM audit_log WHERE entiti_id='${pSerentak}' AND tindakan='LULUS_BAYARAN'`)[0].n, 1); assert.equal(sql(`SELECT COUNT(*) AS n FROM receipts WHERE payment_id='${pSerentak}'`)[0].n, 1);
const nos = sql('SELECT no_resit FROM receipts ORDER BY no_resit').map((x) => Number(x.no_resit.slice(-6)));
assert.equal(new Set(nos).size, nos.length); assert.equal(nos[nos.length - 1] - nos[nos.length - 2], 1); ok('lulus serentak: satu berjaya, no. resit unik dan berturutan');

console.log('Fasa 4: Tolak (4.2)');
const d6 = dues(U.guru.member, Y0, [6]);
r = await S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: d6, tarikh_bayar: today, slip: { nama_asal: 's.pdf', data_base64: PDF_B64 } }); assert.equal(r.status, 201); const p3 = r.data.id; ok('slip PDF diterima');
r = await S.bendahari.post(`/api/payments/${p3}/tolak`, { sebab: '' }); assert.equal(r.status, 400); ok('tolak tanpa sebab ditolak');
r = await S.bendahari.post(`/api/payments/${p3}/tolak`, { sebab: 'Jumlah dalam slip tidak sepadan' }); assert.equal(r.status, 200);
assert.equal(sql(`SELECT status FROM fee_dues WHERE id='${d6[0]}'`)[0].status, 'Belum Bayar'); r = await S.guru.get('/api/payments/' + p3); assert.equal(r.data.payment.sebab_tolak, 'Jumlah dalam slip tidak sepadan');
ok('tolak: bulan kembali Belum Bayar, guru nampak sebab');
r = await S.bendahari.post(`/api/payments/${p3}/lulus`, {}); assert.equal(r.status, 409); ok('bayaran ditolak tidak boleh diluluskan kemudian');
r = await S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: d6, tarikh_bayar: today, slip }); assert.equal(r.status, 201); ok('guru boleh hantar semula selepas ditolak');

console.log('Fasa 4: Tahunan + pengasingan tugas');
r = await S.guru2.post('/api/payments/manual', { skop: 'Tahunan', tahun: 2023, tarikh_bayar: today, slip }); assert.equal(r.status, 201); assert.equal(r.data.jumlah_sen, 5000);
assert.equal(sql(`SELECT COUNT(*) AS n FROM payment_items WHERE payment_id='${r.data.id}'`)[0].n, 12); ok('bayaran tahunan: 12 bulan, jumlah kadar tahunan');
r = await S.bendahari.post('/api/payments/manual', { skop: 'Bulanan', due_ids: dues(U.bendahari.member, Y0, [1]), tarikh_bayar: today, slip }); const pb = r.data.id;
r = await S.bendahari.post(`/api/payments/${pb}/lulus`, {}); assert.equal(r.status, 403); assert.equal(r.data.kod, 'PENGASINGAN_TUGAS'); ok('bendahari tidak boleh lulus bayaran sendiri (pengasingan tugas)');

console.log('Fasa 4: Resit (4.4, 4.5)');
r = await S.guru.get(`/api/payments/${p1}/resit`); assert.equal(r.status, 200); assert.equal(r.data.resit.no_resit, rs1); assert.equal(r.data.resit.kod_semakan.length, 10); assert.match(r.data.resit.ic_no, /^\*/);
ok('guru ambil resit sendiri: no. resit, kod semakan 10 aksara, IC bertopeng');
r = await S.guru2.get(`/api/payments/${p1}/resit`); assert.equal(r.status, 404); ok('guru lain ambil resit: 404');
r = await S.ydp.get(`/api/payments/${p1}/resit`); assert.equal(r.status, 200); ok('YDP boleh baca resit');
r = await S.guru.get(`/api/payments/${pb}/resit`); assert.equal(r.status, 404); ok('resit tiada untuk bayaran belum diluluskan');
const acts = Object.fromEntries(sql("SELECT tindakan, COUNT(*) AS n FROM audit_log WHERE tindakan IN ('HANTAR_SLIP','LULUS_BAYARAN','TOLAK_BAYARAN','CETAK_RESIT') GROUP BY tindakan").map((a) => [a.tindakan, a.n]));
assert.ok(acts.HANTAR_SLIP && acts.LULUS_BAYARAN && acts.TOLAK_BAYARAN && acts.CETAK_RESIT); ok('audit: HANTAR_SLIP, LULUS_BAYARAN, TOLAK_BAYARAN, CETAK_RESIT');

done('Fasa 4');
