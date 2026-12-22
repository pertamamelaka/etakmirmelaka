// Ujian integrasi Fasa 5: bayaran online Bayarcash (mock API tempatan, checksum sebenar).
import { assert, ok, done, sql, seedUsers, loginAll, U, BASE, png1x1 } from './lib.mjs';
import { hmacSha256Hex } from '../src/lib/crypto.js';
import { paymentIntentChecksum } from '../src/lib/bayarcash.js';

const SECRET = 'mock-secret-key-0123456789';
const MOCK = `http://127.0.0.1:${process.env.MOCK_BC_PORT || 8791}`;
seedUsers();
const S = await loginAll();
const YR = 2022;
await S.admin.put(`/api/fee-rates/${YR}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 500 }); await S.admin.post(`/api/fee-rates/${YR}/jana`, {});
const mids = `'${U.guru.member}','${U.guru2.member}'`;
sql(`DELETE FROM receipts WHERE payment_id IN (SELECT id FROM payments WHERE member_id IN (${mids}) AND tahun=${YR} OR id IN (SELECT payment_id FROM fee_dues WHERE tahun=${YR} AND member_id IN (${mids})));
     UPDATE fee_dues SET status='Belum Bayar', dibayar_sen=0, payment_id=NULL, cara_bayar=NULL, tarikh_bayar=NULL, catatan=NULL WHERE member_id IN (${mids}) AND tahun=${YR};`);
const dues = (m, months) => sql(`SELECT id FROM fee_dues WHERE member_id='${m}' AND tahun=${YR} AND bulan IN (${months.join(',')}) ORDER BY bulan`).map((x) => x.id);
const mock = (path, body) => fetch(MOCK + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());
const FIELDS = ['record_type', 'transaction_id', 'exchange_reference_number', 'exchange_transaction_id', 'order_number', 'currency', 'amount', 'payer_name', 'payer_email', 'payer_bank_name', 'status', 'status_description', 'datetime'];
async function callback(order, amount, status, secret = SECRET) {
  const f = { record_type: 'transaction', transaction_id: 'trx_x', exchange_reference_number: '1', exchange_transaction_id: '2', order_number: order, currency: 'MYR', amount, payer_name: 'X', payer_email: 'x@y.my', payer_bank_name: 'Bank', status: String(status), status_description: 'x', datetime: '2026-01-01 10:00:00' };
  f.checksum = await hmacSha256Hex(secret, FIELDS.slice().sort().map((k) => f[k]).join('|'));
  return fetch(BASE + '/api/gateway/callback', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(f) });
}
const pay = (id) => sql(`SELECT status FROM payments WHERE id='${id}'`)[0].status;
const ev = (o) => sql(`SELECT status_sahih, ralat FROM gateway_events WHERE order_no='${o}'`)[0];
let r;

console.log('Fasa 5: Cipta bayaran online (5.1)');
r = await S.guru.get('/api/settings/umum'); assert.equal(r.data.settings.online_tersedia, true); ok('bayaran online tersedia (mock tempatan)');
const d12 = dues(U.guru.member, [1, 2]);
r = await S.guru.post('/api/payments/online', { skop: 'Bulanan', due_ids: d12, payer_email: '', payer_telefon: '123' }); assert.equal(r.status, 400); assert.ok(r.data.ralat.payer_email && r.data.ralat.payer_telefon); ok('email dan telefon pembayar wajib/sah');
await S.admin.put(`/api/fee-rates/${YR}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 50, sebab: 'ujian kadar' });
r = await S.guru.post('/api/payments/online', { skop: 'Bulanan', due_ids: [d12[0]], payer_email: 'a@b.my', payer_telefon: '0123456789' }); assert.equal(r.status, 400); ok('jumlah bawah RM1.00 ditolak');
await S.admin.put(`/api/fee-rates/${YR}`, { kadar_tahunan_sen: 5000, kadar_bulanan_sen: 500, sebab: 'ujian kadar' });
r = await S.guru.post('/api/payments/online', { skop: 'Bulanan', due_ids: d12, payer_email: 'Ahmad@Contoh.my', payer_telefon: '012-3456789', jumlah_sen: 100 });
assert.equal(r.status, 201, JSON.stringify(r.data)); const p1 = r.data.id; const o1 = r.data.rujukan; assert.match(r.data.url, /^http:\/\/127\.0\.0\.1:\d+\/pay\//);
ok(`intent dicipta: ${o1}, URL bayaran dipulangkan`);
const intent = (await mock('/__intents'))[o1];
assert.equal(intent.body.amount, '10.00'); assert.equal(intent.body.payer_email, 'ahmad@contoh.my'); assert.match(intent.idem, /^[0-9a-f-]{36}$/);
assert.equal(intent.body.checksum, await paymentIntentChecksum(SECRET, intent.body)); assert.match(intent.body.callback_url, /\/api\/gateway\/callback$/);
ok('payload intent: amount "10.00" (server), checksum betul, idempotency key UUID, callback_url betul');
assert.equal(pay(p1), 'Menunggu Bayaran'); assert.ok(sql(`SELECT status FROM fee_dues WHERE id IN ('${d12.join("','")}')`).every((x) => x.status === 'Menunggu Pengesahan')); ok('bayaran Menunggu Bayaran, bulan dikunci (Menunggu Pengesahan)');
r = await S.guru.post('/api/payments/online', { skop: 'Bulanan', due_ids: d12, payer_email: 'a@b.my', payer_telefon: '0123456789' }); assert.equal(r.status, 409); ok('bulan yang sama tidak boleh dibayar dua kali serentak');

console.log('Fasa 5: Callback (5.2)');
let res = await callback(o1, '10.00', 3, 'rahsia-palsu'); assert.equal(res.status, 400); assert.equal(pay(p1), 'Menunggu Bayaran'); assert.ok(/checksum/.test(ev(o1).ralat)); ok('callback checksum palsu: 400, direkod, tiada perubahan');
res = await fetch(BASE + '/api/gateway/callback', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://jahat.example' }, body: 'order_number=../../x' }); assert.equal(res.status, 400); ok('order_number tidak sah ditolak');
res = await callback(o1, '10.00', 3); assert.equal(res.status, 200); assert.equal(pay(p1), 'Menunggu Bayaran'); ok('callback sah kata "berjaya" tetapi API belum sahkan: TIDAK ditanda berjaya');
await mock('/__set', { order_number: o1, status: 3, amount: 1.0 });
await callback(o1, '10.00', 3); assert.equal(pay(p1), 'Menunggu Bayaran'); assert.equal(ev(o1).status_sahih, 'Tidak Sepadan'); ok('API status 3 tetapi jumlah RM1 != RM10: Tidak Sepadan, tiada perubahan');
await mock('/__set', { order_number: o1, status: 3, amount: 10 });
res = await callback(o1, '10.00', 3); assert.equal(res.status, 200); assert.equal(pay(p1), 'Diluluskan');
const [rc] = sql(`SELECT no_resit, dikeluarkan_oleh FROM receipts WHERE payment_id='${p1}'`); assert.equal(rc.dikeluarkan_oleh, 'SISTEM'); assert.equal(ev(o1).status_sahih, 'Berjaya');
assert.ok(sql(`SELECT status FROM fee_dues WHERE id IN ('${d12.join("','")}')`).every((x) => x.status === 'Dibayar')); ok(`API sahkan status 3 + order + jumlah: Diluluskan, resit ${rc.no_resit}, bulan Dibayar`);
await Promise.all([callback(o1, '10.00', 3), callback(o1, '10.00', 3), callback(o1, '10.00', 3)]);
assert.equal(sql(`SELECT COUNT(*) AS n FROM receipts WHERE payment_id='${p1}'`)[0].n, 1); ok('callback berulang/serentak (x3): tiada resit kedua');
await callback(o1, '10.00', 3, 'palsu'); assert.equal(ev(o1).status_sahih, 'Berjaya'); ok('callback palsu selepas berjaya tidak menimpa status akhir');
res = await fetch(BASE + `/api/gateway/return?order_number=${o1}&status=3`, { redirect: 'manual' }); assert.equal(res.status, 302); assert.equal(res.headers.get('location'), `/#/status-bayaran/${p1}`); ok('return_url: 302 ke S-13 (status dalam URL tidak dipercayai)');

console.log('Fasa 5: Semak status, gagal, batal (5.3, 5.4)');
const d3 = dues(U.guru.member, [3]);
r = await S.guru.post('/api/payments/online', { skop: 'Bulanan', due_ids: d3, payer_email: 'a@b.my', payer_telefon: '0123456789' }); const p2 = r.data.id; const o2 = r.data.rujukan;
r = await S.guru2.post(`/api/payments/${p2}/semak`, {}); assert.equal(r.status, 404); ok('guru lain semak status bayaran ini: 404');
r = await S.guru.post(`/api/payments/${p2}/semak`, {}); assert.equal(r.data.status, 'Menunggu Bayaran'); ok('semak status: tiada transaksi -> kekal Menunggu Bayaran');
await mock('/__set', { order_number: o2, status: 2 }); await new Promise((x) => setTimeout(x, 5200));
r = await S.guru.post(`/api/payments/${p2}/semak`, {}); assert.equal(r.data.status, 'Gagal'); assert.equal(sql(`SELECT status FROM fee_dues WHERE id='${d3[0]}'`)[0].status, 'Belum Bayar'); ok('status 2 FAILED -> Gagal, bulan dilepaskan');
await mock('/__set', { order_number: o2, status: 3, amount: 5 });
await callback(o2, '5.00', 3); assert.equal(pay(p2), 'Diluluskan'); ok('pembayar cuba semula dan berjaya selepas Gagal: bulan dituntut semula, Diluluskan');
const d4 = dues(U.guru.member, [4]);
r = await S.guru.post('/api/payments/online', { skop: 'Bulanan', due_ids: d4, payer_email: 'a@b.my', payer_telefon: '0123456789' }); const p3 = r.data.id; const o3 = r.data.rujukan;
await mock('/__set', { order_number: o3, status: 4 }); await callback(o3, '5.00', 4); assert.equal(pay(p3), 'Dibatalkan'); ok('status 4 CANCELLED -> Dibatalkan');
r = await S.guru.post('/api/payments/online', { skop: 'Bulanan', due_ids: d4, payer_email: 'a@b.my', payer_telefon: '0123456789' }); const p4 = r.data.id;
r = await S.guru.post(`/api/payments/${p4}/batal`, {}); assert.equal(r.data.status, 'Dibatalkan'); assert.equal(sql(`SELECT status FROM fee_dues WHERE id='${d4[0]}'`)[0].status, 'Belum Bayar'); ok('guru batal bayaran online belum selesai: bulan dilepaskan');
r = await S.guru.post(`/api/payments/${p4}/batal`, {}); assert.equal(r.status, 409); ok('batal kali kedua: 409');

console.log('Fasa 5: Konflik + intent gagal');
const d5 = dues(U.guru.member, [5]);
r = await S.guru.post('/api/payments/online', { skop: 'Bulanan', due_ids: d5, payer_email: 'a@b.my', payer_telefon: '0123456789' }); const p5 = r.data.id; const o5 = r.data.rujukan;
await S.guru.post(`/api/payments/${p5}/batal`, {});
r = await S.guru.post('/api/payments/manual', { skop: 'Bulanan', due_ids: d5, tarikh_bayar: '2026-01-01', slip: { nama_asal: 's.png', data_base64: png1x1() } }); assert.equal(r.status, 201);
await mock('/__set', { order_number: o5, status: 3, amount: 5 }); await callback(o5, '5.00', 3);
assert.equal(pay(p5), 'Dibatalkan'); assert.equal(ev(o5).status_sahih, 'Tidak Sepadan'); assert.match(ev(o5).ralat, /semakan manual/); ok('bayaran berjaya tetapi bulan sudah dalam bayaran lain: tidak ditanda dua kali, ditanda untuk semakan admin');
await mock('/__fail', { on: true });
const d6 = dues(U.guru.member, [6]);
r = await S.guru.post('/api/payments/online', { skop: 'Bulanan', due_ids: d6, payer_email: 'a@b.my', payer_telefon: '0123456789' }); assert.equal(r.status, 502);
assert.equal(sql(`SELECT status FROM fee_dues WHERE id='${d6[0]}'`)[0].status, 'Belum Bayar'); ok('payment intent gagal: 502, bulan tidak terkunci');
await mock('/__fail', { on: false });

console.log('Fasa 5: S-31');
r = await S.guru.get('/api/gateway/events'); assert.equal(r.status, 403); r = await S.bendahari.get('/api/gateway/events'); assert.equal(r.status, 200); assert.ok(r.data.total >= 5); ok('S-31: bendahari baca, guru 403');
r = await S.bendahari.post(`/api/gateway/events/${o5}/proses`, {}); assert.equal(r.status, 403); r = await S.admin.post(`/api/gateway/events/${o5}/proses`, {}); assert.equal(r.status, 200); ok('proses semula: admin sahaja');
const acts = Object.fromEntries(sql("SELECT tindakan, COUNT(*) AS n FROM audit_log WHERE tindakan LIKE '%ONLINE%' OR tindakan='PROSES_SEMULA_GATEWAY' GROUP BY tindakan").map((a) => [a.tindakan, a.n]));
assert.ok(acts.MULA_BAYARAN_ONLINE && acts.BAYARAN_ONLINE_BERJAYA && acts.BAYARAN_ONLINE_GAGAL && acts.BATAL_BAYARAN_ONLINE && acts.PROSES_SEMULA_GATEWAY); ok('audit bayaran online lengkap');

done('Fasa 5');
