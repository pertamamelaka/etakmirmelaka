-- Migrasi 003: alamat rumah ahli dan borang kemas kini maklumat. Jalankan SEKALI, sebelum deploy kod baharu.
-- Hanya menambah lajur dan jadual; kod lama tetap berfungsi selepas migrasi ini.
ALTER TABLE members ADD COLUMN alamat TEXT;
CREATE TABLE IF NOT EXISTS borang_ahli (
  id TEXT PRIMARY KEY,
  ic_no TEXT NOT NULL CHECK (length(ic_no) = 12),
  nama TEXT NOT NULL,
  email TEXT, no_telefon TEXT, alamat TEXT,
  status TEXT NOT NULL DEFAULT 'Menunggu' CHECK (status IN ('Menunggu','Diluluskan','Ditolak')),
  versi_notis TEXT NOT NULL,
  created_at TEXT NOT NULL,
  diproses_oleh TEXT REFERENCES users(id),
  diproses_pada TEXT
);
CREATE INDEX IF NOT EXISTS idx_borang_status ON borang_ahli(status, created_at);
CREATE INDEX IF NOT EXISTS idx_borang_ic ON borang_ahli(ic_no);
