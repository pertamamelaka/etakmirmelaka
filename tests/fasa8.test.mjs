// Ujian integrasi Fasa 8: laporan, dashboard (angka sepadan), audit log, tugas berjadual.
import { assert, ok, done, sql, seedUsers, loginAll, U, BASE } from './lib.mjs';

seedUsers();
const S = await loginAll();
let r;
const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const tahun = today.slice(0, 4);
const card = (d, k) => d.kad.find((x) => x.kunci === k);
const ring = (d, label) => d.ringkasan.find((x) => x[0] === label)?.[1];

console.log('Fasa 8: Akses laporan (8.1)');
r = await S.guru.get('/api/reports/tunggakan'); assert.equal(r.status, 403); r = await S.anon.get('/api/reports/guru'); assert.equal(r.status, 401); ok('guru 403, tanpa sesi 401');
r = await S.bendahari.get('/api/reports/aduan'); assert.equal(r.status, 403); r = await S.su.get('/api/reports/aduan'); assert.equal(r.status, 200); ok('laporan aduan: bendahari 403, SU dibenarkan');
r = await S.bendahari.get('/api/reports'); assert.ok(!r.data.items.some((x) => x.kunci === 'aduan') && r.data.items.some((x) => x.kunci === 'kutipan')); ok('senarai laporan ikut role');
r = await S.ydp.get('/api/reports/xyz'); assert.equal(r.status, 404); ok('jenis tidak wujud 404');

console.log('Fasa 8: Kandungan laporan');
r = await S.su.get('/api/reports/guru'); assert.equal(r.status, 200); assert.ok(r.data.baris.length > 0); assert.ok(r.data.baris.every((b) => !/^\d{12}$/.test(b.ic))); assert.ok(r.data.kolum.some((k) => k[0] === 'telefon'));
r = await S.bendahari.get('/api/reports/guru'); assert.ok(!r.data.kolum.some((k) => k[0] === 'telefon') && r.data.baris.every((b) => b.telefon === undefined)); ok('senarai guru: IC bertopeng; telefon hanya YDP/SU/Admin');
assert.equal(r.data.persatuan.nama_persatuan, 'Persatuan Guru Takmir Negeri Melaka'); ok('pengepala persatuan disertakan');
r = await S.ydp.get('/api/reports/kutipan?dari=2026-13-01'); assert.equal(r.status, 400); ok('tarikh tidak sah ditolak');
r = await S.bendahari.get(`/api/reports/kutipan?dari=2020-01-01&hingga=${today}`); assert.equal(r.status, 200);
const kutipanSemua = ring(r.data, 'Jumlah kutipan');
assert.equal(Math.round(r.data.baris.reduce((a, b) => a + b.jumlah, 0) * 100), Math.round(kutipanSemua * 100)); ok(`kutipan: jumlah baris = ringkasan (RM${kutipanSemua})`);
const dbK = sql(`SELECT COALESCE(SUM(jumlah_sen),0) AS s FROM payments WHERE status='Diluluskan' AND tarikh_bayar BETWEEN '2020-01-01' AND '${today}'`)[0].s;
assert.equal(Math.round(kutipanSemua * 100), dbK); ok('kutipan sepadan pangkalan data');
r = await S.admin.get('/api/reports/tunggakan'); const tg = r.data;
assert.equal(Math.round(tg.baris.reduce((a, b) => a + b.jumlah, 0) * 100), Math.round(ring(tg, 'Jumlah tunggakan') * 100)); assert.equal(tg.baris.length, ring(tg, 'Bilangan guru')); ok('tunggakan: baris = ringkasan');
const ym = Number(today.slice(0, 4)) * 100 + Number(today.slice(5, 7));
assert.equal(Math.round(ring(tg, 'Jumlah tunggakan') * 100), sql(`SELECT COALESCE(SUM(jumlah_sen-dibayar_sen),0) AS s FROM fee_dues WHERE status='Belum Bayar' AND tahun*100+bulan <= ${ym}`)[0].s); ok('tunggakan hanya bulan yang sudah sampai tempoh');
r = await S.admin.get('/api/reports/penyata?member_id=' + U.guru.member); assert.equal(r.status, 200); assert.ok(r.data.baris.length >= 12); const pt = ring(r.data, 'Tunggakan sehingga bulan ini');
r = await S.admin.get('/api/reports/penyata'); assert.equal(r.status, 400); ok('penyata guru; tanpa guru 400');
r = await S.admin.get('/api/reports/resit?dari=2020-01-01'); assert.equal(r.data.baris.length, sql(`SELECT COUNT(*) AS n FROM receipts WHERE tarikh_resit >= '2020-01-01' AND tarikh_resit <= '${today}'`)[0].n); ok('senarai resit lengkap');
r = await S.ydp.get('/api/reports/tuntutan'); assert.ok(r.data.baris.every((b) => b.status !== 'Draf')); ok('laporan tuntutan tanpa draf');

console.log('Fasa 8: Dashboard sepadan dengan laporan (8.3)');
r = await S.admin.get('/api/dashboard'); const da = r.data;
assert.equal(card(da, 'tunggakan').nilai, Math.round(ring(tg, 'Jumlah tunggakan') * 100)); assert.equal(card(da, 'guru_tunggak').nilai, ring(tg, 'Bilangan guru')); ok('tunggakan dashboard = laporan');
r = await S.admin.get(`/api/reports/kutipan?dari=${tahun}-01-01&hingga=${today}`);
assert.equal(card(da, 'kutipan_tahun').nilai, Math.round(ring(r.data, 'Jumlah kutipan') * 100)); ok('kutipan tahun ini dashboard = laporan');
r = await S.guru.get('/api/dashboard'); assert.equal(card(r.data, 'tunggakan_saya').nilai, Math.round(pt * 100)); assert.ok(!card(r.data, 'tunggakan')); ok('guru: tunggakan saya = penyata; tiada angka keseluruhan');
r = await S.bendahari.get('/api/dashboard'); assert.ok(card(r.data, 'menunggu_kelulusan') && card(r.data, 'tuntutan_menunggu') && card(r.data, 'kutipan_bulan')); assert.ok(!card(r.data, 'aduan_baharu')); ok('bendahari: kelulusan, tuntutan, kutipan bulan; tiada aduan');
r = await S.su.get('/api/dashboard'); assert.ok(card(r.data, 'aduan_baharu') && !card(r.data, 'kutipan_tahun')); ok('SU: aduan baharu; tiada kutipan');
sql("INSERT INTO settings (kunci, nilai) VALUES ('bayarcash_token_tamat', date('now','+10 days')) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai");
r = await S.admin.get('/api/dashboard'); assert.ok(r.data.amaran.some((a) => /Token Bayarcash akan tamat/.test(a.mesej))); ok('amaran token Bayarcash hampir tamat');
r = await S.guru.get('/api/dashboard'); assert.ok(r.data.amaran.every((a) => a.pautan === 'profil')); ok('guru tiada amaran sistem (hanya peringatan profil sendiri)');

console.log('Fasa 8: Audit log (8.4)');
r = await S.su.get('/api/audit'); assert.equal(r.status, 403); r = await S.ydp.get('/api/audit'); assert.equal(r.status, 200); assert.ok(r.data.items.length > 0 && r.data.jenis_tindakan.includes('LOGIN_BERJAYA')); ok('audit: YDP/Admin sahaja');
r = await S.admin.get('/api/audit?tindakan=LIHAT_LAPORAN'); assert.ok(r.data.items.length > 0 && r.data.items.every((x) => x.tindakan === 'LIHAT_LAPORAN')); ok('setiap jana laporan direkod; tapis tindakan');
r = await S.admin.get('/api/reports/guru?eksport=xlsx'); r = await S.admin.get('/api/audit?tindakan=EKSPORT_LAPORAN'); assert.ok(r.data.items[0].ringkasan.includes('xlsx')); ok('eksport direkod');
r = await S.admin.get(`/api/audit?pengguna=${encodeURIComponent('BADRUL')}&dari=${today}&hingga=${today}`); assert.ok(r.data.items.every((x) => x.pengguna.includes('BADRUL'))); ok('tapis pengguna + tarikh');
r = await S.admin.get('/api/audit?pengguna=' + encodeURIComponent("%' OR 1=1 --")); assert.equal(r.data.total, 0); ok('carian selamat daripada injeksi');
assert.equal(JSON.stringify(sql("SELECT ringkasan FROM audit_log WHERE ringkasan LIKE '%Ujian#Kata1%'")), '[]'); ok('tiada kata laluan dalam audit log');

console.log('Fasa 8: Tugas berjadual');
sql("INSERT INTO sessions (token_hash, user_id, expires_at) SELECT 'lama-ujian', id, '2020-01-01T00:00:00Z' FROM users LIMIT 1; INSERT OR REPLACE INTO login_attempts (kunci, bil, mula) VALUES ('ujian-lama', 3, '2020-01-01T00:00:00Z')");
const res = await fetch(BASE + '/cdn-cgi/handler/scheduled?cron=17+19+*+*+*');
assert.equal(res.status, 200);
await new Promise((x) => setTimeout(x, 1500));
assert.equal(sql("SELECT COUNT(*) AS n FROM sessions WHERE token_hash='lama-ujian'")[0].n, 0); assert.equal(sql("SELECT COUNT(*) AS n FROM login_attempts WHERE kunci='ujian-lama'")[0].n, 0);
assert.ok(sql("SELECT COUNT(*) AS n FROM audit_log WHERE tindakan='TUGAS_BERJADUAL'")[0].n >= 1); ok('cron: sesi tamat + cubaan lama dibersihkan, direkod');
done('Fasa 8');
