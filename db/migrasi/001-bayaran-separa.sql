-- Migrasi 001 (22/12/2026): bayaran sebahagian, cara bayaran, perbelanjaan, laporan kewangan ahli.
-- Untuk pangkalan data yang SUDAH wujud. Pasangan baharu: guna schema.sql + seed.sql sahaja.
-- Jalankan SEKALI, SEBELUM deploy kod baharu. Tiada rekod dipadam; hanya lajur dan jadual ditambah.
-- Jika dijalankan kali kedua ia berhenti dengan "duplicate column name": itu selamat, tiada apa berubah.
ALTER TABLE payments ADD COLUMN separa INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payments ADD COLUMN cara TEXT;
ALTER TABLE fee_dues ADD COLUMN dibayar_sen INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payment_items ADD COLUMN jumlah_sen INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_items_due ON payment_items(due_id);

-- Cara bayaran yang direkod oleh Bendahari (boleh diurus Admin).
CREATE TABLE IF NOT EXISTS payment_methods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  aktif INTEGER NOT NULL DEFAULT 1
);

-- Perbelanjaan persatuan. Tiada padam: rekod silap dibatalkan dengan sebab.
CREATE TABLE IF NOT EXISTS expense_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  aktif INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  no_belanja TEXT NOT NULL UNIQUE,
  tarikh TEXT NOT NULL,
  kategori_id INTEGER NOT NULL REFERENCES expense_categories(id),
  perihal TEXT NOT NULL,
  penerima TEXT,
  jumlah_sen INTEGER NOT NULL CHECK (jumlah_sen > 0),
  rujukan TEXT,
  status TEXT NOT NULL DEFAULT 'Sah' CHECK (status IN ('Sah','Dibatalkan')),
  sebab_batal TEXT,
  dibatal_oleh TEXT,
  dibatal_pada TEXT,
  drive_file_id TEXT,
  fail_nama TEXT,
  fail_mime TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_expenses_tarikh ON expenses(tarikh);

-- Laporan kewangan yang diterbitkan kepada ahli: angka agregat sahaja, tiada nama.
CREATE TABLE IF NOT EXISTS finance_reports (
  tahun INTEGER PRIMARY KEY CHECK (tahun BETWEEN 2020 AND 2100),
  data_json TEXT NOT NULL,
  catatan TEXT,
  diterbit_oleh TEXT NOT NULL REFERENCES users(id),
  diterbit_pada TEXT NOT NULL
);

INSERT OR IGNORE INTO payment_methods (nama) VALUES ('Tunai'), ('Pindahan bank'), ('Potongan elaun');
INSERT OR IGNORE INTO expense_categories (nama) VALUES
 ('Program & aktiviti'), ('Pentadbiran'), ('Mesyuarat'), ('Sumbangan'), ('Lain-lain');

-- Isi semula bahagian setiap bulan bagi bayaran sedia ada. Jumlah bahagian = jumlah bayaran, tepat hingga sen.
UPDATE payment_items SET jumlah_sen = x.bahagian FROM (
  SELECT i.id, CASE WHEN SUM(d.jumlah_sen) OVER w = p.jumlah_sen THEN d.jumlah_sen
                    ELSE p.jumlah_sen * (ROW_NUMBER() OVER s) / (COUNT(*) OVER w) - p.jumlah_sen * ((ROW_NUMBER() OVER s) - 1) / (COUNT(*) OVER w) END AS bahagian
    FROM payment_items i JOIN payments p ON p.id = i.payment_id JOIN fee_dues d ON d.id = i.due_id
  WINDOW w AS (PARTITION BY i.payment_id), s AS (PARTITION BY i.payment_id ORDER BY d.tahun, d.bulan)
) AS x WHERE x.id = payment_items.id;
UPDATE fee_dues SET dibayar_sen = COALESCE((SELECT SUM(i.jumlah_sen) FROM payment_items i JOIN payments p ON p.id = i.payment_id
   WHERE i.due_id = fee_dues.id AND p.status = 'Diluluskan'), 0) WHERE status = 'Dibayar';
