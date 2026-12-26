// Ujian bayaran sebahagian, kunci kadar, rekod kutipan, import separa/tanpa tarikh dan import ahli lanjutan.
import { randomUUID } from 'node:crypto';
import { assert, ok, done, sql, seedUsers, loginAll, U, PDF_B64 } from './lib.mjs';
import { peruntuk, bahagian, bahagiPenuh } from '../src/lib/peruntukan.js';

console.log('Peruntukan (unit)');
for (const j of [5000, 6000, 10001, 12000, 7]) assert.equal(Array.from({ length: 12 }, (_, i) => bahagian(j, i + 1, 12)).reduce((a, b) => a + b, 0), j); ok('12 bahagian sentiasa berjumlah kadar tahunan');
const thn = (y, sen = 500, st = 'Belum Bayar', by = 0) => Array.from({ length: 12 }, (_, i) => ({ id: `${y}-${i + 1}`, tahun: y, bulan: i + 1, status: st, jumlah_sen: sen, dibayar_sen: by }));
let a = peruntuk([...thn(2025), ...thn(2024)], { 2024: 5000, 2025: 5000 }, 7000);
assert.deepEqual(a.pecahan, [{ tahun: 2024, jumlah_sen: 5000, baki_sen: 0 }, { tahun: 2025, jumlah_sen: 2000, baki_sen: 3000 }]); assert.equal(a.jumlah_baki, 10000); ok('tahun lama dahulu, ikut kadar tahunan');
a = peruntuk(thn(2024), { 2024: 5000 }, 9999); assert.equal(a.lebih, 4999); ok('lebihan dikesan');
assert.equal(bahagiPenuh(thn(2024), 5000).reduce((x, [, s]) => x + s, 0), 5000); assert.equal(bahagiPenuh(thn(2024, 0), 100).reduce((x, [, s]) => x + s, 0), 100); ok('bayaran penuh dibahagi tepat');

seedUsers();
const S = await loginAll(); let r;
sql("DELETE FROM payment_items; DELETE FROM receipts; UPDATE fee_dues SET payment_id=NULL; DELETE FROM payments; DELETE FROM fee_dues; UPDATE fee_rates SET kadar_tahunan_sen=NULL, kadar_bulanan_sen=NULL");
for (const y of [2023, 2024, 2025, 2026]) { r = await S.admin.put(`/api/fee-rates/${y}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 500 }); assert.equal(r.status, 200); r = await S.admin.post(`/api/fee-rates/${y}/jana`, {}); assert.equal(r.status, 200); }
const g = U.guru.member; const g2 = U.guru2.member;
const jum = (m, y) => sql(`SELECT SUM(jumlah_sen) AS j, SUM(dibayar_sen) AS d, SUM(status='Dibayar') AS n, SUM(status='Menunggu Pengesahan') AS w FROM fee_dues WHERE member_id='${m}' AND tahun=${y}`)[0];
const invarian = () => { const x = sql("SELECT (SELECT COALESCE(SUM(dibayar_sen),0) FROM fee_dues) AS a, (SELECT COALESCE(SUM(jumlah_sen),0) FROM payments WHERE status='Diluluskan') AS b, (SELECT COUNT(*) FROM payments p WHERE p.jumlah_sen != (SELECT COALESCE(SUM(i.jumlah_sen),0) FROM payment_items i WHERE i.payment_id=p.id)) AS c, (SELECT COUNT(*) FROM fee_dues WHERE status='Belum Bayar' AND dibayar_sen >= jumlah_sen AND jumlah_sen > 0) AS d")[0]; assert.equal(x.a, x.b, 'wang dalam yuran = bayaran diluluskan'); assert.equal(x.c, 0, 'bahagian = bayaran'); assert.equal(x.d, 0); };
const slip = { nama_asal: 's.pdf', data_base64: PDF_B64 };
const manual = (c, b) => c.post('/api/payments/manual', { tarikh_bayar: '2026-01-05', slip, ...b });

console.log('Ahli bayar sebahagian');
r = await S.guru.get('/api/dues/saya'); assert.equal(r.data.ansuran.baki_sen, 20000); assert.equal(r.data.ansuran.min_sen, 1000); assert.equal(r.data.tahun.find((t) => t.tahun === 2024).status, 'Belum'); ok('Yuran Saya: baki ansuran ikut kadar tahunan (4 x RM50), minimum RM10');
for (const [j, k] of [[0, 'sifar'], [-5, 'negatif'], [10.5, 'pecahan'], ['abc', 'teks'], [999, 'bawah minimum'], [20001, 'melebihi baki']]) { r = await S.guru.post('/api/dues/quote', { skop: 'Separa', jumlah_sen: j }); assert.equal(r.status, 400, k); } ok('jumlah sifar, negatif, pecahan, teks, bawah minimum dan melebihi baki ditolak');
r = await S.guru.post('/api/dues/quote', { skop: 'Separa', jumlah_sen: 3000 }); assert.deepEqual(r.data.pecahan, [{ tahun: 2023, jumlah_sen: 3000, baki_sen: 2000 }]); assert.equal(jum(g, 2023).j, 6000); ok('sebut harga: pecahan ikut tahun, tiada data diubah');
r = await manual(S.guru, { skop: 'Separa', jumlah_sen: 3000 }); assert.equal(r.status, 201, JSON.stringify(r.data)); const p1 = r.data.id;
assert.deepEqual(jum(g, 2023), { j: 5000, d: 0, n: 0, w: 8 }); ok('hantar slip RM30: caj 2023 ikut kadar tahunan RM50, bulan terlibat menunggu');
r = await manual(S.guru, { skop: 'Separa', jumlah_sen: 1000 }); assert.equal(r.status, 409); assert.equal(r.data.kod, 'ANSURAN_MENUNGGU'); ok('satu bayaran sebahagian menunggu pada satu masa');
r = await S.bendahari.post(`/api/payments/${p1}/tolak`, { sebab: 'slip kabur' }); assert.equal(r.status, 200); assert.deepEqual(jum(g, 2023), { j: 6000, d: 0, n: 0, w: 0 }); ok('ditolak: bulan dilepaskan, kadar bulanan kembali');
r = await manual(S.guru, { skop: 'Separa', jumlah_sen: 3000 }); const p2 = r.data.id;
r = await S.bendahari.post(`/api/payments/${p2}/lulus`, {}); assert.equal(r.status, 200); let x = jum(g, 2023); assert.equal(x.d, 3000); assert.equal(x.j, 5000); assert.equal(x.w, 0); assert.ok(x.n >= 7); invarian(); ok(`diluluskan: RM30 masuk, ${x.n} bulan jelas, baki RM20`);
r = await S.guru.get('/api/dues/saya'); let t23 = r.data.tahun.find((t) => t.tahun === 2023); assert.equal(t23.status, 'Sebahagian'); assert.equal(t23.baki_ansuran_sen, 2000); assert.equal(t23.dibayar_sen, 3000); ok('Yuran Saya: 2023 Sebahagian, dibayar RM30, baki RM20');
r = await S.guru.post('/api/dues/quote', { skop: 'Tahunan', tahun: 2023 }); assert.equal(r.status, 409); ok('tahun yang sudah ada wang tidak boleh dibayar tahunan');
r = await S.guru.get(`/api/payments/${p2}/resit`); assert.equal(r.data.resit.items.reduce((y, i) => y + i.jumlah_sen, 0), 3000); assert.equal(r.data.resit.separa, 1); ok('resit: jumlah butiran = RM30');
r = await S.bendahari.get('/api/dues/matrix?tahun=2023&tapis=separa'); assert.deepEqual(r.data.items.map((m) => m.id), [g]); assert.equal(r.data.items[0].baki_sen, 2000); assert.ok(r.data.items[0].bulan.includes('Separa')); ok('matriks: tapis sebahagian dan baki');
r = await S.admin.get('/api/reports/penyata?member_id=' + g); assert.equal(r.data.ringkasan[0][1], 30); ok('penyata: jumlah dibayar RM30');
const bulanBaki = sql(`SELECT id, jumlah_sen-dibayar_sen AS b FROM fee_dues WHERE member_id='${g}' AND tahun=2023 AND status='Belum Bayar' ORDER BY bulan`);
r = await S.guru.post('/api/dues/quote', { skop: 'Bulanan', due_ids: [bulanBaki[0].id] }); assert.equal(r.data.jumlah_sen, bulanBaki[0].b); ok('bayar bulanan: hanya baki bulan itu dicaj');
r = await S.admin.post('/api/dues/kecuali', { due_ids: [bulanBaki[0].id], catatan: 'ujian' }); if (sql(`SELECT dibayar_sen AS d FROM fee_dues WHERE id='${bulanBaki[0].id}'`)[0].d > 0) assert.equal(r.data.berubah, 0); else await S.admin.post('/api/dues/kecuali', { due_ids: [bulanBaki[0].id], kecuali: false }); ok('bulan yang sudah ada wang tidak boleh dikecualikan');

console.log('Bayaran online sebahagian');
r = await S.guru.post('/api/payments/online', { skop: 'Separa', jumlah_sen: 7000, payer_email: 'a@contoh.my', payer_telefon: '0123456789' }); assert.equal(r.status, 201, JSON.stringify(r.data)); const o1 = r.data;
assert.equal(jum(g, 2023).w + jum(g, 2024).w > 0, true); r = await S.guru.post(`/api/payments/${o1.id}/batal`, {}); assert.equal(r.status, 200); assert.equal(jum(g, 2024).j, 6000); assert.equal(jum(g, 2023).j, 5000); invarian(); ok('online RM70 merentas dua tahun; batal memulihkan 2024 sahaja, wang 2023 kekal');

console.log('Rekod kutipan oleh Bendahari');
const rk = (c, items, o = {}) => c.post('/api/payments/rekod', { cara: 'Potongan elaun', tarikh: '2026-04-18', tahun: null, items, ...o });
for (const k of ['guru', 'su', 'ydp', 'admin']) { r = await rk(S[k], [{ id: randomUUID(), member_id: g2, jumlah_sen: 1000 }]); assert.equal(r.status, 403, k); } ok('hanya Bendahari');
r = await rk(S.bendahari, [{ id: randomUUID(), member_id: U.bendahari.member, jumlah_sen: 1000 }]); assert.equal(r.data.hasil[0].ok, false); ok('Bendahari tidak boleh rekod bayaran sendiri');
r = await rk(S.bendahari, [{ id: randomUUID(), member_id: g2, jumlah_sen: 1000 }], { cara: 'Emas' }); assert.equal(r.status, 400); r = await rk(S.bendahari, [{ id: randomUUID(), member_id: g2, jumlah_sen: 1000 }], { tarikh: '2099-01-01' }); assert.equal(r.status, 400); ok('cara tidak sah dan tarikh akan datang ditolak');
const kid = randomUUID(); const kbody = [{ id: kid, member_id: g2, jumlah_sen: 5000 }, { id: randomUUID(), member_id: g2, jumlah_sen: 999999 }];
r = await rk(S.bendahari, kbody, { tahun: 2025 }); assert.equal(r.data.hasil[0].ok, true, JSON.stringify(r.data)); assert.match(r.data.hasil[0].no_resit, /^RS-/); assert.equal(r.data.hasil[1].ok, false); assert.equal(jum(g2, 2025).n, 12); assert.equal(jum(g2, 2025).d, 5000); assert.equal(jum(g2, 2023).d, 0); invarian(); ok('RM50 untuk 2025: 12 bulan jelas + resit; rekod melebihi baki ditolak tanpa menjejaskan yang lain');
r = await rk(S.bendahari, [kbody[0]], { tahun: 2025 }); assert.equal(r.data.hasil[0].sudah, true); assert.equal(sql(`SELECT COUNT(*) AS n FROM payments WHERE member_id='${g2}'`)[0].n, 1); ok('hantar semula ID sama: tidak direkod dua kali');
const serentak = randomUUID(); const [s1, s2] = await Promise.all([rk(S.bendahari, [{ id: randomUUID(), member_id: g2, jumlah_sen: 5000 }], { tahun: 2024 }), rk(S.bendahari, [{ id: serentak, member_id: g2, jumlah_sen: 5000 }], { tahun: 2024 })]);
assert.equal([s1, s2].filter((q) => q.data.hasil[0].ok).length, 1); assert.equal(jum(g2, 2024).d, 5000); invarian(); ok('dua rekod serentak untuk tahun sama: hanya satu berjaya');

console.log('Kunci kadar');
r = await S.admin.put('/api/fee-rates/2023', { kadar_tahunan_sen: 6000, kadar_bulanan_sen: 600 }); assert.equal(r.status, 409); r = await S.admin.put('/api/fee-rates/2023', { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 500 }); assert.equal(r.status, 200); ok('ubah ditolak tanpa sebab; simpan nilai sama dibenarkan');
r = await S.admin.put('/api/fee-rates/2023', { kadar_tahunan_sen: 6000, kadar_bulanan_sen: 600, sebab: 'Silap taip kadar' }); assert.equal(r.status, 200); assert.equal(jum(g, 2023).j, 5000); assert.equal(jum(g2, 2023).j, 7200); assert.match(sql("SELECT ringkasan FROM audit_log WHERE ringkasan LIKE '%Silap taip%'")[0].ringkasan, /sebab/); ok('dengan sebab: ahli lain ikut kadar baharu, tahun yang sedang diansur kekal, sebab diaudit');
await S.admin.put('/api/fee-rates/2023', { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 500, sebab: 'pulihkan kadar' });

console.log('Import: Separa, Jelas dan tanpa tarikh');
const ic = U.su.ic; const m = U.su.member; const b = (o) => ({ ic, bulan: '', ...o });
let rows = [
  b({ baris: 2, tahun: 2023, jumlah: '', tarikh_bayar: '', status: 'Jelas' }),
  b({ baris: 3, tahun: 2024, jumlah: 30, tarikh_bayar: '21/09/2024', status: 'Separa', kaedah: 'Potongan elaun' }),
  b({ baris: 4, tahun: 2024, jumlah: 20, tarikh_bayar: '19/10/2024', status: 'Jelas' }),
  b({ baris: 5, tahun: 2025, jumlah: 20, tarikh_bayar: '18/04/2025' }),
  b({ baris: 6, tahun: 2026, jumlah: '', tarikh_bayar: '', status: 'Separa' }),
  b({ baris: 7, tahun: 2026, jumlah: 20, tarikh_bayar: '' }),
  b({ baris: 8, tahun: 2025, jumlah: 20, tarikh_bayar: '18/04/2025' }),
  b({ baris: 9, tahun: 2026, jumlah: 20, tarikh_bayar: '18/04/2026', status: 'Entah' }),
];
r = await S.admin.post('/api/payments/import', { rows, dry_run: true }); assert.equal(r.data.sah, 4, JSON.stringify(r.data)); assert.deepEqual(r.data.ralat.map((e) => e.baris), [6, 7, 8, 9]); assert.equal(r.data.jumlah_sah_sen, 5000 + 3000 + 2000 + 2000); ok('semakan: Jelas tanpa jumlah = kadar; dua ansuran; Separa tanpa jumlah, tiada tarikh tanpa status, baris sama dan status pelik ditolak');
r = await S.admin.post('/api/payments/import', { rows: rows.slice(0, 4), nama_fail: 'x.xlsx', selesai: true }); assert.equal(r.data.berjaya, 4);
assert.deepEqual([2023, 2024, 2025].map((y) => [jum(m, y).d, jum(m, y).n === 12]), [[5000, true], [5000, true], [2000, false]]); invarian(); ok('import: 2023 dan 2024 jelas, 2025 sebahagian RM20');
assert.equal(sql(`SELECT tarikh_bayar AS t FROM payments WHERE member_id='${m}' AND tahun=2023`)[0].t, null); r = await S.admin.get('/api/reports/kutipan?dari=2020-01-01&hingga=2026-12-31'); assert.ok(r.data.baris.every((y) => y.tarikh)); ok('rekod tanpa tarikh tidak masuk laporan kutipan bertarikh');
r = await S.admin.post('/api/payments/import', { rows: rows.slice(0, 4), dry_run: true }); assert.equal(r.data.sah, 0); ok('fail sama dimuat naik semula: semua ditolak, termasuk baris Separa');
assert.ok(r.data.ralat.every((e) => e.sudah === true), JSON.stringify(r.data.ralat)); ok('semak semula: semua ditanda sudah ada dalam sistem');
r = await S.admin.post('/api/payments/import', { rows: [...rows.slice(0, 3), b({ baris: 20, tahun: 2026, jumlah: 50, tarikh_bayar: '01/02/2026', status: 'Jelas' }), b({ baris: 21, tahun: 2026, jumlah: 50, tarikh_bayar: '02/02/2026', status: 'Jelas' }), b({ baris: 22, ic: '', tahun: 2023, status: 'Jelas' }), b({ baris: 23, tahun: 2025, jumlah: 5, tarikh_bayar: '03/03/2025', status: 'Entah' })], dry_run: true });
assert.equal(r.data.sah, 1); assert.deepEqual(r.data.ralat.map((e) => [e.baris, e.sudah]), [[2, true], [3, true], [4, true], [21, false], [22, false], [23, false]]); ok('fail campuran: yang sudah masuk dibezakan daripada IC kosong, bertindih dalam fail dan status pelik');
r = await S.admin.get('/api/reports/tahunan'); const br = r.data.baris.find((y) => y.nama === U.su.nama); assert.deepEqual([br.t2023, br.t2025, br.t2026], ['Jelas', 'Separa', 'Belum']); assert.ok(r.data.baris.some((y) => y.amaran === 'Amaran' && y.t2024 === 'Belum')); ok('laporan ikut tahun: Jelas/Separa/Belum dan Amaran');

console.log('Import ahli: status dan tempoh keahlian');
const ah = (o) => ({ nama: 'AHLI IMPORT', daerah: 'Jasin', ...o });
rows = [ah({ baris: 2, ic: '700101045101', telefon: 123456789, tahun_mula: 2023 }), ah({ baris: 3, ic: '700101045102', status: 'Berhenti', tahun_mula: 2023, tahun_tamat: 2024 }), ah({ baris: 4, ic: '700101045103', status: 'Berhenti' }), ah({ baris: 5, ic: '700101045104', tahun_mula: 2025, tahun_tamat: 2024, status: 'Pencen' }), ah({ baris: 6, ic: '700101045105', status: 'Entah' })];
r = await S.admin.post('/api/members/import', { rows, nama_fail: 'a.xlsx', selesai: true }); assert.equal(r.data.berjaya, 2, JSON.stringify(r.data)); assert.deepEqual(r.data.ralat.map((e) => e.baris), [4, 5, 6]);
for (const y of [2023, 2024, 2025]) await S.admin.post(`/api/fee-rates/${y}/jana`, {});
const bil = (c, y) => sql(`SELECT COUNT(*) AS n FROM fee_dues d JOIN members m ON m.id=d.member_id WHERE m.ic_no='${c}' AND d.tahun=${y}`)[0].n;
assert.deepEqual([bil('700101045101', 2023), bil('700101045102', 2024), bil('700101045102', 2025)], [12, 12, 0]); assert.equal(sql("SELECT no_telefon AS t FROM members WHERE ic_no='700101045101'")[0].t, '0123456789'); ok('ahli berhenti kekal ada tunggakan hingga tahun tamat; sifar telefon dipulihkan');

console.log('Yuran tahunan sahaja (tiada kadar bulanan)');
{ const T = 2022; const jb = () => sql(`SELECT bulan, jumlah_sen AS j FROM fee_dues WHERE member_id='${g}' AND tahun=${T} ORDER BY bulan`).map((q) => q.j);
  sql(`UPDATE fee_rates SET kadar_tahunan_sen=NULL, kadar_bulanan_sen=NULL, aktif=0 WHERE tahun=${T}`);
  r = await S.admin.put(`/api/fee-rates/${T}`, { kadar_tahunan_sen: null, kadar_bulanan_sen: 500 }); r = await S.admin.post(`/api/fee-rates/${T}/jana`, {}); assert.equal(r.status, 400); ok('jana tanpa kadar tahunan masih ditolak');
  r = await S.admin.put(`/api/fee-rates/${T}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: null }); assert.equal(r.status, 200); r = await S.admin.post(`/api/fee-rates/${T}/jana`, {}); assert.equal(r.status, 200); assert.ok(r.data.baris_baharu > 0);
  assert.deepEqual(jb(), [416, 417, 417, 416, 417, 417, 416, 417, 417, 416, 417, 417]); ok('jana dengan kadar tahunan RM50 sahaja: 12 bulan berjumlah tepat RM50.00');
  r = await S.admin.put(`/api/fee-rates/${T}`, { kadar_tahunan_sen: 6000, kadar_bulanan_sen: 0 }); assert.equal(r.status, 200); assert.ok(jb().every((q) => q === 500)); assert.equal(sql(`SELECT kadar_bulanan_sen AS b FROM fee_rates WHERE tahun=${T}`)[0].b, null); ok('ubah kadar tahunan: jadual dikemas kini; bulanan 0 dianggap kosong');
  r = await S.admin.put(`/api/fee-rates/${T}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 600 }); assert.ok(jb().every((q) => q === 600)); r = await S.admin.put(`/api/fee-rates/${T}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: null }); assert.equal(jum(g, T).j, 5000); ok('kadar bulanan boleh ditambah dan dibuang semula');
  r = await S.guru.get('/api/dues/saya'); const t = r.data.tahun.find((q) => q.tahun === T); assert.equal(t.boleh_tahunan, true); assert.equal(t.baki_sen, 5000); assert.equal(t.kadar_bulanan_sen, null);
  r = await S.guru.post('/api/dues/quote', { skop: 'Tahunan', tahun: T }); assert.equal(r.data.jumlah_sen, 5000); ok('ahli: bayar tahunan RM50');
  const ic = sql(`SELECT ic_no FROM members WHERE id='${g}'`)[0].ic_no; const imp = { ic, tahun: T, bulan: '', jumlah: '', tarikh_bayar: '', status: 'Jelas' };
  r = await S.admin.post('/api/payments/import', { rows: [imp], dry_run: true }); assert.equal(r.data.sah, 1, JSON.stringify(r.data)); assert.equal(r.data.jumlah_sah_sen, 5000); assert.equal(r.data.amaran.length, 0);
  r = await S.admin.post('/api/payments/import', { rows: [imp], nama_fail: 'x.xlsx', selesai: true }); assert.equal(r.data.berjaya, 1); assert.equal(jum(g, T).d, 5000); assert.equal(jum(g, T).n, 12); ok('import rekod lama Jelas: RM50, 12 bulan selesai'); }

done('Bayaran sebahagian');
