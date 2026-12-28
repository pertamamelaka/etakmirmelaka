-- e-Takmir Melaka: seed.sql. Selamat dijalankan semula (INSERT OR IGNORE).
INSERT OR IGNORE INTO daerah (nama) VALUES ('Melaka Tengah'), ('Alor Gajah'), ('Jasin');

INSERT OR IGNORE INTO fee_rates (tahun, aktif) VALUES
 (2020,0),(2021,0),(2022,0),(2023,0),(2024,0),(2025,0),(2026,0),(2027,0);

INSERT OR IGNORE INTO claim_types (nama, perlu_persetujuan_kesihatan) VALUES
 ('Masuk Wad',1),('Haji',0),('Kematian',1),('Berhenti',0);

INSERT OR IGNORE INTO settings (kunci, nilai) VALUES
 ('nama_persatuan','Persatuan Guru Ta''amir Masjid & Madrasah Negeri Melaka (PERTAMA)'),
 ('no_pendaftaran',''),
 ('alamat',''),
 ('nota_resit','Resit ini dijana oleh sistem.'),
 ('versi_notis_privasi','1.0'),
 ('gateway','bayarcash');

INSERT OR IGNORE INTO payment_methods (nama) VALUES ('Tunai'), ('Pindahan bank'), ('Potongan elaun');
INSERT OR IGNORE INTO expense_categories (nama) VALUES
 ('Program & aktiviti'), ('Pentadbiran'), ('Mesyuarat'), ('Sumbangan'), ('Lain-lain'), ('Elaun jawatankuasa'), ('Caj bank');
