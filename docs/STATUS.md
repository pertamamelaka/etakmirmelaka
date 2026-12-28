# Status Pelaksanaan (ikut 06-IPD.md)

Tarikh: 28/12/2026 · Semua fasa 0 hingga 10.2 siap dan diuji secara tempatan. Tambahan: laman web ahli (pengumuman dan artikel).

Petunjuk: ✅ siap dan diuji tempatan · ⏳ kod siap, perlu akaun/credential sebenar atau keputusan persatuan

## Ringkasan ujian (`npm test`, DB tempatan baharu)

| Suite | Ujian | Keputusan |
|-------|------:|-----------|
| Unit Google ID token | 8 kes | ✅ |
| Fasa 0 Setup | 7 | ✅ |
| Fasa 1 Auth | 63 | ✅ |
| Fasa 2 Guru | 35 | ✅ |
| Fasa 3 Yuran | 44 | ✅ |
| Fasa 4 Bayaran manual & resit | 30 | ✅ |
| Fasa 5 Bayarcash (mock API v3) | 27 | ✅ |
| Fasa 6 Aduan | 14 | ✅ |
| Fasa 7 Tuntutan & Tetapan | 45 | ✅ |
| Fasa 8 Laporan, dashboard, audit, cron | 28 | ✅ |
| Fasa 9 Add-on semak resit & WhatsApp | 14 | ✅ |
| Storan Google Drive (OAuth, mock Google) | 34 | ✅ |
| Emel: jemputan dan lupa kata laluan (mock emel) | 36 | ✅ |
| Emel melalui Gmail API (mock Google) | 25 | ✅ |
| Laman web ahli: pengumuman dan artikel | 67 | ✅ |
| Pentest automatik (Fasa 10.2) | 38 | ✅ |
| Alat penukar PDF yuran lama | 11 | ✅ |
| Bayaran sebahagian, rekod kutipan, kunci kadar | 41 | ✅ |
| Perbelanjaan dan kewangan ahli | 21 | ✅ |
| Migrasi pangkalan data lama | 9 | ✅ |
| Borang maklumat ahli | 31 | ✅ |
| Buku Bank dan penyata kewangan | 18 | ✅ |
| **Jumlah** | **638** | ✅ |

Ujian pelayar (Playwright, desktop + Pixel 7): aliran guru bayar slip > bendahari lulus > resit PDF; bayaran online mock > kembali > berjaya; tuntutan guru hantar > SU semak; eksport Excel/PDF; semak resit awam; tiada ralat konsol, tiada skrol mendatar.

Prestasi tempatan: jana jadual 2020-2027 untuk 312 guru (29,880 baris) 4.3 s; matriks satu daerah 22 ms; Yuran Saya 12 ms.

## Bayaran sebahagian dan kewangan (tambahan, 22/12/2026)

- **Bayaran sebahagian (Separa)**: ahli bayar apa-apa jumlah (minimum di Tetapan, asal RM10). Wang menyelesaikan tahun paling lama dahulu. Tahun yang dibayar secara ansuran dikira pada kadar **tahunan**. Setiap bayaran dapat resit sendiri.
- **Rekod Kutipan**: Bendahari merekod tunai, potongan elaun atau pindahan untuk ramai ahli sekaligus; resit dijana terus dan tidak boleh dibatalkan.
- **Kadar bulanan pilihan**: jika kosong, yuran tahunan sahaja. Kadar tahunan dibahagi 12 bulan dalam jadual; ahli nampak butang bayar tahunan atau baki tahun, bukan pilihan bulan. Ahli yang masuk pertengahan tahun dikira ikut bulan keahlian (belum disahkan persatuan).
- **Import Bayaran Lama**: Semak fail membezakan baris yang sudah ada dalam sistem, sedia diimport dan belum boleh masuk (senarai ikut nama dan tahun, muat turun CSV). Nama hanya diproses dalam pelayar.
- **Kadar dikunci** selepas ada bayaran; ubah hanya dengan sebab (audit).
- **Ahli berhenti/meninggal**: tunggakan sehingga tarikh status kekal, tiada hapus kira.
- **Perbelanjaan**: Bendahari merekod, resit ke Drive (folder `belanja`), batal dengan sebab; rekod kekal.
- **Kewangan Persatuan**: semua ahli nampak carta agregat yang diterbitkan Bendahari. Tiada nama atau perihal belanja. Tuntutan kurang daripada 3 digabung ke Lain-lain; peratus status disembunyikan jika kurang daripada 10 ahli. "Beza" bukan baki bank. Carta gabungan (pilih mana-mana tahun) dikira ikut **tahun yuran**, jadi rekod lama tanpa tarikh bayar termasuk; laporan setahun kekal ikut tarikh bayar.
- Jadual baharu: `payment_methods`, `expense_categories`, `expenses`, `finance_reports` (28 jadual ketika itu).

## Buku Bank dan penyata kewangan (tambahan, 28/12/2026)

- **Buku Bank** (Bendahari tulis; Admin, YDP, SU baca): baki awal, yuran masuk, dividen, terimaan lain, pindahan bank dan tunai. Belanja diambil daripada Perbelanjaan dan tuntutan yang dibayar, masing-masing dengan akaun Bank atau Tunai.
- **Petty cash ialah pindahan**, bukan belanja. Amaran jika tunai di tangan melebihi RM1,000 atau baki negatif.
- **Import Excel** penyata bulanan Bendahari: dibaca dalam pelayar, dipratonton, rekod yang sudah ada (tarikh, jumlah, jenis sama) dilangkau. Nombor cek masuk ke ruangan rujukan.
- **Penyata Kewangan**: ringkasan setahun dan bulanan, PDF dan Excel dengan tiga ruang tandatangan. Ahli hanya nampak salinan yang diterbitkan: tarikh, perkara, jumlah. Tuntutan ahli digabung sebulan sebagai "Kebajikan ahli dan bayaran lain".
- Semakan yuran bank berbanding rekod bayaran ahli: Bendahari sahaja.
- Migrasi 004, 31 jadual. Baki awal bermula 01/01/2026 (keputusan persatuan: papar 2026 sahaja).

## Borang maklumat ahli (tambahan, 28/12/2026)

- Borang awam `#/kemas-kini/<kod>`: ahli mengisi IC, nama, telefon, emel, alamat. Respons sama sama ada IC wujud atau tidak; tiada data sedia ada dipapar; tiada rekod berubah sebelum diluluskan.
- **Borang Maklumat Ahli** (Admin, SU): buka/tutup, tarikh tutup, tukar pautan, semak (padanan nama, IC tiada rekod, pendua, sudah ada akaun), lulus pukal, tolak, kemajuan dan CSV. Kelulusan menghantar jemputan emel sedia ada; SU tidak mendapat akses endpoint `/api/admin/*`.
- Sebelum hantar, ahli mengesahkan IC, telefon dan emel dalam popup. Pautan boleh menggunakan nama sendiri (cth `gurutakmir`).
- Emel ahli yang sudah ada akaun tidak boleh ditukar melalui borang (elak ambil alih akaun).
- Emel, telefon dan alamat dalam borang dibuang selepas diproses.
- Had: 5 borang menunggu setiap IC, 300 penghantaran (600 permintaan) setiap IP dalam 5 minit (WiFi dikongsi), 2,000 menunggu keseluruhan.
- **Risiko baki:** orang yang tahu IC dan nama penuh ahli boleh menghantar borang dengan emel sendiri. Jika rekod ahli tiada telefon atau emel untuk dibandingkan, sistem tidak dapat mengesannya. Kawalan: kod dalam pautan, kelulusan manusia, amaran apabila ahli sebenar turut mengisi.
- Notis privasi versi 1.1 (alamat rumah). Selepas deploy, Admin tukar **Tetapan > Versi notis privasi** kepada 1.1 supaya pemegang akaun bersetuju semula. Migrasi 003, 29 jadual.

## Laman web ahli (tambahan, 17/12/2026)

- Pelawat tanpa sesi di `/` melihat halaman hadapan awam: pengumuman (disemat di atas), artikel bergambar, maklumat hubungi, akses pantas. Ahli log masuk di `#/log-masuk`.
- Admin dan SU urus di menu **Laman Web**: draf, terbit, berjadual (tarikh akan datang), tarik balik, sematkan, gambar muka, lampiran (maks 5), pratonton, padam. Semua tindakan diaudit.
- Gambar header halaman hadapan: Admin letak pautan https (satu sebaris, maks 6) di **Tetapan**. Lebih daripada satu gambar bertukar sebagai slaid. Untuk ini CSP `img-src` membenarkan `https:`.
- Video header halaman hadapan: Admin pilih di **Tetapan** (lalai tiada; mengatasi gambar header). Fail disimpan dalam `public/video` (tiada R2), empat fail bagi setiap video, didaftarkan dalam `VIDEO_HERO` di `public/js/hero.js`, had 25 MiB sefail. Dimuat selepas laman siap sebagai blob (CSP `media-src 'self' blob:`) kerana aset statik Workers tidak menyokong permintaan `Range` yang diperlukan Safari. Mod jimat data atau kurang gerakan: poster sahaja.
- **Ahli sahaja** (migrasi 002, lajur `posts.khalayak`): setiap pos boleh ditetapkan Awam atau Ahli sahaja. `/api/public/*` hanya memulangkan pos awam; `/api/ahli/*` perlu sesi, memulangkan kedua-duanya dan tidak dicache. Gambar dan lampiran ikut peraturan yang sama.
- **Dashboard** memaparkan 3 pengumuman teratas (yang disemat dahulu) kepada semua peranan. Menu "Laman Utama" di bawah Dashboard membuka laman hadapan.
- Draf dan pos berjadual tidak pernah dipulangkan oleh API awam, termasuk fail. Kandungan dipapar dengan textContent (tiada HTML).
- Jadual baharu: `posts`, `post_files` (24 jadual). Fail dalam folder Drive `laman`.
- Had: pautan dikongsi ialah `/#/artikel/<slug>`; pratonton WhatsApp memaparkan tajuk umum laman, bukan tajuk artikel.

- Kaki halaman (laman awam, log masuk, dalam sistem, privasi, terma): "© Copyright by PERTAMA 2027" (tahun naik sendiri mulai 2028, kecuali dua halaman statik privasi dan terma) dan "Powered by **AnnurPro**" ke https://annurpro.com/. Tidak dicetak pada resit. Kod: `public/js/kaki.js`.

## Status per fasa

| Fasa | Status | Nota |
|------|--------|------|
| 0 Setup | ✅ / ⏳ | Storan fail guna Google Drive API (Cloud Console), bukan Apps Script. Diuji melalui mock Google; belum diuji dengan akaun Google sebenar. |
| 1 Auth | ✅ / ⏳ | PBKDF2 100k iterasi: ukur CPU sebenar di Workers. Google Sign-In perlu Client ID sebenar. |
| 2 Guru | ✅ | Senarai, profil, gambar, import (pratonton, ralat per baris, formula dineutralkan). |
| 3 Yuran | ✅ | Kadar, jana idempotent, matriks, Yuran Saya, pengecualian, import bayaran lama. |
| 4 Bayaran manual & resit | ✅ | Slip + kelulusan, pengasingan tugas, resit RS-YYYY-NNNNNN atomik, PDF. |
| 5 Bayarcash | ✅ mock / ⏳ sandbox | Checksum ikut SDK PHP rasmi. Belum diuji dengan sandbox sebenar. |
| 6 Aduan | ✅ | Bendahari ditolak di server; LIHAT_ADUAN diaudit. |
| 7 Tuntutan | ✅ / ⏳ | Enjin fleksibel siap; kadar, syarat, aliran akhir masih HOLD (client). |
| 8 Laporan & dashboard | ✅ | 7 laporan, Excel/PDF, angka dashboard = laporan, audit log, cron harian. |
| 9 Add-on | ✅ | F-18/F-19 dibina tetapi ikut IPD ia add-on berkuotasi; boleh dimatikan di Tetapan. |
| 10 Ujian & deploy | ✅ 10.1-10.2 / ⏳ 10.3-10.5 | UAT, deploy production, serahan: lihat `docs/DEPLOY.md`. |

## Keputusan yang dibuat (sila semak dengan persatuan)

1. **CSP `style-src 'unsafe-inline'`** untuk butang Google Sign-In. `script-src` kekal ketat.
2. **jsPDF 4.2.1, autotable 5.0.9, SheetJS 0.20.3 dihoskan sendiri** dalam `public/vendor` (bukan cdnjs seperti TRD) kerana versi cdnjs SheetJS lama ada CVE dan CSP lebih ketat tanpa CDN.
3. **Pengasingan tugas**: bendahari tidak boleh meluluskan bayaran sendiri; SU/Bendahari/YDP tidak boleh memproses tuntutan sendiri. Perlukan sekurang-kurangnya **dua orang berperanan bendahari** (cth Penolong Bendahari) atau persatuan terima pengecualian. Ini soalan skop.
4. **Bayarcash status 5 (ABANDONED)** dipetakan ke Dibatalkan. Bayaran berjaya yang tiba selepas status Gagal/Dibatalkan dituntut semula jika bulan masih kosong; jika bulan sudah dibayar cara lain, ditanda "Tidak Sepadan" untuk pulangan manual.
5. **Kunci tetapan baharu** (`maklumat_bank`, `bayarcash_token_tamat`, `addon_semak_resit`, `addon_whatsapp`) ditambah sebagai baris dalam jadual `settings` (tiada perubahan skema).
6. **Import guru** membenarkan baris sah masuk walaupun ada baris ralat (ralat dilaporkan). **Import bayaran** memerlukan pengesahan tanda jika ada ralat.
7. **Tuntutan**: lampiran wajib sekurang-kurangnya satu sebelum hantar; maksimum 5. Hanya Setiausaha boleh "Pulang"; YDP boleh "Tolak". Persetujuan data kesihatan direkod per pengguna per versi notis.
8. **Laporan**: IC sentiasa bertopeng dalam laporan/eksport; telefon hanya untuk YDP/SU/Admin (dan Bendahari dalam laporan tunggakan untuk peringatan). Setiap jana/eksport diaudit.
9. **Tunggakan** = bulan "Belum Bayar" sehingga bulan semasa sahaja (bulan akan datang tidak dikira).
10. **Kutipan** = bayaran Diluluskan ikut tarikh bayar, termasuk import rekod lama.
11. **Cron harian** 03:17 waktu Malaysia: padam sesi tamat dan cubaan log masuk lama, semak bayaran online tergantung (>24 jam dibatalkan). Pembersihan audit log >2 tahun (BSD s.8) **belum** diautomasikan; tunggu dasar persatuan.
12. **Notis privasi** ialah DRAF dan perlu diluluskan persatuan.
13. **Storan fail: Apps Script diganti dengan Google Drive API** (permintaan pemilik projek: semua konfigurasi Google melalui Cloud Console). Ini menyimpang daripada IPD 0.4 / TRD s.2 yang menyebut Apps Script. Reka bentuk:
    - Admin tekan **Tetapan > Sambung Google Drive** sekali dengan akaun Google persatuan. Scope `drive.file` sahaja: aplikasi hanya nampak fail/folder yang ia cipta, bukan seluruh Drive.
    - Refresh token disulitkan AES-GCM dalam jadual `settings` (kunci diterbitkan daripada secret `DRIVE_CLIENT_SECRET`). Salinan D1 sahaja tidak cukup untuk guna token. Token tidak pernah dihantar ke pelayar.
    - Callback OAuth dilindungi state bertandatangan HMAC + cookie nonce (10 minit) + semakan admin aktif.
    - Tukar ke akaun Google lain dihalang jika fail sudah wujud (fail lama hanya boleh dibaca akaun asal).
    - "Padam" fail = pindah ke folder `_arkib` (sama seperti reka bentuk gateway asal).
    - Kunci `settings` baharu: `drive_token_enc`, `drive_akaun`, `drive_folders` (tiada perubahan skema). Secret baharu `DRIVE_CLIENT_SECRET`; `GATEWAY_URL`/`GATEWAY_SECRET` tidak lagi digunakan.
14. **Aktivasi dan lupa kata laluan melalui emel** (permintaan pemilik projek; kod WhatsApp kekal sebagai fallback):
    - Pautan sekali guna dengan token rawak 256-bit; hanya hash SHA-256 disimpan. Jemputan sah 7 hari, reset sah 30 minit. Token dalam fragmen URL (#), bukan query, supaya tidak masuk log pelayan atau Referer.
    - **Tiada perubahan skema**: token disimpan dalam jadual `activation_codes` sedia ada dengan `created_by` = `emel:jemputan` / `emel:reset`.
    - Pendaftaran sendiri hanya ke emel yang **sudah ada dalam rekod** (diisi admin/SU atau import). Guru tidak boleh mendaftar dengan emel sendiri hanya dengan IC kerana IC bukan rahsia.
    - "Lupa kata laluan": respons sama tepat sama ada IC wujud atau tidak (kerja emel dibuat selepas respons), had 5 permintaan/IC dan 15/IP dalam tetingkap sama, serta maksimum 3 emel reset sejam untuk satu guru (anti bom emel). Selepas reset semua sesi lama ditamatkan. Tukar emel dalam rekod membatalkan pautan yang belum digunakan.
    - Jemputan pukal diproses 5 guru setiap panggilan (had 50 query D1 pelan percuma); skrin Urus Pengguna mengulang automatik.
    - Penyedia: **Gmail API** (lalai; admin sambung akaun Google di Tetapan > Emel, scope `gmail.send`, tiada secret baharu) atau Resend/Brevo (secrets `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`). **Belum diuji dengan akaun sebenar**; hanya mock.
    - **Risiko baki:** guru boleh menukar emel sendiri dalam profil (tanpa pengesahan emel baharu). Jika akaun guru dirampas semasa log masuk, penyerang boleh menukar emel ke miliknya. Penambahbaikan seterusnya: sahkan emel baharu melalui pautan sebelum ia dipakai untuk reset.

## Perlu tindakan/keputusan client

- Maksud "(Elaun)" dalam rekod lama (kini direkod sebagai Potongan elaun).
- Bayaran tahunan dan bulanan: sahkan kedua-duanya wujud, dan kadar berbeza ikut tahun sahaja (andaian sistem), bukan ikut ahli.
- Konfigurasi tuntutan (kadar, had, syarat, dokumen, maksud "Berhenti").
- Kadar yuran 2020-2027 dan peraturan bayaran tahunan.
- Senarai guru (Excel) dan rekod bayaran lama.
- Teks notis privasi, tempoh simpanan data, pegawai perlindungan data.
- Akaun Bayarcash merchant persatuan, akaun Google persatuan (pemilik projek Cloud Console dan Drive), domain.
- Emel guru (belum ada dalam data sekarang) dan sambungan emel (Gmail API atau Resend/Brevo); domain disyorkan untuk kebolehhantaran emel jika guna Resend/Brevo.
- Sama ada F-18/F-19 (add-on) diterima atau dimatikan.
