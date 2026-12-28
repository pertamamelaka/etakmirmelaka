-- e-Takmir Melaka: schema.sql (D1 / SQLite). Selamat dijalankan semula.
-- Wang dalam sen (INTEGER). Tarikh ISO teks. Rujuk 05-BSD.md.

CREATE TABLE IF NOT EXISTS daerah (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  ic_no TEXT NOT NULL UNIQUE CHECK (length(ic_no) = 12),
  nama TEXT NOT NULL,
  daerah_id INTEGER NOT NULL REFERENCES daerah(id),
  gambar_file_id TEXT,
  no_telefon TEXT, email TEXT, sekolah TEXT, jawatan TEXT,
  tarikh_lantik TEXT,
  tarikh_mula_yuran TEXT NOT NULL DEFAULT '2020-01-01',
  status TEXT NOT NULL DEFAULT 'Aktif'
    CHECK (status IN ('Aktif','Berhenti','Pencen','Meninggal Dunia')),
  tarikh_status TEXT,
  waris_nama TEXT, waris_telefon TEXT, catatan TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  alamat TEXT
);
CREATE INDEX IF NOT EXISTS idx_members_daerah ON members(daerah_id);
CREATE INDEX IF NOT EXISTS idx_members_status ON members(status);
CREATE INDEX IF NOT EXISTS idx_members_nama ON members(nama);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  member_id TEXT UNIQUE REFERENCES members(id),
  role TEXT NOT NULL DEFAULT 'guru'
    CHECK (role IN ('admin','ydp','su','bendahari','guru')),
  nama_paparan TEXT NOT NULL,
  ic_no TEXT UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  password_salt TEXT,
  aktif INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS activation_codes (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_act_member ON activation_codes(member_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  ip TEXT, user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  kunci TEXT PRIMARY KEY,
  bil INTEGER NOT NULL DEFAULT 0,
  mula TEXT NOT NULL,
  disekat_hingga TEXT
);

CREATE TABLE IF NOT EXISTS fee_rates (
  tahun INTEGER PRIMARY KEY CHECK (tahun BETWEEN 2020 AND 2100),
  kadar_tahunan_sen INTEGER CHECK (kadar_tahunan_sen IS NULL OR kadar_tahunan_sen >= 0),
  kadar_bulanan_sen INTEGER CHECK (kadar_bulanan_sen IS NULL OR kadar_bulanan_sen >= 0),
  aktif INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  drive_file_id TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('gambar','slip','lampiran_tuntutan','lampiran_aduan')),
  kaitan_jenis TEXT NOT NULL CHECK (kaitan_jenis IN ('member','payment','claim','complaint')),
  kaitan_id TEXT NOT NULL,
  nama_asal TEXT,
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','application/pdf')),
  saiz INTEGER NOT NULL,
  uploaded_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_files_kaitan ON files(kaitan_jenis, kaitan_id);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  rujukan TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL REFERENCES members(id),
  kaedah TEXT NOT NULL CHECK (kaedah IN ('Bayarcash','BCL','Manual','Import')),
  skop TEXT NOT NULL CHECK (skop IN ('Tahunan','Bulanan')),
  tahun INTEGER,
  jumlah_sen INTEGER NOT NULL CHECK (jumlah_sen > 0),
  status TEXT NOT NULL DEFAULT 'Menunggu Bayaran'
    CHECK (status IN ('Menunggu Bayaran','Menunggu Kelulusan','Diluluskan','Ditolak','Gagal','Dibatalkan')),
  gateway_order_no TEXT UNIQUE,
  slip_file_id TEXT,
  tarikh_bayar TEXT,
  catatan_guru TEXT,
  payer_email TEXT,
  payer_telefon TEXT,
  disemak_oleh TEXT,
  disemak_pada TEXT,
  sebab_tolak TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  separa INTEGER NOT NULL DEFAULT 0,  -- 1 = bayaran sebahagian (diperuntukkan ikut payment_items.jumlah_sen)
  cara TEXT                           -- cara terperinci: Tunai, Potongan elaun, dll. (jadual payment_methods)
);
CREATE INDEX IF NOT EXISTS idx_pay_member ON payments(member_id);
CREATE INDEX IF NOT EXISTS idx_pay_status ON payments(status);

CREATE TABLE IF NOT EXISTS fee_dues (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  tahun INTEGER NOT NULL CHECK (tahun BETWEEN 2020 AND 2100),
  bulan INTEGER NOT NULL CHECK (bulan BETWEEN 1 AND 12),
  jumlah_sen INTEGER NOT NULL CHECK (jumlah_sen >= 0),
  status TEXT NOT NULL DEFAULT 'Belum Bayar'
    CHECK (status IN ('Belum Bayar','Menunggu Pengesahan','Dibayar','Dikecualikan')),
  payment_id TEXT REFERENCES payments(id),
  cara_bayar TEXT CHECK (cara_bayar IS NULL OR cara_bayar IN ('Bulanan','Tahunan','Import')),
  tarikh_bayar TEXT,
  catatan TEXT,
  dibayar_sen INTEGER NOT NULL DEFAULT 0,  -- wang sah yang diperuntukkan kepada bulan ini; baki = jumlah_sen - dibayar_sen
  UNIQUE (member_id, tahun, bulan)
);
CREATE INDEX IF NOT EXISTS idx_dues_status ON fee_dues(status);
CREATE INDEX IF NOT EXISTS idx_dues_tahun ON fee_dues(tahun, status);
CREATE INDEX IF NOT EXISTS idx_dues_payment ON fee_dues(payment_id);

CREATE TABLE IF NOT EXISTS payment_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id TEXT NOT NULL REFERENCES payments(id),
  due_id TEXT NOT NULL REFERENCES fee_dues(id),
  jumlah_sen INTEGER NOT NULL DEFAULT 0,   -- bahagian bayaran untuk bulan ini
  UNIQUE (payment_id, due_id)
);
CREATE INDEX IF NOT EXISTS idx_items_due ON payment_items(due_id);

CREATE TABLE IF NOT EXISTS counters (
  nama TEXT NOT NULL,
  tahun INTEGER NOT NULL,
  nilai INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (nama, tahun)
);

CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  no_resit TEXT NOT NULL UNIQUE,
  payment_id TEXT NOT NULL UNIQUE REFERENCES payments(id),
  jumlah_sen INTEGER NOT NULL,
  tarikh_resit TEXT NOT NULL,
  kod_semakan TEXT NOT NULL UNIQUE,
  dikeluarkan_oleh TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS gateway_events (
  order_no TEXT PRIMARY KEY,
  sumber_terakhir TEXT CHECK (sumber_terakhir IS NULL OR sumber_terakhir IN ('Callback','Semak Status','Return')),
  payload_json TEXT,
  status_sahih TEXT NOT NULL DEFAULT 'Belum Disahkan'
    CHECK (status_sahih IN ('Belum Disahkan','Berjaya','Gagal','Dibatalkan','Tidak Sepadan','Checksum Tidak Sah')),
  payment_id TEXT REFERENCES payments(id),
  diproses_pada TEXT,
  ralat TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS claim_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  aktif INTEGER NOT NULL DEFAULT 1,
  kadar_tetap_sen INTEGER,
  had_maksimum_sen INTEGER,
  syarat TEXT,
  dokumen_diperlukan TEXT,
  perlu_persetujuan_kesihatan INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  no_tuntutan TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL REFERENCES members(id),
  claim_type_id INTEGER NOT NULL REFERENCES claim_types(id),
  tarikh_kejadian TEXT,
  butiran TEXT,
  jumlah_dituntut_sen INTEGER,
  jumlah_diluluskan_sen INTEGER,
  status TEXT NOT NULL DEFAULT 'Draf'
    CHECK (status IN ('Draf','Dihantar','Disemak','Disahkan','Diluluskan','Ditolak','Dibayar')),
  bayar_tarikh TEXT,
  bayar_rujukan TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  bayar_akaun TEXT NOT NULL DEFAULT 'Bank' CHECK (bayar_akaun IN ('Bank','Tunai'))
);
CREATE INDEX IF NOT EXISTS idx_claims_member ON claims(member_id);
CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);

CREATE TABLE IF NOT EXISTS claim_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id TEXT NOT NULL REFERENCES claims(id),
  tindakan TEXT NOT NULL CHECK (tindakan IN ('Hantar','Semak','Sahkan','Lulus','Tolak','Pulang','Bayar')),
  oleh_user_id TEXT NOT NULL REFERENCES users(id),
  catatan TEXT,
  masa TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_claim_events_claim ON claim_events(claim_id);

CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  no_aduan TEXT NOT NULL UNIQUE,
  pengadu_user_id TEXT NOT NULL REFERENCES users(id),
  terhadap_member_id TEXT REFERENCES members(id),
  tajuk TEXT NOT NULL,
  butiran TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Baharu' CHECK (status IN ('Baharu','Dalam Semakan','Selesai')),
  catatan_dalaman TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);

CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY,
  jenis TEXT NOT NULL CHECK (jenis IN ('guru','bayaran')),
  nama_fail TEXT,
  bil_baris INTEGER, bil_berjaya INTEGER, bil_ralat INTEGER,
  ralat_json TEXT,
  oleh_user_id TEXT NOT NULL,
  masa TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  tindakan TEXT NOT NULL,
  entiti TEXT,
  entiti_id TEXT,
  ringkasan TEXT,
  ip TEXT,
  masa TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_masa ON audit_log(masa);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id);

CREATE TABLE IF NOT EXISTS settings (
  kunci TEXT PRIMARY KEY,
  nilai TEXT
);

CREATE TABLE IF NOT EXISTS consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  versi_notis TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('umum','kesihatan')),
  masa TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- Laman web ahli: pengumuman dan artikel (halaman hadapan awam). Hanya Admin dan SU menulis.
-- Fail pos disimpan dalam jadual sendiri (bukan `files`) supaya CHECK sedia ada tidak perlu diubah.
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  jenis TEXT NOT NULL CHECK (jenis IN ('pengumuman','artikel')),
  slug TEXT NOT NULL UNIQUE,
  tajuk TEXT NOT NULL,
  ringkasan TEXT,
  kandungan TEXT NOT NULL,
  kategori TEXT,
  status TEXT NOT NULL DEFAULT 'draf' CHECK (status IN ('draf','terbit')),
  terbit_pada TEXT,
  disemat INTEGER NOT NULL DEFAULT 0 CHECK (disemat IN (0,1)),
  gambar_file_id TEXT,
  penulis_user_id TEXT REFERENCES users(id),
  updated_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  khalayak TEXT NOT NULL DEFAULT 'awam' CHECK (khalayak IN ('awam','ahli'))
);
CREATE INDEX IF NOT EXISTS idx_posts_awam ON posts(jenis, status, terbit_pada);

CREATE TABLE IF NOT EXISTS post_files (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id),
  drive_file_id TEXT NOT NULL,
  peranan TEXT NOT NULL CHECK (peranan IN ('gambar','lampiran')),
  nama_asal TEXT,
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','application/pdf')),
  saiz INTEGER NOT NULL,
  uploaded_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_post_files_post ON post_files(post_id);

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
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  akaun TEXT NOT NULL DEFAULT 'Bank' CHECK (akaun IN ('Bank','Tunai'))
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

-- Borang kemas kini maklumat ahli (menunggu kelulusan Admin/SU). Maklumat hubungan dibuang selepas diproses.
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

-- Buku Bank (terimaan, pindahan) dan penyata kewangan yang diterbitkan kepada ahli. Belanja diambil daripada expenses dan claims.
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
