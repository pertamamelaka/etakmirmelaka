// Ujian integrasi Fasa 3: kadar yuran, jana jadual, matriks, Yuran Saya, kecualikan, sebut harga, import bayaran lama, prestasi.
import { assert, ok, done, sql, seedUsers, loginAll, U } from './lib.mjs';

seedUsers();
const S = await loginAll();
const Y = new Date(Date.now() + 8 * 3600e3).getUTCFullYear();
let r;

console.log('Fasa 3: Kadar yuran (3.1)');
r = await S.guru.get('/api/fee-rates'); assert.equal(r.status, 403); ok('guru tidak boleh lihat tetapan kadar (403)');
r = await S.bendahari.get('/api/fee-rates'); assert.equal(r.status, 200); assert.ok(r.data.items.length >= 8); ok('bendahari baca kadar');
r = await S.bendahari.put('/api/fee-rates/2024', { kadar_tahunan_sen: 6000, kadar_bulanan_sen: 500 }); assert.equal(r.status, 403); ok('bendahari tidak boleh ubah kadar (403)');
r = await S.admin.put('/api/fee-rates/2024', { kadar_tahunan_sen: -1, kadar_bulanan_sen: 500 }); assert.equal(r.status, 400); ok('kadar negatif ditolak');
r = await S.admin.put('/api/fee-rates/1999', { kadar_tahunan_sen: 1, kadar_bulanan_sen: 1 }); assert.equal(r.status, 400); ok('tahun di luar julat ditolak');
sql("UPDATE fee_rates SET kadar_tahunan_sen = NULL, kadar_bulanan_sen = NULL, aktif = 0; DELETE FROM payment_items; DELETE FROM fee_dues; DELETE FROM receipts; DELETE FROM payments");
r = await S.admin.post('/api/fee-rates/2024/jana', {}); assert.equal(r.status, 400); ok('jana tanpa kadar ditolak');
for (let y = 2020; y <= Y; y++) { r = await S.admin.put(`/api/fee-rates/${y}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 500 }); assert.equal(r.status, 200); }
ok(`kadar 2020-${Y} ditetapkan (tahunan RM50, bulanan RM5)`);
const nMem = sql("SELECT COUNT(*) AS n FROM members WHERE status = 'Aktif' AND tarikh_mula_yuran <= '2024-01-01'")[0].n;
r = await S.admin.post('/api/fee-rates/2024/jana', {}); assert.equal(r.status, 200);
const n2024 = sql('SELECT COUNT(*) AS n FROM fee_dues WHERE tahun = 2024')[0].n; assert.ok(n2024 >= nMem * 12); assert.equal(r.data.baris_baharu, n2024);
ok(`jana 2024: ${n2024} baris (${r.data.bil_guru} guru x bulan dalam tempoh)`);
const [one] = sql(`SELECT id FROM fee_dues WHERE member_id='${U.guru.member}' AND tahun=2024 AND bulan=1`);
sql(`UPDATE fee_dues SET status='Dibayar', dibayar_sen=jumlah_sen, cara_bayar='Import' WHERE id='${one.id}'`);
r = await S.admin.post('/api/fee-rates/2024/jana', {}); assert.equal(r.data.baris_baharu, 0);
assert.equal(sql(`SELECT status FROM fee_dues WHERE id='${one.id}'`)[0].status, 'Dibayar'); ok('jana semula idempotent: 0 baris baharu, status Dibayar tidak ditimpa');
r = await S.admin.put('/api/fee-rates/2024', { kadar_tahunan_sen: 6000, kadar_bulanan_sen: 600 }); assert.equal(r.status, 409); assert.equal(r.data.kod, 'KADAR_DIKUNCI'); ok('kadar tahun yang sudah ada bayaran dikunci tanpa sebab (409)');
r = await S.admin.put('/api/fee-rates/2024', { kadar_tahunan_sen: 6000, kadar_bulanan_sen: 600, sebab: 'Keputusan mesyuarat agung' }); assert.equal(r.status, 200);
const amt = Object.fromEntries(sql(`SELECT status, MIN(jumlah_sen) AS a, MAX(jumlah_sen) AS b FROM fee_dues WHERE tahun=2024 GROUP BY status`).map((x) => [x.status, x]));
assert.equal(amt['Belum Bayar'].a, 600); assert.equal(amt.Dibayar.a, 500); ok('ubah kadar: bulan Belum Bayar dikemas kini, bulan Dibayar kekal');
for (let y = 2020; y <= Y; y++) if (y !== 2024) await S.admin.post(`/api/fee-rates/${y}/jana`, {});
ok(`jadual 2020-${Y} dijana`);

console.log('Fasa 3: Matriks S-09 (3.2)');
r = await S.guru.get(`/api/dues/matrix?tahun=2024`); assert.equal(r.status, 403); ok('guru tidak boleh lihat matriks (403)');
for (const k of ['admin', 'ydp', 'su', 'bendahari']) { r = await S[k].get('/api/dues/matrix?tahun=2024'); assert.equal(r.status, 200, k); }
ok('admin, YDP, SU, Bendahari boleh lihat matriks');
const ahmadRow = r.data.items.find((m) => m.id === U.guru.member);
assert.equal(ahmadRow.bulan[0], 'Dibayar'); assert.equal(ahmadRow.bulan[1], 'Belum Bayar'); assert.match(ahmadRow.ic_no, /^\*{6}-\*\*-\d{4}$/); ok('matriks: status per bulan betul, IC bertopeng');
r = await S.admin.get('/api/dues/matrix?tahun=2024&tapis=lunas'); assert.ok(!r.data.items.some((m) => m.id === U.guru.member)); ok('tapis lunas mengecualikan guru yang ada baki');
r = await S.admin.get('/api/dues/matrix?tahun=2024&daerah_id=2'); assert.ok(r.data.items.every((m) => m.daerah === 'Alor Gajah')); ok('tapis daerah');

console.log('Fasa 3: Yuran Saya S-10 (3.3)');
r = await S.guru.get('/api/dues/saya'); assert.equal(r.status, 200);
const y24 = r.data.tahun.find((t) => t.tahun === 2024); assert.equal(y24.boleh_tahunan, false); const y23 = r.data.tahun.find((t) => t.tahun === 2023); assert.equal(y23.boleh_tahunan, true);
ok('bayaran tahunan dibenarkan hanya jika 12 bulan Belum Bayar (2023 ya, 2024 tidak)');
assert.ok(r.data.tunggakan_sen > 0); ok(`tunggakan dikira hingga bulan semasa: RM${(r.data.tunggakan_sen / 100).toFixed(2)}`);
r = await S.guru.get(`/api/dues/member/${U.guru2.member}`); assert.equal(r.status, 403); ok('guru lihat yuran guru lain (IDOR): 403');
r = await S.guru.post('/api/dues/quote', { skop: 'Tahunan', tahun: 2023 }); assert.equal(r.data.jumlah_sen, 5000); assert.equal(r.data.bil_bulan, 12); ok('sebut harga tahunan 2023 = kadar tahunan RM50 (dikira di server)');
r = await S.guru.post('/api/dues/quote', { skop: 'Tahunan', tahun: 2024 }); assert.equal(r.status, 409); ok('tahunan 2024 ditolak kerana Januari sudah dibayar (409)');
const ids24 = sql(`SELECT id FROM fee_dues WHERE member_id='${U.guru.member}' AND tahun=2024 AND bulan IN (2,3,4)`).map((x) => x.id);
r = await S.guru.post('/api/dues/quote', { skop: 'Bulanan', due_ids: ids24, jumlah_sen: 1 }); assert.equal(r.data.jumlah_sen, 1800); ok('sebut harga bulanan = hasil tambah di server (jumlah dari klien diabaikan)');
const other = sql(`SELECT id FROM fee_dues WHERE member_id='${U.guru2.member}' LIMIT 1`)[0].id;
r = await S.guru.post('/api/dues/quote', { skop: 'Bulanan', due_ids: [ids24[0], other] }); assert.equal(r.status, 400); ok('due milik guru lain dalam pilihan: ditolak');
r = await S.guru.post('/api/dues/quote', { skop: 'Bulanan', due_ids: [one.id] }); assert.equal(r.status, 409); ok('bulan sudah Dibayar tidak boleh dipilih (409)');

console.log('Fasa 3: Kecualikan (3.4)');
r = await S.su.post('/api/dues/kecuali', { due_ids: ids24, catatan: 'Sakit' }); assert.equal(r.status, 403); ok('SU tidak boleh kecualikan (403)');
r = await S.admin.post('/api/dues/kecuali', { due_ids: ids24, catatan: '' }); assert.equal(r.status, 400); ok('catatan sebab wajib');
r = await S.admin.post('/api/dues/kecuali', { due_ids: [...ids24, one.id], catatan: 'Cuti sakit panjang' }); assert.equal(r.data.berubah, 3); assert.equal(r.data.dilangkau, 1); ok('admin kecualikan 3 bulan; bulan Dibayar dilangkau');
r = await S.guru.post('/api/dues/quote', { skop: 'Bulanan', due_ids: ids24 }); assert.equal(r.status, 409); ok('bulan dikecualikan tidak boleh dibayar');
r = await S.admin.post('/api/dues/kecuali', { due_ids: ids24, kecuali: false }); assert.equal(r.data.berubah, 3); ok('batal pengecualian');

console.log('Fasa 3: Import bayaran lama S-18 (3.5)');
sql(`UPDATE fee_dues SET status='Belum Bayar', dibayar_sen=0, cara_bayar=NULL WHERE id='${one.id}'`);
const rows = [
  { baris: 2, ic: U.guru.ic, tahun: 2021, bulan: '', jumlah: '50.00', tarikh_bayar: '15/03/2021', kaedah: 'Tunai', rujukan: 'R001' },
  { baris: 3, ic: U.guru.ic, tahun: 2022, bulan: 1, jumlah: 5, tarikh_bayar: '2022-01-10' },
  { baris: 4, ic: U.guru.ic, tahun: 2022, bulan: 2, jumlah: 'RM 7.00', tarikh_bayar: 44600 },
  { baris: 5, ic: U.guru2.ic, tahun: 2020, bulan: '', jumlah: '50', tarikh_bayar: '01/12/2020' },
  { baris: 6, ic: '999999999999', tahun: 2021, bulan: 1, jumlah: 5, tarikh_bayar: '01/01/2021' },
  { baris: 7, ic: U.guru.ic, tahun: 2022, bulan: 13, jumlah: 5, tarikh_bayar: '01/01/2021' },
  { baris: 8, ic: U.guru.ic, tahun: 2022, bulan: 1, jumlah: 5, tarikh_bayar: '01/01/2022' },
  { baris: 9, ic: U.guru.ic, tahun: 2022, bulan: 3, jumlah: 'abc', tarikh_bayar: '31/02/2022' },
];
r = await S.bendahari.post('/api/payments/import', { rows, dry_run: true }); assert.equal(r.status, 403); ok('bendahari tidak boleh import bayaran (admin sahaja)');
r = await S.admin.post('/api/payments/import', { rows, dry_run: true }); assert.equal(r.status, 200);
assert.equal(r.data.sah, 4); assert.deepEqual(r.data.ralat.map((e) => e.baris), [6, 7, 8, 9]); assert.equal(r.data.amaran.length, 1); assert.equal(r.data.jumlah_sah_sen, 11200);
ok('semak: 4 sah (RM112), ralat IC tiada/bulan 13/bertindih/jumlah+tarikh, 1 amaran jumlah ≠ kadar');
assert.equal(sql("SELECT COUNT(*) AS n FROM payments WHERE kaedah='Import'")[0].n, 0); ok('dry run tidak menyimpan');
r = await S.admin.post('/api/payments/import', { rows: rows.slice(0, 4), nama_fail: 'lama.xlsx', selesai: true }); assert.equal(r.data.berjaya, 4); const bid = r.data.batch_id;
const p = sql("SELECT kaedah, status, skop, rujukan FROM payments WHERE kaedah='Import' ORDER BY rujukan");
assert.equal(p.length, 4); assert.ok(p.every((x) => x.status === 'Diluluskan' && /^IM-\d{4}-\d{6}$/.test(x.rujukan))); ok('4 bayaran kaedah Import, Diluluskan, rujukan IM-YYYY-NNNNNN');
assert.equal(sql("SELECT COUNT(*) AS n FROM fee_dues WHERE member_id='" + U.guru.member + "' AND tahun=2021 AND status='Dibayar' AND cara_bayar='Import'")[0].n, 12); ok('bayaran tahunan 2021: 12 bulan Dibayar (cara Import)');
assert.equal(sql("SELECT tarikh_bayar FROM fee_dues WHERE member_id='" + U.guru.member + "' AND tahun=2022 AND bulan=2")[0].tarikh_bayar, '2022-02-08'); ok('tarikh nombor siri Excel (44600 = 08/02/2022) ditukar betul');
assert.equal(sql('SELECT COUNT(*) AS n FROM receipts')[0].n, 0); ok('tiada resit dijana untuk rekod import');
assert.equal(sql("SELECT COUNT(*) AS n FROM payment_items pi JOIN payments p ON p.id = pi.payment_id WHERE p.kaedah='Import'")[0].n, 12 + 1 + 1 + 12); ok('payment_items menyambung setiap bulan');
r = await S.admin.get('/api/payments/import-totals?batch_id=' + bid); const tot = Object.fromEntries(r.data.items.map((x) => [x.tahun, x.jumlah_sen]));
assert.deepEqual(tot, { 2020: 5000, 2021: 5000, 2022: 1200 }); ok('semakan jumlah per tahun sepadan dengan fail');
r = await S.admin.post('/api/payments/import', { rows: rows.slice(0, 1), dry_run: true }); assert.equal(r.data.sah, 0); ok('import semula rekod sama: ditolak (sudah Dibayar)');
r = await S.admin.get('/api/dues/matrix?tahun=2021&tapis=lunas'); assert.ok(r.data.items.some((m) => m.id === U.guru.member)); ok('matriks 2021 tunjuk guru lunas selepas import');

console.log('Fasa 3: Prestasi (PRD: 300 guru, < 3 s satu daerah)');
sql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300)
     INSERT OR IGNORE INTO members (id, ic_no, nama, daerah_id) SELECT lower(hex(randomblob(16))), printf('6001010%05d', i), 'GURU PRESTASI ' || i, (i % 3) + 1 FROM n`);
let t0 = Date.now();
for (let y = 2020; y <= Math.max(2027, Y); y++) { if (y > Y) await S.admin.put(`/api/fee-rates/${y}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 500 }); await S.admin.post(`/api/fee-rates/${y}/jana`, {}); }
const total = sql('SELECT COUNT(*) AS n FROM fee_dues')[0].n;
ok(`jana 2020-${Math.max(2027, Y)} untuk ${sql('SELECT COUNT(*) AS n FROM members')[0].n} guru: ${total} baris dalam ${((Date.now() - t0) / 1000).toFixed(1)} s`);
t0 = Date.now(); r = await S.bendahari.get(`/api/dues/matrix?tahun=${Y}&daerah_id=1`); const ms = Date.now() - t0;
assert.equal(r.status, 200); assert.ok(ms < 3000, ms + 'ms'); ok(`matriks satu daerah (${r.data.total} guru): ${ms} ms (< 3000)`);
t0 = Date.now(); r = await S.guru.get('/api/dues/saya'); ok(`Yuran Saya (semua tahun): ${Date.now() - t0} ms`);

done('Fasa 3');
