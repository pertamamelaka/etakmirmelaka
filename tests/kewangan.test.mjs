// Ujian perbelanjaan, senarai cara/kategori dan laporan kewangan yang diterbitkan kepada ahli.
import { randomUUID } from 'node:crypto';
import { assert, ok, done, sql, seedUsers, loginAll, U, PDF_B64 } from './lib.mjs';
seedUsers(); const S = await loginAll(); let r;
sql('DELETE FROM expenses; DELETE FROM finance_reports; DELETE FROM claim_events; DELETE FROM claims');
const Y = new Date(Date.now() + 288e5).getUTCFullYear();

console.log('Senarai cara bayaran dan kategori');
r = await S.guru.get('/api/senarai'); assert.equal(r.status, 403); r = await S.bendahari.get('/api/senarai'); assert.ok(r.data.cara.some((c) => c.nama === 'Potongan elaun')); const kat = r.data.kategori; assert.ok(kat.length >= 5); ok('pengurusan baca; guru 403');
r = await S.su.post('/api/senarai/cara', { nama: 'Cek' }); assert.equal(r.status, 403); r = await S.admin.post('/api/senarai/cara', { nama: 'Cek' }); assert.equal(r.status, 201); r = await S.admin.post('/api/senarai/cara', { nama: 'cek' }); assert.equal(r.status, 409); r = await S.admin.post('/api/senarai/users', { nama: 'x' }); assert.equal(r.status, 404); ok('tambah, pendua ditolak, jenis lain 404');

console.log('Perbelanjaan');
const bl = (o) => ({ id: randomUUID(), tarikh: `${Y}-01-01`, kategori_id: kat[0].id, perihal: 'Sewa dewan CONTOH', penerima: 'Syarikat Contoh', jumlah_sen: 25000, ...o });
for (const k of ['admin', 'ydp', 'su', 'guru']) { r = await S[k].post('/api/belanja', bl()); assert.equal(r.status, 403, k); } r = await S.guru.get('/api/belanja'); assert.equal(r.status, 403); ok('hanya Bendahari merekod; guru tidak boleh lihat senarai');
for (const o of [{ jumlah_sen: 0 }, { jumlah_sen: -1 }, { jumlah_sen: 1.5 }, { tarikh: '2099-01-01' }, { perihal: '' }, { kategori_id: 999 }, { id: 'x' }]) { r = await S.bendahari.post('/api/belanja', bl(o)); assert.equal(r.status, 400, JSON.stringify(o)); } ok('input tidak sah ditolak');
const e1 = bl({ perihal: '=HYPERLINK("x") Sewa', fail: { nama_asal: 'r.pdf', data_base64: PDF_B64 } }); r = await S.bendahari.post('/api/belanja', e1); assert.equal(r.status, 201, JSON.stringify(r.data)); assert.match(r.data.no_belanja, /^BL-\d{4}-\d{6}$/); r = await S.bendahari.post('/api/belanja', e1); assert.equal(r.data.sudah, true); assert.ok(!sql('SELECT perihal FROM expenses')[0].perihal.startsWith('=')); ok('rekod dengan resit; hantar semula tidak berganda; formula dineutralkan');
r = await S.ydp.get(`/api/belanja/${e1.id}/fail`); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/pdf'); r = await S.guru.get(`/api/belanja/${e1.id}/fail`); assert.equal(r.status, 403); ok('resit belanja: pengurusan sahaja');
r = await S.bendahari.post('/api/belanja', bl({ fail: { nama_asal: 'x.png', data_base64: btoa('<script>') } })); assert.equal(r.status, 415); ok('fail bukan JPEG/PNG/PDF ditolak');
const e2 = bl({ kategori_id: kat[1].id, jumlah_sen: 9000 }); await S.bendahari.post('/api/belanja', e2); r = await S.bendahari.post(`/api/belanja/${e2.id}/batal`, { sebab: '' }); assert.equal(r.status, 400); r = await S.bendahari.post(`/api/belanja/${e2.id}/batal`, { sebab: 'rekod berganda' }); assert.equal(r.status, 200); r = await S.bendahari.post(`/api/belanja/${e2.id}/batal`, { sebab: 'rekod berganda' }); assert.equal(r.status, 409);
r = await S.su.get('/api/belanja'); assert.equal(r.data.total, 2); assert.equal(r.data.jumlah_sen, 25000); ok('batal dengan sebab: rekod kekal, tidak dikira');
r = await S.ydp.get(`/api/reports/belanja?dari=${Y}-01-01&hingga=${Y}-12-31`); assert.equal(r.data.ringkasan.at(-1)[1], 250); ok('laporan belanja = senarai');

console.log('Kewangan untuk ahli');
sql("UPDATE gateway_events SET payment_id=NULL; DELETE FROM payment_items; DELETE FROM receipts; UPDATE fee_dues SET payment_id=NULL; DELETE FROM payments; DELETE FROM fee_dues");
await S.admin.put(`/api/fee-rates/${Y}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 500 }); await S.admin.post(`/api/fee-rates/${Y}/jana`, {});
r = await S.bendahari.post('/api/payments/rekod', { cara: 'Tunai', tarikh: `${Y}-01-01`, tahun: Y, items: [{ id: randomUUID(), member_id: U.guru.member, jumlah_sen: 5000 }, { id: randomUUID(), member_id: U.guru2.member, jumlah_sen: 2000 }] }); assert.ok(r.data.hasil.every((h) => h.ok));
r = await S.guru.get('/api/kewangan'); assert.equal(r.status, 200); assert.deepEqual(r.data.items, []); assert.equal(r.data.boleh_draf, false); r = await S.guru.get(`/api/kewangan/${Y}/draf`); assert.equal(r.status, 403); r = await S.anon.get('/api/kewangan'); assert.equal(r.status, 401); ok('belum diterbitkan: ahli tidak nampak apa-apa; draf 403; tanpa sesi 401');
// dua tuntutan dibayar: di bawah had 3, mesti bergabung dalam Lain-lain
const ct = sql('SELECT id FROM claim_types LIMIT 1')[0].id;
const tun = (n) => sql(`INSERT INTO claims (id, no_tuntutan, member_id, claim_type_id, status, tarikh_kejadian, jumlah_diluluskan_sen, bayar_tarikh) VALUES ('t${n}', 'TN-UJI-${n}', '${U.guru.member}', ${ct}, 'Dibayar', '${Y}-01-01', 10000, '${Y}-01-01')`);
tun(1); tun(2);
r = await S.bendahari.get(`/api/kewangan/${Y}/draf`); assert.equal(r.status, 200, JSON.stringify(r.data)); let d = r.data.data; assert.equal(d.jumlah_kutipan, 7000); assert.equal(d.kutipan_bulanan[0], 7000); assert.equal(d.jumlah_belanja, 45000); assert.equal(d.beza, -38000); assert.ok(!d.belanja.some((b) => /Kebajikan/.test(b.nama))); assert.equal(d.belanja.find((b) => b.nama === 'Lain-lain').sen, 20000); assert.ok(r.data.nota.length >= 1); ok('kurang 3 tuntutan: digabung dalam Lain-lain, Bendahari diberitahu');
tun(3); r = await S.bendahari.get(`/api/kewangan/${Y}/draf`); d = r.data.data; assert.equal(d.belanja.find((b) => b.nama === 'Kebajikan ahli').sen, 30000); ok('3 tuntutan: dipapar sebagai Kebajikan ahli');
const nAhli = sql(`SELECT COUNT(DISTINCT member_id) AS n FROM fee_dues WHERE tahun=${Y}`)[0].n; if (nAhli >= 10) assert.equal(d.status_ahli.jelas + d.status_ahli.sebahagian + d.status_ahli.belum, 100); else assert.equal(d.status_ahli, null); ok(`status ahli: ${nAhli} ahli, ${nAhli >= 10 ? 'peratus berjumlah 100' : 'disembunyikan (< 10)'}`);
// Carta gabungan: ikut tahun yuran, termasuk rekod lama tanpa tarikh bayar
assert.equal(d.yuran_tahun_sen, 7000);
await S.admin.put(`/api/fee-rates/${Y - 1}`, { kadar_tahunan_sen: 5000 }); await S.admin.post(`/api/fee-rates/${Y - 1}/jana`, {});
sql(`UPDATE fee_dues SET status='Dibayar', dibayar_sen=jumlah_sen, cara_bayar='Import' WHERE tahun=${Y - 1} AND member_id='${U.guru.member}'`);
const lama = sql(`SELECT COALESCE(SUM(dibayar_sen),0) AS s FROM fee_dues WHERE tahun=${Y - 1}`)[0].s; assert.ok(lama > 0);
r = await S.admin.get('/api/kewangan/draf'); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.deepEqual(r.data.items.map((x) => x.tahun), Array.from({ length: Y - 2019 }, (_, i) => 2020 + i)); assert.equal(r.data.items.at(-2).yuran_tahun_sen, lama); ok('gabungan: satu baris setiap tahun, rekod tanpa tarikh bayar dikira');
for (const x of r.data.items) { const s1 = (await S.ydp.get(`/api/kewangan/${x.tahun}/draf`)).data.data; for (const k of ['yuran_tahun_sen', 'jumlah_belanja', 'status_ahli']) assert.deepEqual(x[k], s1[k], `${x.tahun} ${k}`); } ok('gabungan = draf setiap tahun');
for (const k of ['guru', 'su']) { r = await S[k].get('/api/kewangan/draf'); assert.equal(r.status, 403, k); } r = await S.anon.get('/api/kewangan/draf'); assert.equal(r.status, 401); ok('gabungan draf: ahli dan SU 403, tanpa sesi 401');
r = await S.bendahari.post(`/api/kewangan/${Y}`, { jumlah_kutipan: d.jumlah_kutipan, jumlah_belanja: d.jumlah_belanja, yuran_tahun_sen: 1 }); assert.equal(r.status, 400); ok('terbit ditolak jika kutipan ikut tahun yuran sudah berubah');
for (const k of ['admin', 'ydp', 'su', 'guru']) { r = await S[k].post(`/api/kewangan/${Y}`, d); assert.equal(r.status, 403, k); } r = await S.bendahari.post(`/api/kewangan/${Y}`, { jumlah_kutipan: 1, jumlah_belanja: 1 }); assert.equal(r.status, 400); ok('terbit: Bendahari sahaja, angka mesti sama dengan draf');
r = await S.bendahari.post(`/api/kewangan/${Y}`, { jumlah_kutipan: d.jumlah_kutipan, jumlah_belanja: d.jumlah_belanja, yuran_tahun_sen: d.yuran_tahun_sen, catatan: 'Suku pertama' }); assert.equal(r.status, 200);
await S.bendahari.post('/api/belanja', bl({ jumlah_sen: 100 })); r = await S.guru.get('/api/kewangan'); assert.equal(r.data.items[0].jumlah_belanja, d.jumlah_belanja); assert.equal(r.data.items[0].catatan, 'Suku pertama'); assert.equal(r.data.items[0].yuran_tahun_sen, 7000); assert.equal(r.data.items.length, 1); ok('ahli nampak angka semasa diterbitkan; belanja baharu tidak masuk sehingga diterbit semula');
for (const t of ['CONTOH', 'Syarikat', U.guru.nama, U.guru.ic, 'BL-', 'member_id', 'perihal']) assert.ok(!r.text.includes(t), t); ok('respons ahli tiada nama, IC, perihal atau penerima');
r = await S.bendahari.req('DELETE', `/api/kewangan/${Y}`, {}); assert.equal(r.status, 200); r = await S.guru.get('/api/kewangan'); assert.equal(r.data.items.length, 0); ok('tarik balik');
done('Kewangan');
