-- Migrasi 004: Buku Bank dan penyata kewangan. Jalankan SEKALI, sebelum deploy kod baharu.
-- Hanya menambah lajur dan jadual; kod lama tetap berfungsi selepas migrasi ini.
ALTER TABLE expenses ADD COLUMN akaun TEXT NOT NULL DEFAULT 'Bank' CHECK (akaun IN ('Bank','Tunai'));
ALTER TABLE claims ADD COLUMN bayar_akaun TEXT NOT NULL DEFAULT 'Bank' CHECK (bayar_akaun IN ('Bank','Tunai'));
CREATE TABLE IF NOT EXISTS buku_akaun (
  id TEXT PRIMARY KEY,
  tarikh TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('Baki awal','Yuran','Dividen','Terimaan lain','Pindahan')),
  akaun TEXT NOT NULL CHECK (akaun IN ('Bank','Tunai')),
  perkara TEXT NOT NULL,
  jumlah_sen INTEGER NOT NULL CHECK (jumlah_sen >= 0),
  status TEXT NOT NULL DEFAULT 'Sah' CHECK (status IN ('Sah','Dibatalkan')),
  sebab_batal TEXT,
  dibatal_oleh TEXT,
  dibatal_pada TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_buku_tarikh ON buku_akaun(tarikh);
CREATE UNIQUE INDEX IF NOT EXISTS idx_buku_baki_awal ON buku_akaun(akaun) WHERE jenis = 'Baki awal' AND status = 'Sah';
CREATE TABLE IF NOT EXISTS penyata (
  tahun INTEGER PRIMARY KEY CHECK (tahun BETWEEN 2020 AND 2100),
  data_json TEXT NOT NULL,
  diterbit_oleh TEXT NOT NULL REFERENCES users(id),
  diterbit_pada TEXT NOT NULL
);
INSERT OR IGNORE INTO expense_categories (nama) VALUES ('Elaun jawatankuasa'), ('Caj bank');
