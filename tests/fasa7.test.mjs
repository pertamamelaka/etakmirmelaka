// Ujian integrasi Fasa 7: Tuntutan (F-11) dan Tetapan (S-27).
import { assert, ok, done, sql, seedUsers, loginAll, PDF_B64, png1x1 } from './lib.mjs';

seedUsers();
const S = await loginAll();
let r;
const hariIni = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

console.log('Fasa 7: Jenis tuntutan & tetapan (7.1, S-27)');
r = await S.guru.post('/api/claim-types', { nama: 'Bencana' }); assert.equal(r.status, 403); ok('guru tidak boleh tambah jenis tuntutan');
const nama = 'Bencana ' + Date.now();
r = await S.admin.post('/api/claim-types', { nama, had_maksimum: 500, syarat: 'Rumah rosak akibat banjir', dokumen_diperlukan: 'Gambar kerosakan, laporan polis' }); assert.equal(r.status, 201); const tBencana = r.data.id; ok('admin tambah jenis baharu tanpa ubah kod');
r = await S.admin.post('/api/claim-types', { nama }); assert.equal(r.status, 409); ok('nama jenis pendua ditolak (409)');
r = await S.admin.post('/api/claim-types', { nama: 'X ' + Date.now(), kadar_tetap: 600, had_maksimum: 500 }); assert.equal(r.status, 400); ok('kadar tetap > had ditolak');
const tWad = sql("SELECT id FROM claim_types WHERE nama='Masuk Wad'")[0].id;
r = await S.admin.put('/api/claim-types/' + tWad, { nama: 'Masuk Wad', kadar_tetap: 200, perlu_persetujuan_kesihatan: true, dokumen_diperlukan: 'Surat hospital' }); assert.equal(r.status, 200); ok('admin kemas kini Masuk Wad: kadar tetap RM200');
r = await S.guru.get('/api/claim-types'); assert.ok(r.data.items.some((t) => t.id === tBencana)); ok('guru nampak jenis aktif');
r = await S.admin.get('/api/settings'); assert.equal(r.status, 200); assert.ok('maklumat_bank' in r.data.settings); r = await S.bendahari.get('/api/settings'); assert.equal(r.status, 403); ok('tetapan: admin sahaja');
r = await S.admin.put('/api/settings', { maklumat_bank: 'Bank Islam 1234567890 (PGTM)', no_pendaftaran: 'PPM-001-04-2020', bayarcash_token_tamat: '2027-06-30' }); assert.equal(r.status, 200);
r = await S.admin.put('/api/settings', { bayarcash_token_tamat: '30/06/2027' }); assert.equal(r.status, 400);
r = await S.admin.put('/api/settings', { nama_persatuan: '=HYPERLINK("x")' }); assert.equal(r.status, 200); assert.ok(!sql("SELECT nilai FROM settings WHERE kunci='nama_persatuan'")[0].nilai.startsWith('='));
sql("UPDATE settings SET nilai='Persatuan Guru Takmir Negeri Melaka' WHERE kunci='nama_persatuan'");
ok('simpan tetapan; tarikh salah ditolak; formula dineutralkan');

console.log('Fasa 7: Borang tuntutan (7.2)');
r = await S.guru.post('/api/claims', { claim_type_id: tWad, tarikh_kejadian: '2099-01-01', butiran: 'pendek' }); assert.equal(r.status, 400); assert.ok(r.data.ralat.tarikh_kejadian && r.data.ralat.butiran); ok('validasi tarikh masa hadapan dan butiran');
r = await S.guru.post('/api/claims', { claim_type_id: tWad, tarikh_kejadian: hariIni, butiran: 'Dimasukkan ke wad Hospital Melaka 3 hari.' }); assert.equal(r.status, 400); assert.equal(r.data.kod, 'PERLU_PERSETUJUAN_KESIHATAN'); ok('jenis kesihatan tanpa persetujuan ditolak');
r = await S.guru.post('/api/claims', { claim_type_id: tWad, tarikh_kejadian: hariIni, butiran: 'Dimasukkan ke wad Hospital Melaka 3 hari.', jumlah_dituntut: 999, persetujuan_kesihatan: true, lampiran: { nama_asal: 'surat-hospital.pdf', data_base64: PDF_B64 } });
assert.equal(r.status, 201); assert.match(r.data.no_tuntutan, /^TN-\d{4}-\d{4}$/); const c1 = r.data.id; ok(`guru cipta draf + lampiran: ${r.data.no_tuntutan}`);
assert.equal(sql(`SELECT jumlah_dituntut_sen AS j FROM claims WHERE id='${c1}'`)[0].j, 20000); ok('kadar tetap mengatasi jumlah yang diisi (RM200)');
assert.ok(sql(`SELECT COUNT(*) AS n FROM consents c JOIN users u ON u.id=c.user_id WHERE u.ic_no='800101045001' AND c.jenis='kesihatan'`)[0].n >= 1); ok('persetujuan kesihatan direkod dalam consents');
r = await S.su.get('/api/claims/' + c1); assert.equal(r.status, 404); r = await S.su.get('/api/claims'); assert.ok(!r.data.items.some((c) => c.id === c1)); ok('draf tidak dilihat pengurusan');
r = await S.guru.post('/api/claims', { claim_type_id: tBencana, tarikh_kejadian: hariIni, butiran: 'Rumah dinaiki air banjir setinggi lutut.', jumlah_dituntut: 800 }); assert.equal(r.status, 400); assert.ok(r.data.ralat.jumlah_dituntut); ok('jumlah melebihi had ditolak');
r = await S.guru.post('/api/claims', { claim_type_id: tBencana, tarikh_kejadian: hariIni, butiran: 'Rumah dinaiki air banjir setinggi lutut.', jumlah_dituntut: 300 }); assert.equal(r.status, 201); const c2 = r.data.id;
r = await S.guru.post(`/api/claims/${c2}/tindakan`, { tindakan: 'Hantar' }); assert.equal(r.status, 400); assert.equal(r.data.kod, 'PERLU_LAMPIRAN'); ok('tidak boleh hantar tanpa lampiran');
r = await S.guru.post(`/api/claims/${c2}/lampiran`, { lampiran: { nama_asal: 'gambar.png', data_base64: png1x1() } }); assert.equal(r.status, 201); const f2 = r.data.id;
r = await S.guru2.post(`/api/claims/${c2}/lampiran`, { lampiran: { nama_asal: 'x.pdf', data_base64: PDF_B64 } }); assert.equal(r.status, 404); ok('tambah lampiran: pemohon sahaja (guru lain 404)');
r = await S.guru.put('/api/claims/' + c2, { claim_type_id: tBencana, tarikh_kejadian: hariIni, butiran: 'Rumah dinaiki air banjir setinggi pinggang.', jumlah_dituntut: 450 }); assert.equal(r.status, 200); ok('pemohon ubah draf');
r = await S.guru.post(`/api/claims/${c2}/lampiran`, { lampiran: { nama_asal: 'x.exe', data_base64: Buffer.from('MZ\x90\x00').toString('base64') } }); assert.equal(r.status, 415); ok('fail berbahaya ditolak (415)');

console.log('Fasa 7: Aliran kelulusan (7.3)');
r = await S.guru.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Hantar' }); assert.equal(r.status, 200); assert.equal(r.data.status, 'Dihantar'); ok('guru hantar: Dihantar');
r = await S.guru.put('/api/claims/' + c1, { claim_type_id: tWad, tarikh_kejadian: hariIni, butiran: 'Cuba ubah selepas hantar', persetujuan_kesihatan: true }); assert.equal(r.status, 409); ok('tidak boleh ubah selepas dihantar (409)');
r = await S.bendahari.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Sahkan' }); assert.equal(r.status, 409); ok('bendahari tidak boleh langkau peringkat SU (409)');
r = await S.ydp.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Lulus', jumlah_diluluskan: 200 }); assert.equal(r.status, 409); r = await S.guru2.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Semak' }); assert.equal(r.status, 404); r = await S.ydp.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Semak' }); assert.equal(r.status, 403); ok('YDP tidak boleh lulus sebelum disahkan (409); role salah 403; guru lain 404');
r = await S.su.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Pulang', catatan: 'x' }); assert.equal(r.status, 400); ok('Pulang wajib sebab');
r = await S.su.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Pulang', catatan: 'Sila lampirkan surat discaj.' }); assert.equal(r.data.status, 'Draf'); ok('SU pulang kepada guru: Draf');
r = await S.guru.post(`/api/claims/${c1}/lampiran`, { lampiran: { nama_asal: 'discaj.pdf', data_base64: PDF_B64 } }); assert.equal(r.status, 400); assert.equal(r.data.kod, 'PERLU_PERSETUJUAN_KESIHATAN'); ok('lampiran jenis kesihatan perlu persetujuan');
r = await S.guru.post(`/api/claims/${c1}/lampiran`, { persetujuan_kesihatan: true, lampiran: { nama_asal: 'discaj.pdf', data_base64: PDF_B64 } }); assert.equal(r.status, 201);
r = await S.guru.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Hantar' }); assert.equal(r.status, 200);
r = await S.su.get('/api/claims/' + c1); assert.deepEqual(r.data.boleh, ['Semak', 'Pulang']); ok('SU nampak tindakan yang dibenarkan (Semak, Pulang)');
r = await S.su.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Semak', catatan: 'Dokumen lengkap' }); assert.equal(r.data.status, 'Disemak');
r = await S.su.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Semak' }); assert.equal(r.status, 409); ok('SU semak: Disemak; tindakan berulang 409');
r = await S.bendahari.get('/api/claims/' + c1); assert.ok(r.data.yuran && 'bulan_tertunggak' in r.data.yuran); assert.ok(!/^\d{12}$/.test(r.data.tuntutan.ic)); ok('bendahari nampak ringkasan yuran pemohon; IC bertopeng');
const [x1, x2] = await Promise.all([
  S.bendahari.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Sahkan', catatan: 'Yuran lunas' }),
  S.bendahari.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Sahkan', catatan: 'Yuran lunas' }),
]);
assert.deepEqual([x1.status, x2.status].sort(), [200, 409]);
assert.equal(sql(`SELECT COUNT(*) AS n FROM claim_events WHERE claim_id='${c1}' AND tindakan='Sahkan'`)[0].n, 1); ok('dua klik serentak: satu berjaya, satu 409; satu event sahaja');
r = await S.ydp.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Lulus' }); assert.equal(r.status, 400); ok('Lulus wajib jumlah');
r = await S.ydp.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Lulus', jumlah_diluluskan: 200 }); assert.equal(r.data.status, 'Diluluskan'); ok('YDP lulus RM200');
r = await S.bendahari.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Bayar', bayar_tarikh: '2099-01-01', bayar_rujukan: 'FT123' }); assert.equal(r.status, 400);
r = await S.bendahari.post(`/api/claims/${c1}/tindakan`, { tindakan: 'Bayar', bayar_tarikh: hariIni, bayar_rujukan: 'IBG 778899' }); assert.equal(r.data.status, 'Dibayar'); ok('bendahari rekod bayaran: Dibayar');
r = await S.guru.get('/api/claims/' + c1);
assert.equal(r.data.tuntutan.status, 'Dibayar'); assert.deepEqual(r.data.sejarah.map((e) => e.tindakan), ['Hantar', 'Pulang', 'Hantar', 'Semak', 'Sahkan', 'Lulus', 'Bayar']);
assert.ok(r.data.sejarah.every((e) => e.oleh && e.masa)); assert.equal(r.data.yuran, null); ok('guru nampak status dan sejarah penuh (nama + masa setiap peringkat)');
assert.equal(sql(`SELECT COUNT(*) AS n FROM audit_log WHERE entiti_id='${c1}' AND tindakan LIKE 'TUNTUTAN_%'`)[0].n, 7); ok('setiap peralihan diaudit');

console.log('Fasa 7: Tolak, pengasingan tugas, akses');
r = await S.guru.post(`/api/claims/${c2}/tindakan`, { tindakan: 'Hantar' }); assert.equal(r.status, 200);
await S.su.post(`/api/claims/${c2}/tindakan`, { tindakan: 'Semak' }); await S.bendahari.post(`/api/claims/${c2}/tindakan`, { tindakan: 'Sahkan' });
r = await S.ydp.post(`/api/claims/${c2}/tindakan`, { tindakan: 'Lulus', jumlah_diluluskan: 600 }); assert.equal(r.status, 400); ok('lulus melebihi had ditolak');
r = await S.ydp.post(`/api/claims/${c2}/tindakan`, { tindakan: 'Tolak', catatan: 'Tidak memenuhi syarat keahlian.' }); assert.equal(r.data.status, 'Ditolak');
r = await S.bendahari.post(`/api/claims/${c2}/tindakan`, { tindakan: 'Bayar', bayar_tarikh: hariIni, bayar_rujukan: 'X12345' }); assert.equal(r.status, 409); ok('YDP tolak; tuntutan ditolak tidak boleh dibayar');
r = await S.su.post('/api/claims', { claim_type_id: tBencana, tarikh_kejadian: hariIni, butiran: 'Tuntutan oleh setiausaha sendiri.', jumlah_dituntut: 100, lampiran: { nama_asal: 'a.pdf', data_base64: PDF_B64 } }); const c3 = r.data.id;
await S.su.post(`/api/claims/${c3}/tindakan`, { tindakan: 'Hantar' });
r = await S.su.post(`/api/claims/${c3}/tindakan`, { tindakan: 'Semak' }); assert.equal(r.status, 403); assert.equal(r.data.kod, 'PENGASINGAN_TUGAS'); ok('SU tidak boleh semak tuntutan sendiri (PENGASINGAN_TUGAS)');
r = await S.admin.post(`/api/claims/${c3}/tindakan`, { tindakan: 'Semak' }); assert.equal(r.status, 403); ok('admin baca sahaja (403 untuk tindakan)');
r = await S.guru2.get('/api/claims/' + c1); assert.equal(r.status, 404); r = await S.guru2.get('/api/claims'); assert.ok(!r.data.items.some((c) => c.id === c1)); ok('guru lain tidak nampak tuntutan (IDOR 404)');
const fid = sql(`SELECT id FROM files WHERE kaitan_id='${c1}' LIMIT 1`)[0].id;
for (const k of ['guru', 'su', 'bendahari', 'ydp', 'admin']) { r = await S[k].get('/api/files/' + fid); assert.equal(r.status, 200, k); }
r = await S.guru2.get('/api/files/' + fid); assert.equal(r.status, 404); ok('lampiran: pemohon + SU/Bendahari/YDP/Admin; guru lain 404');
r = await S.guru.post('/api/claims', { claim_type_id: tBencana, tarikh_kejadian: hariIni, butiran: 'Draf rahsia belum dihantar.' }); const c4 = r.data.id;
r = await S.guru.post(`/api/claims/${c4}/lampiran`, { lampiran: { nama_asal: 'd.pdf', data_base64: PDF_B64 } }); const f4 = r.data.id;
r = await S.su.get('/api/files/' + f4); assert.equal(r.status, 404); ok('lampiran draf tidak boleh dibaca pengurusan');
r = await S.guru.del(`/api/claims/${c4}/lampiran/${f4}`); assert.equal(r.status, 200); assert.equal(sql(`SELECT COUNT(*) AS n FROM files WHERE id='${f4}'`)[0].n, 0); ok('pemohon buang lampiran draf');
r = await S.bendahari.get('/api/claims?status=menunggu'); assert.ok(r.data.items.every((c) => ['Disemak', 'Diluluskan'].includes(c.status))); ok('tapis "menunggu tindakan saya"');
r = await S.admin.put('/api/claim-types/' + tBencana, { nama, aktif: false }); assert.equal(r.status, 200);
r = await S.guru.post('/api/claims', { claim_type_id: tBencana, tarikh_kejadian: hariIni, butiran: 'Jenis tidak aktif lagi.' }); assert.equal(r.status, 400); ok('jenis tidak aktif tidak boleh dipilih');
assert.ok(f2);
done('Fasa 7');
