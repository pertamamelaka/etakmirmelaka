# TRD: e-Takmir Melaka

Rujuk: 01-PRD.md (F-01 hingga F-19, R-01 hingga R-05)

## 1. Overview

Frontend ialah PWA vanilla HTML/CSS/JS (tanpa build tool) yang dihidangkan oleh Cloudflare Worker yang sama dengan API (same-origin, jadi cookie sesi HttpOnly boleh digunakan). Worker menyimpan data dalam Cloudflare D1 (SQLite). Gambar guru dan slip disimpan dalam Google Drive akaun persatuan melalui satu Apps Script kecil ("Drive Gateway") yang hanya boleh dipanggil oleh Worker. Bayaran online melalui Bayarcash API v3 terus; callback Bayarcash disahkan dengan checksum dan disemak semula melalui API Bayarcash sebelum bayaran ditanda berjaya. Stack ini sama dengan sistem merit demerit (Cloudflare Workers + D1 + Google Drive), ditambah payment gateway.

## 2. Technical Goals

- Pengguna: lebih kurang 300 ahli, serentak biasanya kurang 30 orang. Puncak pada hujung bulan atau hujung tahun.
- Telefon dahulu (kebanyakan guru guna telefon), desktop untuk bendahari/admin.
- Kos hosting: RM0 pada pelan percuma. Satu-satunya kos berulang ialah caj transaksi Bayarcash (perlu disahkan dengan Bayarcash).
- PWA boleh dipasang. Offline penuh tidak diperlukan; halaman memaparkan mesej jelas bila tiada rangkaian.
- Data akan kekal sekurang-kurangnya 5 tahun tanpa penyelenggaraan berat.

## 3. Technology Stack

| Layer | Teknologi | Fungsi | Sebab dipilih |
|-------|-----------|--------|---------------|
| Frontend | Vanilla HTML/CSS/JS (ES modules), PWA (manifest + service worker) | Semua skrin AFD | Tiada build, mudah diedit dan dideploy, sama dengan projek lain |
| Backend/API | Cloudflare Worker (JavaScript) | Auth, semakan role, logik yuran/bayaran/tuntutan, callback Bayarcash | Percuma, laju, satu tempat untuk semakan keselamatan |
| Database | Cloudflare D1 (SQLite) | Semua data | SQL sebenar untuk laporan dan relasi, percuma, tiada kad diperlukan untuk pelan percuma |
| Auth | Sesi sendiri dalam D1 (token rawak, hash disimpan), cookie HttpOnly; Google Sign-In (ID token disahkan di Worker) dan No. IC + kata laluan | F-01, F-02 | Dua pilihan login ikut cadangan client |
| Hosting | Cloudflare Workers dengan static assets | Hidang PWA dan API pada domain sama | Elak masalah cookie lintas domain |
| Storan fail | Google Drive (akaun persatuan) melalui Apps Script Drive Gateway | Gambar guru, slip, lampiran tuntutan/aduan | Tiada R2 (perlukan kad). Apps Script lebih mudah ditetapkan daripada OAuth Google Cloud untuk orang bukan IT |
| Payment | Bayarcash API v3 (terus) | F-07 | Payment intent dengan jumlah tepat bagi setiap bayaran, callback bertandatangan (checksum), sandbox untuk ujian. BCL hanya fallback |
| PDF/Excel | jsPDF + SheetJS (xlsx) dimuat dari cdnjs dengan versi dikunci dan SRI hash | F-09, F-13 | Jana di pelayar, tiada server tambahan |
| Notifikasi | Pautan wa.me sahaja (F-19) | Peringatan tunggakan | Tiada kos dan tiada API |

Perbezaan daripada merit demerit: frontend dihidang oleh Worker yang sama (bukan Netlify) supaya cookie sesi HttpOnly + SameSite=Strict berfungsi tanpa CORS dan tanpa token dalam localStorage. Jika client atau Dr. Ruz mahu juga Netlify, API perlu CORS ketat dan token dalam header; ini tidak disyorkan.

## 4. Seni Bina

```mermaid
flowchart LR
  B[Pelayar / PWA guru dan pentadbir] -->|HTTPS, cookie sesi| W[Cloudflare Worker: static assets + /api]
  W --> D[(D1: database)]
  W -->|POST + rahsia kongsi| G[Apps Script Drive Gateway]
  G --> F[(Google Drive persatuan: gambar, slip, lampiran)]
  B -->|Bayar| BC[Halaman bayaran Bayarcash]
  BC -->|callback_url /api/gateway/callback| W
  W -->|cipta payment intent dan semak transaksi| API[API Bayarcash v3]
  B -->|Google Sign-In| GS[Google Identity]
  W -->|semak ID token| GS
```

Aliran fail: pelayar mampatkan gambar (maks sisi panjang 1280px, JPEG, sasaran kurang 300 KB; PDF slip maks 2 MB), hantar ke `/api/files` (Worker semak sesi dan kebenaran), Worker hantar ke Apps Script, simpan `drive_file_id` dalam D1. Muat turun/papar fail melalui `/api/files/:id` yang menyemak kebenaran dahulu. Pautan Drive tidak pernah didedahkan.

## 5. Authentication & Authorization

**Cara login (F-01)**

1. Google Sign-In: pelayar dapat Google ID token; Worker sahkan tandatangan dan `aud` (Client ID), kemudian cari `users.email` yang sepadan dan aktif. Email yang tidak didaftar ditolak.
2. No. IC + kata laluan: Worker semak hash kata laluan. Mesej ralat sama untuk IC salah dan kata laluan salah.

**Aktivasi (F-02)**: IC bukan rahsia, jadi akaun tidak boleh dicipta hanya dengan IC. Admin jana kod aktivasi 8 aksara sekali guna (sah 7 hari, hanya hash disimpan) dan berikan kepada guru melalui WhatsApp. Guru masukkan IC + kod, kemudian tetapkan kata laluan dan/atau pautkan Gmail. Ini langkah wajib untuk kedua-dua cara login.

**Kata laluan**: hash di Worker menggunakan PBKDF2-SHA256 (WebCrypto) dengan salt unik per pengguna dalam lajur berasingan. Bilangan iterasi ialah tetapan dalam kod. Perlu diuji dalam Fasa 1 sama ada kos CPU muat dalam had pelan percuma Workers; jika tidak, kurangkan iterasi (minimum salted SHA-256 mengikut checklist keselamatan) atau pertimbang Workers Paid. Tiada salt tunggal dalam kod.

**Sesi (checklist Teknik 3)**: token 32 bait rawak; hanya hash SHA-256 token disimpan dalam jadual `sessions` bersama `expires_at`. Cookie `HttpOnly; Secure; SameSite=Strict; Path=/`. TTL 12 jam (admin/bendahari 4 jam, boleh diubah). Setiap request API disahkan terhadap D1. Logout memadam baris sesi di server. Tukar kata laluan memadam semua sesi lain pengguna itu.

**Semakan role di server (Teknik 4)**: setiap endpoint dibalut `requireAuth(roles)`; data dalam respons ditapis di server (cth guru hanya nampak `member_id` sendiri). Butang yang disorok dalam UI bukan kawalan keselamatan. Perlindungan CSRF: SameSite=Strict, semak header `Origin` untuk method yang mengubah data, dan `Content-Type: application/json` wajib.

**Rate limiting (Teknik 5)**: jadual `login_attempts` (kunci = IC atau email + IP); 8 percubaan gagal dalam 5 minit menyekat 15 minit. Had juga pada aktivasi kod dan reset.

**Reset kata laluan**: tiada email reset. Admin jana kod aktivasi baharu (reset) selepas sahkan identiti guru melalui WhatsApp.

## 6. Keselamatan

- Tiada credential dalam frontend. Rahsia (Bayarcash API token, API secret key, portal key, rahsia Drive Gateway, Google Client Secret jika perlu) disimpan sebagai Worker secrets. Google Client ID sahaja yang boleh dalam kod frontend.
- Validasi input di server untuk semua endpoint (jenis, panjang, enum, IC 12 digit, jumlah tidak negatif). SQL hanya melalui prepared statement (`bind`).
- Output dipaparkan dengan `textContent`, bukan `innerHTML`, untuk data dari pengguna. Content-Security-Policy ketat (script hanya dari domain sendiri dan cdnjs dengan SRI).
- Sanitasi formula untuk semua fail Excel yang di-export (sel bermula `=`, `+`, `-`, `@` di-prefix `'`) dan semasa import.
- Bayarcash: callback disahkan dengan checksum menggunakan API secret key dan tidak dipercayai semata-mata; selepas itu sistem tanya API Bayarcash ikut order number dan sahkan status Berjaya, order dan jumlah sebelum ubah apa-apa; idempotent melalui `gateway_events.order_no` unik dan semakan status `payments`; payment intent dicipta dengan idempotency key (UUID v4).
- Fail: semakan jenis MIME dan magic bytes (JPEG/PNG/PDF), had saiz, nama fail disanitasi, tiada fail boleh dilaksana.
- Apps Script Drive Gateway: web app "Execute as me", hanya terima POST dengan rahsia kongsi dalam body, tolak selain itu. Rahsia disimpan dalam Script Properties dan Worker secret.
- Audit log (F-15) untuk log masuk, ubah data guru, lulus/tolak bayaran, tuntutan, lihat aduan.
- Backup: eksport D1 berkala (lihat BSD seksyen 8).
- Sebelum go-live, jalankan checklist pentest (akses endpoint tanpa sesi, role salah, IDOR pada `member_id`/`file_id`, header keselamatan).

**PDPA 2010 (data peribadi)**

| Data | Tujuan | Siapa boleh baca |
|------|--------|-----------------|
| Nama, No. IC, daerah, gambar | Pengenalan ahli dan padanan akaun | Admin, YDP, Setiausaha, Bendahari (IC penuh); guru sendiri. Selain itu IC bertopeng |
| Telefon, email, sekolah, waris (pilihan) | Hubungan dan tuntutan | Admin, YDP, Setiausaha; guru sendiri |
| Slip bayaran | Pengesahan yuran. Boleh mengandungi nama bank/no. akaun guru | Guru sendiri, Bendahari |
| Lampiran tuntutan (sijil kematian, surat hospital) | Menilai tuntutan. Surat hospital ialah maklumat kesihatan (data sensitif) | Guru sendiri, Setiausaha, Bendahari, YDP, hanya sepanjang tuntutan |
| Aduan | Rekod aduan | YDP, Setiausaha, Admin; pengadu (tajuk/status sendiri) |

Perkara yang perlu ada: notis privasi dan persetujuan (F-16), persetujuan jelas untuk data kesihatan, tempoh simpanan (kewangan 7 tahun, perlu disahkan; lampiran tuntutan dipadam atau diarkib selepas tuntutan selesai mengikut dasar persatuan), hak guru untuk betulkan data, pelantikan pegawai untuk urus pelanggaran data dan prosedur makluman jika berlaku kebocoran. Perlu disahkan sama ada persatuan memerlukan DPO atau pendaftaran pengguna data (rujuk PDPA dan pindaan 2024). Data diproses oleh Cloudflare dan Google yang mungkin berada di luar Malaysia; ini dinyatakan dalam notis privasi.

## 7. Had & Kuota Platform

Semua angka berikut perlu disahkan semasa Fasa 0 kerana had platform berubah.

| Platform | Perkara | Kesan |
|----------|---------|-------|
| Cloudflare Workers pelan percuma | Had permintaan harian dan masa CPU per permintaan | 300 pengguna dijangka cukup. PBKDF2 dan penjanaan jadual yuran adalah operasi paling berat; jana ikut kelompok (batch) per daerah/tahun |
| D1 pelan percuma | Had storan, baca baris dan tulis baris harian | Jadual yuran lebih kurang 28,800 baris bulanan mudah muat. Elakkan imbasan jadual penuh tanpa indeks |
| D1 | Had saiz satu permintaan batch | Import dan jana dalam kelompok kecil (cth 100 baris) |
| Apps Script | Kuota panggilan/hari dan masa pelaksanaan | Cukup untuk beberapa ratus upload/hari. Saiz payload dibataskan di pelayar |
| Bayarcash | Caj transaksi; jumlah satu transaksi RM1.00 hingga RM30,000.00 dan minimum ikut saluran (perlu disahkan); tempoh API token; sama ada callback dihantar semula (perlu disahkan) | Butang "Semak status" yang bertanya terus kepada Bayarcash dan skrin admin proses semula; peringatan kalendar untuk tempoh token |
| Google Sign-In | Aplikasi OAuth perlu status Production dan skrin consent | Hanya skop asas (openid, email); tiada skop Drive pada pengguna |

## 8. Integrasi

- **Bayarcash** (payment gateway): lihat bawah.
- **Google Identity**: Sign-In asas, tiada skop sensitif.
- **Google Drive** melalui Apps Script Drive Gateway.
- **WhatsApp**: pautan `wa.me` sahaja (F-19).
- Tiada email dan SMS.

**Reka bentuk Bayarcash (F-07)**: guna Bayarcash API v3 terus (bukan melalui borang BCL). URL asas production `https://api.console.bayar.cash/v3/` dan sandbox `https://api.console.bayarcash-sandbox.com/v3/`. Credential: portal key, API token (PAT) dan API secret key.

Aliran:

1. Guru pilih tempoh dan tekan Bayar Online. Worker kira jumlah, cipta `payments` (Menunggu Bayaran) dengan `rujukan` (maksimum 30 aksara, format PY-2026-000123) yang dipakai sebagai `order_number`.
2. Worker cipta payment intent (`portal_key`, `order_number`, `amount` sebagai teks dua perpuluhan cth "120.00", `payer_name`, `payer_email`, `payer_telephone_number` jika perlu, `return_url`, `callback_url`, `checksum`) dengan idempotency key UUID v4, dan hantar guru ke URL bayaran yang dipulangkan.
3. Bayarcash memanggil `callback_url` (server ke server). Worker sahkan checksum menggunakan API secret key. Panggilan yang gagal checksum ditolak dan direkod.
4. Worker tanya API Bayarcash ikut order number (v3, transaksi ikut order number) dan sahkan status 3 (SUCCESS), order dan jumlah sepadan sebelum tanda Diluluskan, kemas kini `fee_dues` dan jana resit dalam satu batch D1.
5. `return_url` (GET pada v3) membawa guru ke S-13. S-13 sentiasa meminta Worker menyemak status terus dengan Bayarcash, jadi guru tidak bergantung pada callback tiba dahulu. Butang "Semak status" juga ada pada S-15 dan S-31.

Pemetaan status Bayarcash: 0 NEW dan 1 PENDING kekal Menunggu Bayaran; 2 FAILED jadi Gagal; 3 SUCCESS jadi Diluluskan; 4 CANCELLED jadi Dibatalkan.

Medan pembayar: Bayarcash mewajibkan email pembayar yang sah, dan nombor telefon untuk e-wallet/DuitNow. S-11 meminta email (diisi awal daripada profil jika ada) dan telefon. Jumlah satu transaksi antara RM1.00 dan RM30,000.00; minimum berbeza ikut saluran (perlu disahkan).

Perkara yang mesti disemak dalam dokumentasi rasmi Bayarcash semasa Fasa 0 kerana halaman SDK yang dirujuk tidak menyatakannya: algoritma dan susunan medan checksum (SDK hanya menyatakan checksum dikira daripada `payment_channel`, `order_number`, `amount`, `payer_name` dan `payer_email`), medan dan checksum callback transaksi, serta sama ada callback dihantar semula jika gagal. Jangan teka; rujuk dokumentasi atau kod SDK rasmi.

**Fallback BCL**: jika pendaftaran merchant Bayarcash persatuan tersekat, guna borang BCL dengan item tetap dan medan custom wajib "No. IC"; webhook dipadankan melalui No. IC dan jumlah diperuntukkan kepada tunggakan paling lama dahulu (FIFO). Kurang fleksibel apabila kadar berbeza ikut tahun, dan webhook BCL tidak bertandatangan, jadi perlu kunci rahsia panjang dalam URL dan semakan semula melalui API BCL. Skema tidak perlu diubah (`gateway_events`, `payments.kaedah` = 'BCL').

## 9. Deployment & Environment

- Repo GitHub (private jika boleh; imbas history untuk rahsia sebelum buat public). Deploy automatik ke Cloudflare Workers melalui Workers Builds, atau `wrangler deploy` manual.
- Dua environment: `dev` (sandbox Bayarcash, data ujian) dan `prod`.
- Domain: mula dengan `*.workers.dev`, kemudian domain/subdomain persatuan (perlu client putuskan).
- Pemilikan akaun: semasa pembangunan guna akaun Dr. Ruz; sebelum serahan, pindahkan atau cipta semula di bawah akaun persatuan: Cloudflare, GitHub, Google (Drive + Apps Script + OAuth Client), Bayarcash. Rekod senarai ini dalam dokumen serahan.
- Migrasi: skema dan data seed dijalankan sebagai fail SQL melalui konsol D1 (lihat BSD seksyen 6).

## 10. Andaian & Soalan Terbuka

Andaian: Apps Script boleh mengendalikan fail sehingga 2 MB dengan masa respons munasabah; kos CPU PBKDF2 muat dalam had percuma; Bayarcash menerima pendaftaran merchant persatuan; checksum dan callback Bayarcash boleh dilaksanakan dalam JavaScript di Workers.

Soalan terbuka: pendaftaran merchant Bayarcash persatuan dan kadar caj; butiran checksum dan callback daripada dokumentasi rasmi; akaun Google mana memiliki Drive persatuan; domain; keperluan DPO; tempoh simpanan sebenar.
