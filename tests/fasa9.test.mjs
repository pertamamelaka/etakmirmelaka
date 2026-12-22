// Ujian integrasi Fasa 9 (add-on): semak resit awam (F-18), peringatan WhatsApp (F-19).
import { assert, ok, done, sql, seedUsers, loginAll, U, Client } from './lib.mjs';

seedUsers();
const S = await loginAll();
let r;
sql("DELETE FROM settings WHERE kunci IN ('addon_semak_resit','addon_whatsapp'); DELETE FROM login_attempts WHERE kunci LIKE 'semak:%'");
const rc = sql("SELECT r.kod_semakan, r.no_resit, m.nama, m.ic_no FROM receipts r JOIN payments p ON p.id=r.payment_id JOIN members m ON m.id=p.member_id WHERE p.status='Diluluskan' LIMIT 1")[0];
assert.ok(rc, 'perlu sekurang-kurangnya satu resit (jalankan fasa4 dahulu)');

console.log('Fasa 9: Semak resit awam (9.1)');
const anon = new Client();
r = await anon.post('/api/public/semak-resit', { kod: rc.kod_semakan.toLowerCase().replace(/(.{5})/, '$1-') });
assert.equal(r.status, 200); assert.equal(r.data.sah, true); assert.equal(r.data.resit.no_resit, rc.no_resit); ok('tanpa log masuk: kod sah (huruf kecil/sengkang diterima)');
const body = JSON.stringify(r.data);
assert.ok(!body.includes(rc.ic_no) && !body.includes(rc.ic_no.slice(-4)) && !body.includes(rc.nama)); assert.ok(r.data.resit.nama.startsWith(rc.nama.split(' ')[0])); ok(`tiada IC; nama bertopeng (${r.data.resit.nama})`);
r = await anon.post('/api/public/semak-resit', { kod: 'ZZZZZZZZZZ' }); assert.equal(r.data.sah, false); assert.ok(!r.data.resit); ok('kod salah: tidak dijumpai');
r = await anon.post('/api/public/semak-resit', { kod: "' OR 1=1--" }); assert.equal(r.status, 400); ok('input pelik ditolak (400)');
r = await anon.post('/api/public/semak-resit', { kod: 'ABCDEFGHJK' }, { Origin: 'https://jahat.example' }); assert.equal(r.status, 403); ok('Origin asing ditolak');
const spam = new Client();
let blocked = false;
for (let i = 0; i < 20; i++) { r = await spam.post('/api/public/semak-resit', { kod: 'ABCDEFGHJ' + 'K' }); if (r.status === 429) { blocked = true; break; } }
assert.ok(blocked); r = await spam.post('/api/public/semak-resit', { kod: rc.kod_semakan }); assert.equal(r.status, 429); ok('had kadar: disekat selepas 15 semakan / 5 minit (429)');
r = await anon.post('/api/public/semak-resit', { kod: rc.kod_semakan }); assert.equal(r.status, 200); ok('IP lain tidak terjejas');
r = await S.admin.put('/api/settings', { addon_semak_resit: '0' }); assert.equal(r.status, 200);
r = await anon.post('/api/public/semak-resit', { kod: rc.kod_semakan }); assert.equal(r.status, 404); r = await anon.get('/api/config'); assert.equal(r.data.semak_resit, false); ok('add-on boleh dimatikan di Tetapan (404)');
await S.admin.put('/api/settings', { addon_semak_resit: '1' });

console.log('Fasa 9: Peringatan WhatsApp (9.2)');
sql(`UPDATE members SET no_telefon='0123456789' WHERE id='${U.guru2.member}'`);
r = await S.guru.post(`/api/members/${U.guru2.member}/peringatan-wa`); assert.equal(r.status, 403);
r = await S.su.post(`/api/members/${U.guru2.member}/peringatan-wa`); assert.equal(r.status, 403); ok('hanya Admin dan Bendahari (guru/SU 403)');
r = await S.bendahari.post(`/api/members/${U.guru2.member}/peringatan-wa`); assert.equal(r.status, 200);
assert.ok(r.data.url.startsWith('https://wa.me/60123456789?text=')); const teks = decodeURIComponent(r.data.url.split('text=')[1]);
assert.ok(teks.includes(U.guru2.nama) && /RM\d+\.\d{2}/.test(teks) && !teks.includes(U.guru2.ic)); ok('pautan wa.me dengan nama, tunggakan, tanpa IC');
r = await S.admin.get('/api/audit?tindakan=PERINGATAN_WHATSAPP'); assert.ok(r.data.items.length >= 1); ok('klik peringatan direkod');
sql(`UPDATE members SET no_telefon=NULL WHERE id='${U.guru2.member}'`);
r = await S.admin.post(`/api/members/${U.guru2.member}/peringatan-wa`); assert.equal(r.data.ada_telefon, false); assert.equal(r.data.url, null); ok('tiada telefon: tiada pautan, teks untuk disalin');
r = await S.bendahari.get('/api/reports/tunggakan'); assert.ok(r.data.baris[0].member_id); ok('laporan tunggakan sertakan member_id untuk butang');
await S.admin.put('/api/settings', { addon_whatsapp: '0' }); r = await S.admin.post(`/api/members/${U.guru2.member}/peringatan-wa`); assert.equal(r.status, 404);
await S.admin.put('/api/settings', { addon_whatsapp: '1' }); ok('add-on WhatsApp boleh dimatikan');
done('Fasa 9');
