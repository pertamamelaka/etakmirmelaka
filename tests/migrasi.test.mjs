// Migrasi 001 pada skema lama berisi data: lajur, isian semula tepat hingga sen, dan skema akhir = schema.sql.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
let n = 0; const ok = (t) => { n++; console.log('  ✓', t); };
const baca = (f) => readFileSync(f, 'utf8');
const lama = new DatabaseSync(':memory:'); lama.exec(baca('tests/fixtures/schema-lama.sql'));
lama.exec(`INSERT INTO daerah (id, nama) VALUES (1, 'X') ON CONFLICT DO NOTHING; INSERT INTO members (id, ic_no, nama, daerah_id) VALUES ('m', '800101045001', 'UJIAN', 1)`);
// Keadaan production 22/12/2026: 22 jadual, jadual laman web belum dicipta.
lama.exec('DROP TABLE post_files; DROP TABLE posts'); assert.equal(lama.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().n, 22);
const due = lama.prepare('INSERT INTO fee_dues (id, member_id, tahun, bulan, jumlah_sen, status, payment_id) VALUES (?,?,?,?,?,?,?)');
const pay = lama.prepare("INSERT INTO payments (id, rujukan, member_id, kaedah, skop, tahun, jumlah_sen, status) VALUES (?,?,'m','Manual',?,?,?,?)");
const item = lama.prepare('INSERT INTO payment_items (payment_id, due_id) VALUES (?,?)');
const buat = (id, y, bil, sen, st, dst) => { pay.run(id, id, bil === 12 ? 'Tahunan' : 'Bulanan', y, sen, st); for (let b = 1; b <= 12; b++) { due.run(`${y}-${b}`, 'm', y, b, 500, b <= bil ? dst : 'Belum Bayar', b <= bil ? id : null); if (b <= bil) item.run(id, `${y}-${b}`); } };
buat('A', 2020, 12, 5000, 'Diluluskan', 'Dibayar'); buat('B', 2021, 3, 1500, 'Diluluskan', 'Dibayar'); buat('C', 2022, 12, 5001, 'Menunggu Kelulusan', 'Menunggu Pengesahan'); buat('D', 2023, 2, 1000, 'Ditolak', 'Belum Bayar');
const m = baca('db/migrasi/001-bayaran-separa.sql'); lama.exec(m);
const q = (s) => ({ ...lama.prepare(s).get() });
for (const [p, sen] of [['A', 5000], ['B', 1500], ['C', 5001], ['D', 1000]]) assert.equal(q(`SELECT SUM(jumlah_sen) AS s FROM payment_items WHERE payment_id='${p}'`).s, sen); ok('bahagian setiap bayaran berjumlah tepat (tahunan, bulanan, menunggu, ditolak)');
assert.equal(q('SELECT SUM(dibayar_sen) AS s FROM fee_dues').s, 6500); assert.equal(q("SELECT SUM(dibayar_sen) AS s FROM fee_dues WHERE status != 'Dibayar'").s, 0); ok('dibayar_sen = bayaran diluluskan sahaja');
assert.throws(() => lama.exec(m), /duplicate column/); assert.equal(q('SELECT SUM(dibayar_sen) AS s FROM fee_dues').s, 6500); ok('jalankan kali kedua: berhenti awal, data tidak berubah');
lama.exec("INSERT INTO posts (id, jenis, slug, tajuk, kandungan) VALUES ('p1','pengumuman','p1','Pos lama','Kandungan')");
const m2 = baca('db/migrasi/002-pengumuman-ahli.sql'); lama.exec(m2); assert.equal(q("SELECT khalayak AS k FROM posts WHERE id='p1'").k, 'awam'); assert.throws(() => lama.exec(m2), /duplicate column/); assert.throws(() => lama.exec("UPDATE posts SET khalayak='x'"), /CHECK/); ok('002: pos lama kekal awam; kali kedua berhenti tanpa ubah data');
lama.exec("INSERT INTO posts (id, jenis, slug, tajuk, kandungan) VALUES ('p2','pengumuman','p2','Kod lama','Kandungan')"); assert.equal(q("SELECT khalayak AS k FROM posts WHERE id='p2'").k, 'awam'); ok('002: kod lama masih boleh menulis pos');
const bilAhli = q('SELECT COUNT(*) AS n FROM members').n; const m3 = baca('db/migrasi/003-borang-ahli.sql'); lama.exec(m3); assert.equal(q('SELECT COUNT(*) AS n FROM members').n, bilAhli); assert.equal(q('SELECT COUNT(*) AS n FROM members WHERE alamat IS NOT NULL').n, 0); assert.throws(() => lama.exec(m3), /duplicate column/); assert.throws(() => lama.exec("INSERT INTO borang_ahli (id, ic_no, nama, status, versi_notis, created_at) VALUES ('b','850101045999','X','Lain','1','x')"), /CHECK/); ok('003: ahli kekal, alamat kosong; kali kedua berhenti tanpa ubah data');
const baharu = new DatabaseSync(':memory:'); baharu.exec(baca('db/schema.sql')); baharu.exec(baca('db/seed.sql'));
const bentuk = (d) => Object.fromEntries(d.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((t) => [t.name, d.prepare(`PRAGMA table_info(${t.name})`).all().map((c) => `${c.name} ${c.type} ${c.notnull} ${c.dflt_value}`).sort()]));
assert.deepEqual(bentuk(lama), bentuk(baharu)); ok('dari 22 jadual (keadaan production) kepada skema = schema.sql');
assert.deepEqual(lama.prepare('SELECT nama FROM payment_methods ORDER BY id').all().map((x) => x.nama), baharu.prepare('SELECT nama FROM payment_methods ORDER BY id').all().map((x) => x.nama)); ok('senarai cara bayaran sama');
console.log(`\nLULUS ${n} ujian migrasi`);
