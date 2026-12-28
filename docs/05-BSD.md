# BSD: e-Takmir Melaka

Rujuk: 01-PRD.md (F-xx, R-xx), 03-AFD.md (S-xx)

## 1. Overview

Database ialah Cloudflare D1 (SQLite) kerana sistem ini perlukan relasi (guru, yuran, bayaran, resit), laporan bersumberkan SQL dan kawalan transaksi. Semua wang disimpan sebagai integer sen (RM12.50 = 1250) untuk elak ralat pecahan. Tarikh disimpan sebagai teks ISO (`YYYY-MM-DD`) dan masa sebagai ISO UTC (`YYYY-MM-DDTHH:MM:SSZ`); UI memaparkan DD/MM/YYYY mengikut waktu Malaysia. D1 tiada RLS, jadi semua kawalan akses dilakukan dalam Worker (seksyen 4), dan pelayar tidak pernah bercakap terus dengan database.

## 2. Data Model

```mermaid
erDiagram
  daerah ||--o{ members : mempunyai
  members ||--o| users : akaun
  members ||--o{ fee_dues : yuran
  members ||--o{ payments : bayar
  members ||--o{ claims : tuntutan
  members ||--o{ complaints : pengadu
  fee_rates ||--o{ fee_dues : kadar_tahun
  payments ||--o{ payment_items : meliputi
  fee_dues ||--o{ payment_items : dibayar_oleh
  payments ||--o| receipts : resit
  payments ||--o{ gateway_events : callback
  claim_types ||--o{ claims : jenis
  claims ||--o{ claim_events : sejarah
  users ||--o{ sessions : sesi
  members ||--o{ activation_codes : kod
  users ||--o{ audit_log : tindakan
  users ||--o{ consents : persetujuan
  files }o--|| members : gambar
```

Relationship ringkas: satu `members` mungkin ada satu `users`; `fee_dues` ialah satu baris bagi setiap guru, tahun dan bulan; satu `payments` meliputi banyak `fee_dues` melalui `payment_items`; satu `payments` yang sah ada satu `receipts`; `files` merujuk entiti melalui `kaitan_jenis` + `kaitan_id`.

## 3. Jadual

Semua jadual mempunyai `created_at` (default masa semasa). Nama jadual dalam bahasa Melayu/Inggeris campuran yang konsisten dengan PRD/AFD.

### `daerah` (Feature: F-03)
| Field | Jenis | Wajib | Unik | Default | Penerangan |
|-------|-------|-------|------|---------|-----------|
| id | INTEGER PK | ya | ya | auto | |
| nama | TEXT | ya | ya | - | Melaka Tengah, Alor Gajah, Jasin (seed) |

### `members` (F-03, F-04, F-06)
| Field | Jenis | Wajib | Unik | Default | Penerangan / Validasi |
|-------|-------|-------|------|---------|-----------------------|
| id | TEXT (UUID) PK | ya | ya | auto | |
| ic_no | TEXT | ya | ya | - | 12 digit tanpa sengkang. Validasi `^[0-9]{12}$` |
| nama | TEXT | ya | tidak | - | Huruf besar dan trim; maks 150 |
| daerah_id | INTEGER FK daerah | ya | tidak | - | |
| gambar_file_id | TEXT FK files | tidak | tidak | NULL | Gambar profil |
| no_telefon | TEXT | tidak | tidak | NULL | Format 01x, 10-11 digit |
| email | TEXT | tidak | tidak | NULL | |
| sekolah | TEXT | tidak | tidak | NULL | Diisi kemudian |
| jawatan | TEXT | tidak | tidak | NULL | |
| tarikh_lantik | TEXT | tidak | tidak | NULL | ISO |
| tarikh_mula_yuran | TEXT | tidak | tidak | '2020-01-01' | Bulan mula dikira dalam jadual yuran |
| status | TEXT | ya | tidak | 'Aktif' | Aktif, Berhenti, Pencen, Meninggal Dunia |
| tarikh_status | TEXT | tidak | tidak | NULL | Tarikh status berubah; jadual yuran dijana hingga bulan ini jika bukan Aktif |
| waris_nama | TEXT | tidak | tidak | NULL | |
| waris_telefon | TEXT | tidak | tidak | NULL | |
| catatan | TEXT | tidak | tidak | NULL | |
| updated_at | TEXT | ya | tidak | now | |
| created_by | TEXT FK users | tidak | tidak | NULL | |

Indeks: `ic_no` (unik), `daerah_id`, `status`, `nama`.

### `users` (F-01, F-02)
| Field | Jenis | Wajib | Unik | Default | Penerangan |
|-------|-------|-------|------|---------|-----------|
| id | TEXT (UUID) PK | ya | ya | auto | |
| member_id | TEXT FK members | tidak | ya | NULL | Dipautkan kepada guru (admin pertama boleh NULL) |
| role | TEXT | ya | tidak | 'guru' | admin, ydp, su, bendahari, guru |
| nama_paparan | TEXT | ya | tidak | - | |
| ic_no | TEXT | tidak | ya | NULL | Untuk login IC; salinan dari members |
| email | TEXT | tidak | ya | NULL | Gmail dipautkan |
| password_hash | TEXT | tidak | tidak | NULL | PBKDF2; bukan plaintext |
| password_salt | TEXT | tidak | tidak | NULL | Unik per pengguna |
| aktif | INTEGER | ya | tidak | 1 | 0 = dinyahaktifkan |
| must_change_password | INTEGER | ya | tidak | 0 | |
| last_login_at | TEXT | tidak | tidak | NULL | |

### `activation_codes` (F-02)
| Field | Jenis | Wajib | Penerangan |
|-------|-------|-------|-----------|
| id | TEXT PK | ya | |
| member_id | TEXT FK members | ya | |
| code_hash | TEXT | ya | Hash SHA-256 kod; kod asal hanya dipaparkan sekali kepada admin |
| expires_at | TEXT | ya | 7 hari dari dijana |
| used_at | TEXT | tidak | NULL = belum guna |
| created_by | TEXT FK users | ya | |

### `sessions` (F-01)
| Field | Jenis | Wajib | Penerangan |
|-------|-------|-------|-----------|
| token_hash | TEXT PK | ya | SHA-256 token |
| user_id | TEXT FK users | ya | |
| expires_at | TEXT | ya | 12 jam (4 jam admin/bendahari) |
| ip, user_agent | TEXT | tidak | Untuk audit |

### `login_attempts` (F-01)
`kunci` TEXT PK (cth `ic:123456789012|ip:1.2.3.4`), `bil` INTEGER, `mula` TEXT, `disekat_hingga` TEXT NULL. Rekod lama dibersihkan secara berkala.

### `fee_rates` (F-05)
| Field | Jenis | Wajib | Unik | Penerangan |
|-------|-------|-------|------|-----------|
| tahun | INTEGER PK | ya | ya | 2020 hingga 2027 (seed) |
| kadar_tahunan_sen | INTEGER | tidak | tidak | NULL = belum ditetapkan; tidak boleh negatif |
| kadar_bulanan_sen | INTEGER | tidak | tidak | Pilihan. NULL = yuran tahunan sahaja; caj bulan = kadar tahunan / 12 (tepat hingga sen) |
| aktif | INTEGER | ya | tidak | 1 jika jadual dijana untuk tahun ini |
| updated_by | TEXT FK users | tidak | tidak | |

### `fee_dues` (F-05, F-06)
| Field | Jenis | Wajib | Unik | Default | Penerangan |
|-------|-------|-------|------|---------|-----------|
| id | TEXT PK | ya | ya | auto | |
| member_id | TEXT FK members | ya | (bersama tahun, bulan) | - | |
| tahun | INTEGER | ya | | - | |
| bulan | INTEGER | ya | | - | 1 hingga 12 |
| jumlah_sen | INTEGER | ya | tidak | - | Kadar bulanan semasa dijana, atau 1/12 kadar tahunan jika tiada kadar bulanan |
| status | TEXT | ya | tidak | 'Belum Bayar' | Belum Bayar, Menunggu Pengesahan, Dibayar, Dikecualikan |
| payment_id | TEXT FK payments | tidak | tidak | NULL | Bayaran yang menyelesaikan |
| cara_bayar | TEXT | tidak | tidak | NULL | Bulanan, Tahunan, Import |
| tarikh_bayar | TEXT | tidak | tidak | NULL | |
| catatan | TEXT | tidak | tidak | NULL | Sebab dikecualikan |

Peraturan: UNIQUE(member_id, tahun, bulan). Sebaris hanya boleh dikaitkan dengan satu bayaran aktif pada satu masa (semak sebelum cipta payments). Jana jadual idempotent (`INSERT OR IGNORE`).

### `payments` (F-07, F-08, F-10)
| Field | Jenis | Wajib | Unik | Default | Penerangan |
|-------|-------|-------|------|---------|-----------|
| id | TEXT PK | ya | ya | auto | |
| rujukan | TEXT | ya | ya | auto | Rujukan dalaman, cth PY-2026-000123 |
| member_id | TEXT FK members | ya | | - | |
| kaedah | TEXT | ya | | - | Bayarcash, BCL (fallback), Manual, Import |
| skop | TEXT | ya | | - | Tahunan (12 bulan satu tahun) atau Bulanan |
| tahun | INTEGER | tidak | | NULL | Untuk skop Tahunan |
| jumlah_sen | INTEGER | ya | | - | Dikira di server, bukan dari pelayar |
| status | TEXT | ya | | 'Menunggu Bayaran' | Menunggu Bayaran, Menunggu Kelulusan, Diluluskan, Ditolak, Gagal, Dibatalkan |
| gateway_order_no | TEXT | tidak | ya | NULL | order_number yang dihantar ke gateway (sama dengan `rujukan`, maksimum 30 aksara) |
| slip_file_id | TEXT FK files | tidak | | NULL | Untuk kaedah Manual |
| tarikh_bayar | TEXT | tidak | | NULL | Tarikh bayar sebenar (slip/gateway) |
| catatan_guru | TEXT | tidak | | NULL | |
| payer_email | TEXT | tidak | | NULL | Email pembayar untuk gateway (wajib bagi bayaran online); hanya Bendahari dan Admin boleh lihat |
| payer_telefon | TEXT | tidak | | NULL | Telefon pembayar (wajib untuk e-wallet/DuitNow) |
| disemak_oleh | TEXT FK users | tidak | | NULL | Bendahari |
| disemak_pada | TEXT | tidak | | NULL | |
| sebab_tolak | TEXT | tidak | | NULL | Wajib jika Ditolak |
| created_at | TEXT | ya | | now | |

Peraturan: Manual bermula 'Menunggu Kelulusan'. Bayarcash/BCL bermula 'Menunggu Bayaran' dan hanya jadi 'Diluluskan' selepas callback disahkan checksum dan status transaksi disahkan melalui API gateway (atau melalui semakan status). Peralihan status dikawal di server (Menunggu Kelulusan ke Diluluskan/Ditolak sahaja oleh role bendahari; Bayarcash/BCL ke Diluluskan/Gagal/Dibatalkan oleh proses gateway sahaja).

### `payment_items` (F-06, F-07, F-08)
`id` PK, `payment_id` FK, `due_id` FK. UNIQUE(payment_id, due_id). Jumlah baris = bilangan bulan yang diliputi (12 untuk bayaran tahunan).

### `receipts` (F-09, F-18)
| Field | Jenis | Wajib | Unik | Penerangan |
|-------|-------|-------|------|-----------|
| id | TEXT PK | ya | ya | |
| no_resit | TEXT | ya | ya | RS-YYYY-NNNNNN, dijana secara atomik melalui jadual `counters` |
| payment_id | TEXT FK | ya | ya | Satu resit bagi satu bayaran |
| jumlah_sen | INTEGER | ya | | Salinan jumlah pada masa dijana |
| tarikh_resit | TEXT | ya | | |
| kod_semakan | TEXT | ya | ya | 10 aksara rawak untuk semakan awam |
| dikeluarkan_oleh | TEXT | ya | | 'Sistem' atau nama bendahari yang meluluskan |

### `counters`
`nama` TEXT, `tahun` INTEGER, `nilai` INTEGER; PK(nama, tahun). Digunakan untuk no. resit dan rujukan; dinaikkan dalam satu transaksi/batch bersama penciptaan resit.

### `gateway_events` (F-07)
| Field | Jenis | Penerangan |
|-------|-------|-----------|
| order_no | TEXT PK | order_number daripada gateway; satu baris bagi setiap order dan dikemas kini (upsert) |
| sumber_terakhir | TEXT | Callback, Semak Status, Return |
| payload_json | TEXT | Callback mentah (tanpa rahsia) |
| status_sahih | TEXT | Belum Disahkan, Berjaya, Gagal, Dibatalkan, Tidak Sepadan, Checksum Tidak Sah |
| payment_id | TEXT FK | Bayaran yang dipadankan |
| diproses_pada | TEXT | |
| ralat | TEXT | |

### `claim_types` (F-11)
`id` PK, `nama` UNIQUE, `aktif`, `kadar_tetap_sen` NULL, `had_maksimum_sen` NULL, `syarat` TEXT NULL, `dokumen_diperlukan` TEXT NULL, `perlu_persetujuan_kesihatan` INTEGER (1 untuk Masuk Wad dan Kematian). Seed: Masuk Wad, Haji, Kematian, Berhenti. Kadar, had dan syarat dibiarkan NULL sehingga client maklum.

### `claims` (F-11)
| Field | Jenis | Penerangan |
|-------|-------|-----------|
| id | TEXT PK | |
| no_tuntutan | TEXT UNIQUE | TN-YYYY-NNNN |
| member_id | TEXT FK | Pemohon |
| claim_type_id | INTEGER FK | |
| tarikh_kejadian | TEXT | |
| butiran | TEXT | |
| jumlah_dituntut_sen | INTEGER NULL | |
| jumlah_diluluskan_sen | INTEGER NULL | |
| status | TEXT | Draf, Dihantar, Disemak, Disahkan, Diluluskan, Ditolak, Dibayar |
| bayar_tarikh, bayar_rujukan | TEXT NULL | Rekod bayaran tuntutan |

### `claim_events` (F-11)
`id`, `claim_id` FK, `tindakan` (Hantar, Semak, Sahkan, Lulus, Tolak, Pulang, Bayar), `oleh_user_id` FK, `catatan`, `masa`. Hanya tambah; tidak diubah/dipadam.

### `complaints` (F-12)
| Field | Jenis | Penerangan |
|-------|-------|-----------|
| id | TEXT PK | |
| no_aduan | TEXT UNIQUE | AD-YYYY-NNNN |
| pengadu_user_id | TEXT FK users | Guru atau admin yang menghantar |
| terhadap_member_id | TEXT FK members NULL | Guru yang diadukan (jika ada) |
| tajuk | TEXT | Maks 150 |
| butiran | TEXT | Maks 4000 |
| status | TEXT | Baharu, Dalam Semakan, Selesai |
| catatan_dalaman | TEXT NULL | Hanya YDP, Setiausaha, Admin |
| updated_by | TEXT FK users NULL | |

### `files` (F-03, F-08, F-11, F-12)
| Field | Jenis | Penerangan |
|-------|-------|-----------|
| id | TEXT PK | ID dalaman (bukan ID Drive) |
| drive_file_id | TEXT | ID fail dalam Drive persatuan |
| jenis | TEXT | gambar, slip, lampiran_tuntutan, lampiran_aduan |
| kaitan_jenis | TEXT | member, payment, claim, complaint |
| kaitan_id | TEXT | ID entiti |
| nama_asal | TEXT | Disanitasi |
| mime | TEXT | image/jpeg, image/png, application/pdf |
| saiz | INTEGER | bait |
| uploaded_by | TEXT FK users | |

### `import_batches` (F-04, F-10)
`id`, `jenis` (guru, bayaran), `nama_fail`, `bil_baris`, `bil_berjaya`, `bil_ralat`, `ralat_json`, `oleh_user_id`, `masa`.

### `audit_log` (F-15)
`id` INTEGER PK, `user_id` FK NULL, `tindakan` TEXT, `entiti` TEXT, `entiti_id` TEXT, `ringkasan` TEXT (tanpa kata laluan, token dan IC penuh), `ip`, `masa`. Hanya tambah.

### `settings` (F-09, F-11)
`kunci` TEXT PK, `nilai` TEXT. Kunci: `nama_persatuan`, `no_pendaftaran`, `alamat`, `logo_file_id`, `nota_resit`, `versi_notis_privasi`, `gateway` (bayarcash atau bcl).

### `consents` (F-16)
`id`, `user_id` FK, `versi_notis`, `jenis` (umum, kesihatan), `masa`.

### Tambahan 12/2026 (migrasi 001)
- `fee_dues.dibayar_sen`: jumlah sudah dibayar; status kekal `Belum Bayar` sehingga penuh. Baki = `jumlah_sen - dibayar_sen`.
- `payment_items.jumlah_sen`: bahagian bayaran bagi setiap bulan. `payments.separa`, `payments.cara`.
- `payment_methods`, `expense_categories`, `expenses`, `finance_reports`: lihat `db/schema.sql`.
- Migrasi 004: `expenses.akaun`, `claims.bayar_akaun` ('Bank' lalai, 'Tunai'). `buku_akaun`: baki awal, terimaan dan pindahan (tulis: Bendahari; baca: pengurusan). `penyata`: salinan yang diterbitkan setiap tahun (baca: semua ahli).
- Migrasi 003: `members.alamat` TEXT (dilihat Admin, SU dan ahli sendiri sahaja). `borang_ahli`: borang maklumat ahli (Menunggu, Diluluskan, Ditolak); emel, telefon dan alamat dikosongkan selepas diproses. Kunci `settings`: `borang_ahli_buka`, `borang_ahli_tamat`, `borang_ahli_kod`. Akses: hantar = awam dengan kod pautan; semak, lulus, tolak = Admin dan SU.
- Migrasi 002: `posts.khalayak` TEXT ('awam' lalai, 'ahli'). Pos 'ahli' hanya dibaca dengan sesi yang sah.
- Akses: `expenses` ditulis oleh Bendahari, dibaca pengurusan; `finance_reports` diterbitkan oleh Bendahari, dibaca semua ahli (agregat sahaja).

### Feature tanpa jadual sendiri

F-13 (Laporan), F-14 (Dashboard) dan F-19 (peringatan WhatsApp) tidak mempunyai jadual sendiri: ia membaca daripada `members`, `fee_dues`, `payments`, `receipts`, `claims`, `complaints` dan `audit_log` mengikut peraturan akses seksyen 4 (laporan aduan hanya untuk role yang dibenarkan). F-17 (PWA) tiada data pelayan; hanya manifest dan service worker yang tidak menyimpan cache respons API atau data peribadi.

## 4. Access Control

Kod: C = cipta, R = baca, U = kemas kini, D = padam, "sendiri" = hanya rekod yang dikaitkan dengan `users.member_id` pengguna itu, "-" = tiada akses.

| Jadual | R-01 Admin | R-02 YDP | R-03 Setiausaha | R-04 Bendahari | R-05 Guru |
|--------|-----------|----------|-----------------|----------------|-----------|
| daerah | R | R | R | R | R |
| members | CRUD (padam = tandakan status) | R | CRU | R | R, U sendiri (telefon, email, alamat, gambar sahaja) |
| users | CRUD | - | - | - | R, U sendiri (kata laluan, Gmail) |
| activation_codes | C, R (status sahaja) | - | - | - | - |
| sessions | sistem | sistem | sistem | sistem | sistem |
| fee_rates | CRU | R | R | R | R |
| fee_dues | C (jana), R, U (kecualikan) | R | R | R | R sendiri |
| payments | R, C (import) | R | R | R, U (lulus/tolak) | C, R sendiri |
| payment_items | R | R | R | R | R sendiri |
| receipts | R | R | R | R | R sendiri |
| gateway_events | R, U (semak status/proses semula) | - | - | R | - |
| claim_types | CRUD | R | R | R | R |
| claims | R, U (konfigurasi sahaja) | R, U (lulus/tolak) | R, U (semak) | R, U (sahkan, bayar) | C, R sendiri; U selagi Draf |
| claim_events | R | R | R, C | R, C | R sendiri |
| complaints | CR, U (status, catatan) | R, U (status, catatan) | R, U (status, catatan) | - | C; R sendiri (tajuk, status, butiran sendiri) |
| files | ikut entiti berkaitan | ikut entiti | ikut entiti | ikut entiti | ikut entiti sendiri |
| import_batches | CR | - | CR (guru) | - | - |
| audit_log | R | R | - | - | - |
| settings | CRUD | - | - | - | - |
| consents | R | - | - | - | C sendiri |

**Peraturan semakan di Worker (setara RLS)**

1. Setiap endpoint (kecuali log masuk, aktivasi, semak resit awam, callback gateway) memanggil `requireAuth(request, env, allowedRoles)` yang mengesahkan sesi dari D1 dan mengembalikan `{user_id, role, member_id}`.
2. Endpoint untuk guru sentiasa menyuntik `WHERE member_id = session.member_id`; `member_id` dari badan permintaan diabaikan (cegah IDOR).
3. Fail: `/api/files/:id` mencari `kaitan_jenis`/`kaitan_id` dan menyemak kebenaran entiti itu dahulu (guru: entiti sendiri; slip: guru sendiri dan Bendahari; lampiran tuntutan: pemohon, Setiausaha, Bendahari, YDP; lampiran aduan: pengadu, YDP, Setiausaha, Admin; gambar: semua pengguna sistem yang log masuk).
4. Jumlah wang dan status sentiasa dikira di server; nilai dari pelayar tidak dipercayai.
5. IC penuh dalam respons API hanya untuk Admin, YDP, Setiausaha, Bendahari dan guru sendiri; selainnya bertopeng (`******-**-1234`).
6. Pengasingan tugas: hanya R-04 boleh ubah `payments` Menunggu Kelulusan ke Diluluskan/Ditolak, dan pengguna tidak boleh lulus bayaran sendiri (semak `member_id` pemohon bukan `member_id` pelulus).
7. Tindakan kritikal ditulis ke `audit_log` dalam batch D1 yang sama dengan perubahan data.

## 5. Storan Fail

- Lokasi: folder Google Drive akaun persatuan `e-Takmir Melaka/` dengan subfolder `gambar`, `slip`, `tuntutan`, `aduan`. Folder tidak dikongsi kepada awam; hanya akaun pemilik dan skrip Drive Gateway yang mengakses.
- Nama fail dalam Drive: `<jenis>_<id-dalaman>.<ext>` (tiada nama sebenar atau IC dalam nama fail).
- Had: gambar maksimum 1280px sisi panjang dan lebih kurang 300 KB selepas dimampatkan di pelayar; slip gambar sasaran kurang 500 KB; PDF maksimum 2 MB. Jenis dibenarkan: JPEG, PNG, PDF (semak MIME dan magic bytes di Worker).
- Akses: hanya melalui `/api/files/:id` (seksyen 4 peraturan 3). Drive Gateway menerima rahsia kongsi dan menolak semua selain POST sah.
- Pemadaman: apabila rekod dipadam/diarkib mengikut dasar simpanan, Worker minta Gateway pindah fail ke folder `_arkib` atau padam.

## 6. Setup Function (D1 + Worker)

D1 tiada `setupSystem()` seperti Apps Script, jadi setup dibahagi kepada tiga langkah mudah. Semua boleh dijalankan semula tanpa memadam data sedia ada.

**Langkah 1: `db/schema.sql`** dijalankan sekali di konsol D1 (Cloudflare dashboard > D1 > pangkalan data > Console, paste dan Execute). Semua pernyataan guna `CREATE TABLE IF NOT EXISTS` dan `CREATE INDEX IF NOT EXISTS`.

**Langkah 2: `db/seed.sql`** (sebagai `INSERT OR IGNORE`):
- `daerah`: Melaka Tengah, Alor Gajah, Jasin.
- `fee_rates`: baris 2020 hingga 2027 dengan kadar NULL dan `aktif` 0 (admin isi kemudian).
- `claim_types`: Masuk Wad, Haji, Kematian, Berhenti (kadar NULL).
- `settings`: `nama_persatuan` = 'Persatuan Guru Takmir Negeri Melaka', `versi_notis_privasi` = '1.0', `gateway` = 'bayarcash'.
- `counters`: kosong.

**Langkah 3: Admin pertama.** Worker mempunyai laluan `/setup` yang hanya berfungsi jika jadual `users` kosong dan permintaan membawa `SETUP_TOKEN` (Worker secret yang ditetapkan sekali). Ia mencipta akaun admin dengan kata laluan sementara dan `must_change_password` = 1, kemudian mengunci laluan ini secara kekal (semak `users` tidak kosong). Selepas itu padam `SETUP_TOKEN`.

Fail siap guna disertakan dalam folder `docs/db/`:

- `db/schema.sql`: 22 jadual lengkap dengan CHECK, FOREIGN KEY dan indeks mengikut seksyen 3. Telah diuji dijalankan dua kali tanpa ralat (idempotent).
- `db/seed.sql`: data seed seksyen di atas. Telah diuji dijalankan dua kali tanpa menggandakan data.

## 7. Migrasi Data Sedia Ada

**Senarai guru (F-04)**: client bagi PDF (nama dan IC, ikut daerah). Langkah:
1. Tukar PDF kepada Excel (jika PDF berteks, ekstrak teks; jika scan, guna OCR dan semak tangan).
2. Susun kepada tiga lajur: `Nama`, `No. IC`, `Daerah` (satu fail atau satu sheet bagi setiap daerah).
3. Pembersihan: buang sengkang IC, trim, nama huruf besar, buang pendua (IC sama), semak IC 12 digit.
4. Import melalui S-08: pratonton, ralat per baris (IC tidak sah, pendua, daerah tidak dikenali), sahkan.
5. Semakan: jumlah rekod dalam sistem sama dengan jumlah baris sumber (lebih kurang 300); semak sampel 20 rekod secara manual.

**Rekod bayaran lama 2020-2025 (F-10)**: lajur dicadangkan `No. IC`, `Tahun`, `Bulan` (kosong jika bayaran tahunan), `Jumlah (RM)`, `Tarikh Bayar`, `Kaedah`, `Rujukan`. Pemetaan: padankan IC ke `members`, cari `fee_dues` yang berkaitan (jana jadual dahulu), cipta `payments` (kaedah 'Import', status 'Diluluskan'), sambung melalui `payment_items`, tandakan `fee_dues` Dibayar dengan `cara_bayar` = 'Import'. Tiada resit dijana. Semakan: jumlah RM dalam laporan kutipan per tahun sama dengan jumlah dalam fail; bilangan guru lunas per tahun sepadan.

**Jana jadual yuran (F-05)**: untuk setiap tahun aktif dalam `fee_rates` dan setiap guru, cipta baris bulan 1 hingga 12 daripada `tarikh_mula_yuran` hingga bulan terakhir keahlian aktif (atau hingga `tarikh_status` jika bukan Aktif). `INSERT OR IGNORE` supaya selamat dijalankan semula dan tidak menimpa status bayaran. Jalankan ikut kelompok per daerah/tahun.

**Sebelum import**: sanitasi `=+-@` untuk semua nilai teks yang dikesan sebagai formula.

## 8. Backup & Retention

- Backup berkala: eksport penuh data (Excel/CSV) melalui menu Laporan sekali sebulan dan disimpan dalam Drive persatuan; fail SQL dump melalui `wrangler d1 export` atau muat turun dari konsol sebelum perubahan skema besar. D1 mungkin ada pemulihan titik masa (Time Travel); tempoh pada pelan percuma perlu disahkan.
- Fail dalam Drive: salinan dalam Drive persatuan sendiri ialah backup fail.
- Retention (perlu disahkan dengan persatuan): rekod kewangan (payments, receipts, fee_dues) simpan 10 tahun; tiada rekod dihapus kira; lampiran tuntutan dan aduan arkib/padam selepas kes selesai mengikut dasar persatuan; `sessions` dan `login_attempts` dibersihkan automatik; `audit_log` simpan 2 tahun.
- Guru yang berhenti: tandakan status, jangan padam baris (jejak kewangan dikekalkan).
