# IPD: e-Takmir Melaka

Rujuk: 01-PRD.md, 02-TRD.md, 03-AFD.md, 04-DBD.md, 05-BSD.md (dan db/schema.sql, db/seed.sql)

## 1. Overview

Build dibuat dalam 10 fasa. Setiap fasa menghasilkan sesuatu yang boleh dibuka dan diuji; jangan mula fasa baharu sebelum fasa sebelumnya lulus ujian. Susunan fasa mengikut kebergantungan: akaun dahulu, kemudian data guru, kemudian yuran, kemudian bayaran, dan akhir sekali modul yang client belum putuskan (tuntutan). Risiko terbesar (Bayarcash dan Drive Gateway) diuji awal dalam Fasa 0 supaya tidak menjadi kejutan di hujung projek.

## 2. Goals

Sistem dianggap siap bila: 300 guru dan jadual yuran 2020-2027 ada dalam sistem; guru boleh log masuk (Google atau IC), bayar yuran online dan dengan slip; bendahari boleh lulus slip dan resit dijana; aduan dan tuntutan berfungsi; laporan boleh di-export ke PDF dan Excel; pentest asas lulus; sistem live pada domain pilihan dan diserahkan kepada client berserta manual ringkas.

## 3. Prasyarat

| Item | Siapa sediakan | Diperlukan untuk |
|------|---------------|------------------|
| Akaun Cloudflare (percuma) | AnnurPro sementara, persatuan kemudian | Fasa 0 |
| Akaun GitHub (repo) | AnnurPro | Fasa 0 |
| Akaun Google persatuan (Drive) untuk simpan fail dan jalankan Apps Script | Persatuan (sementara guna akaun ujian) | Fasa 0 |
| Google Cloud: OAuth Client ID untuk Google Sign-In | AnnurPro, kemudian persatuan | Fasa 1 |
| Akaun merchant Bayarcash persatuan (portal key, API token, API secret key) dan akaun sandbox untuk pembangunan | Persatuan | Fasa 0 (spike), Fasa 5 |
| Senarai guru (PDF, perlu ditukar kepada Excel) | Client | Fasa 2 |
| Rekod bayaran 2020-2025 | Client | Fasa 3 |
| Kadar yuran 2020-2027 | Client (admin boleh isi sendiri) | Fasa 3 |
| Logo, warna, contoh resit | Client | Fasa 4 (boleh tanpa, guna placeholder) |
| Jenis, kadar, syarat dan aliran tuntutan | Client (HOLD) | Fasa 7 |
| Domain/subdomain | Client | Fasa 9 |

## 4. Fasa Pelaksanaan

Anggaran dalam hari kerja vibe coding (kebanyakan masa pergi pada requirement dan QA). Angka ialah anggaran awal dan bergantung pada kelajuan client menjawab.

| Fasa | Kerja | Feature | Hasil yang boleh diuji | Anggaran |
|------|-------|---------|------------------------|----------|
| 0 | Setup: repo, Worker, D1 (run schema.sql dan seed.sql), Apps Script Drive Gateway, spike Bayarcash sandbox, skeleton PWA | F-17 (asas) | Halaman "Hello" live di workers.dev; jadual D1 wujud; fail ujian boleh diupload ke Drive dan dibaca semula melalui Worker; payment intent sandbox RM1 berjaya dengan callback disahkan (atau keputusan fallback BCL) | 1 hingga 1.5 hari |
| 1 | Auth, role, sesi, aktivasi, notis privasi, audit asas | F-01, F-02, F-16, F-15 (asas) | Admin pertama dicipta; guru aktifkan akaun dengan kod dan log masuk dengan IC dan Google; role salah ditolak di server | 2 hingga 3 hari |
| 2 | Pangkalan data guru dan import | F-03, F-04 | 300 guru diimport; senarai tapis ikut daerah; gambar boleh di-upload dan dipaparkan | 2 hari |
| 3 | Kadar yuran, jana jadual, jadual yuran, import bayaran lama | F-05, F-06, F-10 | Kadar 2020-2027 ditetapkan; jadual dijana; matriks dan Yuran Saya betul; rekod lama diimport dan status tepat | 2 hingga 3 hari |
| 4 | Bayaran manual, kelulusan bendahari, resit | F-08, F-09 | Guru upload slip; bendahari lulus; resit PDF dengan no. siri; tolak dengan sebab berfungsi | 2 hingga 3 hari |
| 5 | Bayaran online Bayarcash | F-07 | Bayaran RM1 sebenar menukar status automatik; callback berulang atau palsu tidak mengubah apa-apa; Semak status dan skrin proses semula berfungsi | 2 hingga 3 hari |
| 6 | Aduan | F-12 | Guru hantar; hanya YDP/Setiausaha/Admin nampak semua; Bendahari dan guru lain ditolak di API | 1 hari |
| 7 | Tuntutan (selepas client maklum konfigurasi; enjin fleksibel boleh dibina lebih awal) | F-11 | Tuntutan dihantar dan diproses melalui semua peringkat dengan sejarah | 2 hingga 3 hari |
| 8 | Laporan, export, dashboard, audit log penuh | F-13, F-14, F-15 | Semua laporan export PDF/Excel dan jumlah sama dengan skrin | 2 hari |
| 9 | Add-on pilihan (jika dipersetujui) | F-18, F-19 | Semakan resit awam; butang peringatan WhatsApp | 1 hari |
| 10 | Ujian penuh, pentest, UAT bersama client, deploy production, serahan | semua | Sistem live, akaun diserah, manual dan sesi latihan selesai | 3 hingga 4 hari |

Jumlah anggaran: lebih kurang 20 hingga 28 hari kerja jika tiada tunggu maklumat client. Fasa 7 boleh ditangguh tanpa menghalang go-live Fasa 1 hingga 6 dan 8.

## 5. Senarai Task Terperinci

### Fasa 0: Setup
- [ ] 0.1 Cipta repo GitHub `etakmir-melaka` dengan struktur: `public/` (PWA), `src/` (Worker), `db/` (schema.sql, seed.sql), `gateway/` (kod Apps Script), `wrangler.toml`.
- [ ] 0.2 Cipta D1 database; jalankan `db/schema.sql` kemudian `db/seed.sql` di konsol D1; sahkan 22 jadual dan seed (3 daerah, 8 baris fee_rates, 4 jenis tuntutan).
- [ ] 0.3 Cipta Worker dengan static assets dari `public/` dan route `/api/*`; ikatkan D1 sebagai binding `DB`. Deploy dan sahkan `/api/health` memulangkan OK.
- [ ] 0.4 Bina Apps Script Drive Gateway (BSD seksyen 5, TRD seksyen 6): web app "Execute as me", akses "Anyone", terima POST dengan rahsia dalam body; tindakan `upload`, `download`, `delete`; cipta folder `e-Takmir Melaka/{gambar,slip,tuntutan,aduan}`. Letak `GATEWAY_URL` dan `GATEWAY_SECRET` sebagai Worker secrets.
- [ ] 0.5 Bina `/api/files` (upload/download) dan uji dengan satu gambar dan satu PDF; sahkan tiada pautan Drive didedahkan.
- [ ] 0.6 Spike Bayarcash (sandbox): daftar akaun sandbox, dapatkan portal key, API token dan API secret key; baca dokumentasi rasmi untuk algoritma checksum payment intent dan callback; dengan Worker ujian cipta satu payment intent RM1, bayar di sandbox, terima callback, sahkan checksum, dan tanya transaksi ikut order number. Jika pendaftaran merchant persatuan tersekat atau checksum tidak dapat dilaksanakan, putuskan fallback BCL (TRD seksyen 8) dan kemas kini `settings.gateway`.
- [ ] 0.7 Skeleton PWA: manifest, service worker (cache aset statik sahaja, jangan cache respons API), ikon placeholder, tema DBD (token CSS).
- [ ] 0.8 Tetapkan header keselamatan (CSP, X-Content-Type-Options, Referrer-Policy, frame-ancestors none) pada semua respons.

### Fasa 1: Auth (F-01, F-02, F-16, F-15)
- [ ] 1.1 Laluan `/setup` sekali guna (BSD seksyen 6 langkah 3) yang mencipta admin pertama dan terkunci selepas guna.
- [ ] 1.2 Fungsi hash kata laluan (PBKDF2, salt per pengguna), uji kos CPU; laraskan iterasi.
- [ ] 1.3 Bina S-01 Log Masuk: log masuk IC + kata laluan dengan mesej ralat generik dan had percubaan 8/5 minit (`login_attempts`).
- [ ] 1.4 Sesi: cipta token rawak, simpan hash, cookie HttpOnly Secure SameSite=Strict, `requireAuth(roles)`, logout memadam sesi, semak `Origin` untuk POST/PUT/DELETE.
- [ ] 1.5 Google Sign-In: sahkan ID token di Worker (tandatangan, `aud`, `exp`); padankan `users.email`; email tidak didaftar ditolak.
- [ ] 1.6 S-26 Urus Pengguna dan kod aktivasi (jana kod 8 aksara, simpan hash, sah 7 hari, export senarai kod); S-02 Aktivasi (IC + kod, set kata laluan, pautkan Gmail).
- [ ] 1.7 S-03 Notis Privasi + `consents`; sekat akses sehingga diterima; versi notis dalam `settings`.
- [ ] 1.8 S-29 Akaun Saya (tukar kata laluan memadam sesi lain, pautkan Gmail).
- [ ] 1.9 `audit_log` untuk log masuk berjaya/gagal, aktivasi, tukar kata laluan, ubah role.
- [ ] 1.10 Shell navigasi mengikut role (AFD seksyen 5) dan S-04 Dashboard kosong.

### Fasa 2: Guru (F-03, F-04)
- [ ] 2.1 API dan skrin S-05 Senarai Guru (carian nama/IC, tapis daerah/status, paginasi); IC bertopeng ikut role.
- [ ] 2.2 S-07 Tambah/Edit dan S-06 Profil; guru hanya ubah telefon, email dan gambar sendiri (peraturan BSD seksyen 4).
- [ ] 2.3 Upload dan mampatan gambar di pelayar (maks 1280px, JPEG); guru dan admin boleh upload; gambar diganti memadam fail lama.
- [ ] 2.4 S-08 Import Guru: baca Excel/CSV di pelayar (SheetJS), pratonton, ralat per baris (IC tidak sah, pendua dalam fail dan dalam DB, daerah tidak dikenali), hantar ikut kelompok 100 baris; rekod dalam `import_batches`.
- [ ] 2.5 Sanitasi formula untuk semua teks diimport dan di-export.

### Fasa 3: Yuran (F-05, F-06, F-10)
- [ ] 3.1 S-17 Tetapan Kadar: edit `fee_rates` per tahun; butang Jana Jadual (idempotent, kelompok per daerah/tahun) mengikut BSD seksyen 7.
- [ ] 3.2 S-09 Jadual Yuran: matriks (desktop) dan paparan kad (telefon), tapis daerah/tahun/status, legend.
- [ ] 3.3 S-10 Yuran Saya: status sendiri, pilih bulan atau tahun, peraturan bayaran tahunan (BSD/PRD andaian 1); jumlah dikira di server.
- [ ] 3.4 Tindakan admin: kecualikan bulan dengan catatan; tukar status guru dan kesannya pada jadual.
- [ ] 3.5 S-18 Import Rekod Bayaran Lama (BSD seksyen 7), semak jumlah selepas import.

### Fasa 4: Manual dan Resit (F-08, F-09)
- [ ] 4.1 S-11 Pilih Kaedah dan S-12 Hantar Slip: cipta `payments` (Menunggu Kelulusan), `payment_items`, tukar `fee_dues` kepada Menunggu Pengesahan dalam satu transaksi; elak satu due berada dalam dua bayaran aktif.
- [ ] 4.2 S-14 Giliran Kelulusan: senarai, paparan slip, Lulus (jana resit, tandakan Dibayar) atau Tolak (wajib sebab; due kembali Belum Bayar); pengasingan tugas.
- [ ] 4.3 Jana no. resit atomik (`counters`) dan `kod_semakan`; satu resit bagi satu bayaran (UNIQUE).
- [ ] 4.4 S-15 Senarai Bayaran dan S-16 Resit (PDF jsPDF/cetak A5); guru hanya nampak sendiri.
- [ ] 4.5 Audit untuk lulus/tolak/cetak resit.

### Fasa 5: Bayarcash (F-07)
- [ ] 5.1 Endpoint cipta bayaran: kira jumlah di server, minta email dan telefon pembayar, cipta `payments` (Menunggu Bayaran) dengan `rujukan` sebagai `order_number`, cipta payment intent dengan idempotency key UUID v4, pulangkan URL bayaran Bayarcash.
- [ ] 5.2 `/api/gateway/callback`: sahkan checksum dengan API secret key; upsert `gateway_events` sebelum proses; tanya API Bayarcash ikut order number; sahkan status 3, order dan jumlah; kemudian ubah `payments`, `fee_dues` dan jana resit dalam satu batch; panggilan berulang tidak melakukan apa-apa kali kedua; checksum tidak sah ditolak dan direkod.
- [ ] 5.3 S-13 Status Bayaran Online: laluan `return_url`, semak status terus dengan Bayarcash, paparan Menunggu/Berjaya/Gagal dengan semakan berkala.
- [ ] 5.4 S-31 dan butang "Semak status": skrin admin semak dan proses semula transaksi, serta paparan ralat.
- [ ] 5.5 Ujian: RM1 di sandbox; sebelum go-live RM1 sebenar di production dengan akaun persatuan.
- [ ] 5.6 Letak peringatan kalendar untuk tamat tempoh API token Bayarcash.

### Fasa 6: Aduan (F-12)
- [ ] 6.1 S-23 Borang Aduan (guru dan admin), lampiran pilihan.
- [ ] 6.2 S-22 dan S-24: senarai dan butiran; YDP, Setiausaha, Admin nampak semua dan boleh tukar status dan tulis catatan dalaman; guru nampak aduan sendiri (tajuk, status) sahaja; Bendahari ditolak di server.
- [ ] 6.3 Audit setiap kali aduan dibuka oleh YDP/Setiausaha/Admin.

### Fasa 7: Tuntutan (F-11)
- [ ] 7.1 S-27 pengurusan `claim_types` (nama, kadar, had, syarat, dokumen diperlukan) tanpa ubah kod.
- [ ] 7.2 S-19/S-20: borang tuntutan mengikut jenis, lampiran, persetujuan data kesihatan bila `perlu_persetujuan_kesihatan` = 1.
- [ ] 7.3 S-21: aliran peringkat (Setiausaha semak, Bendahari sahkan, YDP lulus, Bendahari rekod bayaran) dengan `claim_events` hanya tambah; peralihan status dikawal server.
- [ ] 7.4 Sesuaikan aliran dan syarat apabila client maklum (kemas kini PRD andaian 7 dan Changelog).

### Fasa 8: Laporan dan Dashboard (F-13, F-14, F-15)
- [ ] 8.1 S-25 Laporan: senarai guru, penyata yuran guru, tunggakan (ikut tahun/daerah), kutipan (tempoh/kaedah), senarai resit, tuntutan, aduan (role terhad).
- [ ] 8.2 Export PDF (jsPDF) dan Excel (SheetJS) dengan sanitasi formula dan pengepala persatuan.
- [ ] 8.3 S-04 Dashboard ikut role; angka mesti sama dengan laporan.
- [ ] 8.4 S-28 Audit Log (tapis pengguna/tarikh/tindakan); pembersihan automatik `sessions`/`login_attempts`.

### Fasa 9: Add-on (F-18, F-19) (jika dipersetujui)
- [ ] 9.1 S-30 Semak Resit Awam: masukkan kod, paparkan nombor resit, tarikh, jumlah, nama bertopeng (tiada IC); had kadar.
- [ ] 9.2 Butang peringatan WhatsApp (`wa.me`) dengan mesej templat pada senarai tunggakan.

### Fasa 10: Ujian, deploy, serahan
- [ ] 10.1 Jalankan pelan testing seksyen 6 sepenuhnya dan betulkan.
- [ ] 10.2 Jalankan checklist pentest (akses tanpa sesi, role salah, IDOR `member_id`/`file_id`/`payment_id`, upload fail berbahaya, injeksi, header, rahsia dalam kod/repo, webhook palsu).
- [ ] 10.3 UAT bersama YDP, Setiausaha, Bendahari dan 5 guru contoh; kumpul pembetulan dalam satu pusingan.
- [ ] 10.4 Deploy production (seksyen 7), sambung domain, tukar Bayarcash sandbox kepada production (akaun merchant persatuan), import data sebenar.
- [ ] 10.5 Serahan akaun (Cloudflare, GitHub, Google, Bayarcash), manual ringkas (admin, bendahari, guru) dan sesi latihan.

## 6. Pelan Testing

| Ujian | Cara | Lulus bila |
|-------|------|-----------|
| Login setiap role | Log masuk sebagai admin, YDP, Setiausaha, Bendahari, guru (IC dan Google) | Masuk ke skrin dan menu yang betul |
| Aktivasi | Guna kod betul, salah, tamat, dan guna dua kali | Hanya kod sah sekali guna diterima; mesej ralat generik |
| Had percubaan | 9 percubaan salah dalam 5 minit | Disekat sementara |
| Akses tanpa kebenaran | Panggil API admin tanpa sesi dan dengan sesi guru (curl/Postman) | 401/403 di server |
| IDOR | Guru A tukar `member_id`/`payment_id`/`file_id` kepada milik guru B | Ditolak atau data kosong |
| Aduan | Bendahari dan guru lain cuba buka aduan orang lain terus melalui API | 403 |
| Import guru | Fail 300 baris dengan 10 ralat sengaja (IC pendua, IC pendek, daerah salah, sel `=cmd`) | Ralat dilaporkan per baris; sel formula dineutralkan; baris sah masuk |
| Jana jadual | Jana dua kali untuk satu tahun | Tiada baris pendua; status bayaran tidak berubah |
| Prestasi jadual | Buka S-09 untuk satu daerah (lebih kurang 100 guru x 12 bulan) | Kurang 3 saat pada telefon |
| Bayaran slip | Hantar, lulus, tolak, hantar semula | Status betul, resit hanya selepas lulus; tiada resit untuk ditolak |
| Kembar | Dua tab hantar bayaran bagi bulan yang sama | Hanya satu diterima |
| Bayarcash | Bayar RM1 di sandbox kemudian RM1 sebenar; hantar semula callback; callback palsu (checksum salah, order tidak wujud, jumlah tidak sepadan); tutup tab sebelum kembali ke sistem | Dibayar sekali sahaja; palsu ditolak dan direkod; status betul melalui Semak status |
| Resit | Jana banyak resit serentak | No. resit unik dan berurutan |
| Tuntutan | Hantar dan proses melalui semua peringkat; cuba langkau peringkat | Langkauan ditolak; sejarah lengkap |
| Export | Export semua laporan ke PDF dan Excel | Jumlah sama dengan skrin; formula dineutralkan |
| Fail | Upload fail .exe bertukar nama .jpg, fail 10 MB | Ditolak mengikut magic bytes/saiz |
| Mobile | Buka di telefon Android dan iPhone | Tiada skrol mendatar, butang 44px, boleh pasang PWA |
| Sesi | Logout, guna cookie lama; tunggu tamat sesi | Ditolak di server |

## 7. Deployment

Langkah asas untuk orang bukan IT. Setiap langkah dilakukan sekali sahaja.

1. Buka dash.cloudflare.com, daftar atau log masuk. Pilih "Workers & Pages" kemudian "Storage & Databases" > "D1" dan klik "Create database". Nama: `etakmir`.
2. Buka D1 itu, klik tab "Console". Salin seluruh isi `db/schema.sql`, tampal, tekan Execute. Kemudian salin `db/seed.sql`, tampal, Execute. Anda patut nampak 22 jadual di tab "Tables".
3. Di GitHub, cipta repo dan muat naik semua fail projek (Claude akan beri fail siap).
4. Di Cloudflare: "Workers & Pages" > "Create" > "Connect to Git", pilih repo. Tetapkan nama Worker `etakmir-melaka` dan sambungkan binding D1 bernama `DB` ke database `etakmir`.
5. Di Worker > "Settings" > "Variables and Secrets", tambah secrets satu demi satu: `GATEWAY_URL`, `GATEWAY_SECRET`, `BAYARCASH_API_TOKEN`, `BAYARCASH_API_SECRET_KEY`, `BAYARCASH_PORTAL_KEY`, `BAYARCASH_ENV`, `GOOGLE_CLIENT_ID`, `SETUP_TOKEN`. Jangan tampal nilai ini dalam chat atau repo.
6. Buka Apps Script (script.google.com) dengan akaun Google persatuan, tampal kod dalam folder `gateway/`, "Deploy" > "New deployment" > jenis Web app > Execute as: Me > Who has access: Anyone. Salin URL ke secret `GATEWAY_URL`. Tetapkan rahsia dalam Project Settings > Script Properties.
7. Buka `https://<nama-worker>.workers.dev/setup` dengan `SETUP_TOKEN` untuk cipta admin pertama. Selepas siap, padam secret `SETUP_TOKEN`.
8. Callback URL dan return URL dihantar oleh sistem bersama setiap payment intent, jadi tiada alamat webhook tetap untuk ditetapkan. Semak dalam portal Bayarcash sama ada domain perlu didaftar; tetapkan `BAYARCASH_ENV` kepada `sandbox` semasa ujian dan `production` semasa go-live.
9. Sambung domain: Worker > "Settings" > "Domains & Routes" > tambah domain persatuan (jika ada). Kemudian tambah domain itu dalam Google Cloud OAuth (Authorized JavaScript origins) untuk Google Sign-In.
10. Ujian akhir: bayar RM1, upload satu slip, jana satu resit, log masuk dengan Google dan dengan IC.

Selepas serahan, setiap perubahan kod: kemas kini repo GitHub dan Cloudflare deploy secara automatik dalam lebih kurang 1 minit.

## 8. Milestone

Tarikh sasaran belum ditetapkan kerana client belum beri deadline. Isi apabila persetujuan dicapai.

| Milestone | Tarikh sasaran (DD/MM/YYYY) | Pemilik | Status |
|-----------|-----------------------------|---------|--------|
| Dokumen 1-6 diluluskan client | (belum ditetapkan) | Client dan Dr. Ruz | Menunggu |
| Fasa 0 dan 1 siap (login berfungsi) | (belum ditetapkan) | Dr. Ruz | Belum mula |
| Senarai guru diterima (Excel) | (belum ditetapkan) | Client | Menunggu |
| Fasa 2 dan 3 siap (guru dan jadual yuran) | (belum ditetapkan) | Dr. Ruz | Belum mula |
| Kadar yuran dan rekod lama diterima | (belum ditetapkan) | Client | Menunggu |
| Fasa 4 dan 5 siap (bayaran manual dan Bayarcash) | (belum ditetapkan) | Dr. Ruz | Belum mula |
| Fasa 6 dan 8 siap (aduan, laporan) | (belum ditetapkan) | Dr. Ruz | Belum mula |
| Konfigurasi tuntutan diterima | (belum ditetapkan) | Client | HOLD |
| Fasa 7 siap (tuntutan) | (belum ditetapkan) | Dr. Ruz | Belum mula |
| UAT dan go-live | (belum ditetapkan) | Semua | Belum mula |

## 9. Serahan & Revisi

- Diserahkan: pautan sistem live, akaun admin, pemindahan akaun Cloudflare/GitHub/Google/Bayarcash kepada persatuan (atau akses pentadbir), manual ringkas (PDF) untuk admin, bendahari dan guru, senarai rahsia dan tarikh luput (token Bayarcash), sesi latihan satu kali.
- Pusingan revisi termasuk: satu pusingan selepas UAT (Fasa 10.3). Pembetulan pepijat sentiasa percuma dalam tempoh jaminan yang dipersetujui.
- Dikira add-on (kuotasi berasingan): F-18, F-19; resit untuk bayaran lama yang diimport; perubahan aliran tuntutan selepas Fasa 7 siap; payment gateway tambahan; integrasi email/SMS/WhatsApp automatik; laporan baharu selain senarai dalam F-13; multi-persatuan; perubahan skop selepas dokumen diluluskan.
- Selepas serahan: caj hosting RM0 pada pelan percuma; kos hanya caj transaksi Bayarcash dan domain jika ada.

## 10. Risiko

| Risiko | Kesan | Cara kurangkan |
|--------|-------|----------------|
| Data guru dalam PDF scan, kualiti rendah | Import lambat dan ralat IC | Minta Excel; jika tiada, OCR dan semak tangan dengan wakil persatuan sebelum import |
| Rekod bayaran lama tidak lengkap atau tidak konsisten | Jadual 2020-2025 tidak tepat | Import dengan laporan ralat; benarkan admin betulkan satu per satu; tetapkan tarikh potong data bersama bendahari |
| Kadar yuran atau peraturan bayaran tahunan tidak jelas | Jadual dijana salah | Sahkan kadar dan peraturan sebelum Fasa 3; jana jadual boleh dijalankan semula tanpa menimpa status bayaran |
| Pendaftaran merchant Bayarcash persatuan lambat atau ditolak | Bayaran online tertangguh | Mulakan pendaftaran awal; bina dengan sandbox; fallback BCL (TRD seksyen 8); bayaran manual tetap boleh digunakan |
| Callback Bayarcash gagal atau dipalsukan | Guru bayar tetapi status tidak berubah, atau bayaran palsu | Sahkan checksum dan tanya API Bayarcash; rekod `gateway_events`; butang Semak status; skrin proses semula |
| Apps Script lambat atau kuota | Upload slip tersekat | Mampatan di pelayar, had saiz, paparan ralat jelas; fallback pindah ke R2 jika persatuan sanggup beri kad |
| CPU PBKDF2 melebihi had percuma | Log masuk gagal | Uji awal Fasa 1; laras iterasi atau naik taraf Workers |
| Client lambat beri konfigurasi tuntutan | Fasa 7 tertangguh | Fasa 7 diasingkan; go-live tanpa modul ini boleh dibuat dahulu |
| Kebocoran data IC dan dokumen kesihatan | Pelanggaran PDPA | Kawalan akses server, IC bertopeng, fail melalui API sahaja, audit log, pentest, prosedur kebocoran |
| Guru tiada Gmail atau lupa kata laluan | Beban admin | Dua cara login; reset melalui kod aktivasi baharu |
| Akaun pembangunan dan akaun persatuan bercampur | Masalah serahan | Dokumenkan setiap akaun dan jadual pemindahan (seksyen 9); guna akaun persatuan seawal mungkin |
| Pertukaran jawatan YDP/SU/Bendahari | Kehilangan akses atau akses tidak sepatutnya | Admin tukar role dalam S-26; role disemak setiap permintaan |

## Arahan penutup untuk AI coding tool

> Baca 01-PRD.md hingga 06-IPD.md dan fail dalam db/. Bina sistem mengikut IPD, mulakan dengan Fasa 0. Selepas setiap fasa, berhenti, ringkaskan apa yang siap dan cara untuk test, dan tunggu saya sahkan sebelum sambung fasa seterusnya. Jangan ubah skop atau skema tanpa tanya. Ikut peraturan keselamatan dalam TRD seksyen 5 dan 6 dan akses kawalan BSD seksyen 4.
