# PRD: e-Takmir Melaka

Tarikh: 11/12/2026 | Versi: 1.1 | Client/Pemilik: Persatuan Guru Takmir Negeri Melaka (wakil: En. Shahrir Asraf) | Pembangun: AnnurPro Solutions

> Nama "e-Takmir Melaka" ialah cadangan sementara. Boleh ditukar bila client putuskan.

## 1. Overview

e-Takmir Melaka ialah web app (PWA) untuk Persatuan Guru Takmir Negeri Melaka. Ia menyimpan senarai dan gambar guru takmir mengikut tiga daerah (Melaka Tengah, Alor Gajah, Jasin), mengurus kutipan yuran 2020 hingga 2027 (bayaran online melalui Bayarcash atau bayaran manual dengan upload slip dan kelulusan bendahari), menjana resit automatik, merekod tuntutan kebajikan ahli, dan merekod aduan. Pengguna utama ialah YDP, Setiausaha, Bendahari, admin dan lebih kurang 300 guru ahli.

## 2. Masalah Semasa

- Senarai guru dan rekod yuran dipercayai disimpan secara manual (PDF/Excel), belum disahkan format sebenar.
- Tiada satu tempat untuk lihat siapa yang sudah dan belum bayar yuran bagi tahun 2020 hingga 2027.
- Bayaran dengan slip perlu disemak bendahari satu per satu dan resit dibuat manual.
- Tuntutan dan aduan tiada rekod berpusat.
- Angka sebenar (jam seminggu, jumlah tunggakan) belum diberi client.

## 3. Product Goal

1. Semua 300 guru ada rekod digital (nama, no. IC, daerah, gambar) dalam sistem sebelum sistem dibuka kepada guru.
2. Guru boleh bayar yuran sendiri melalui telefon dalam kurang 2 minit, dan resit dijana tanpa kerja manual selepas bayaran disahkan.
3. Bendahari boleh lulus atau tolak bayaran slip dari satu senarai kerja (queue), tanpa semak Excel.
4. YDP, Setiausaha dan Bendahari boleh nampak jadual yuran penuh 2020 hingga 2027 dan export ke PDF/Excel untuk mesyuarat.

## 4. Pengguna & Role

| ID | Role | Siapa | Apa yang mereka perlu buat |
|----|------|-------|----------------------------|
| R-01 | Admin | Pentadbir sistem (wakil persatuan atau AnnurPro sementara) | Setup kadar yuran, urus senarai guru, import data, urus akaun dan kod aktivasi, tetapan sistem, buat aduan bagi pihak guru |
| R-02 | YDP | Yang Dipertua | Lihat semua data, lulus tuntutan, lihat aduan, lihat laporan |
| R-03 | Setiausaha | Setiausaha persatuan | Urus maklumat guru, semak tuntutan, lihat aduan, lihat laporan |
| R-04 | Bendahari | Bendahari persatuan | Lulus/tolak bayaran slip, lihat kutipan, sahkan tuntutan, keluarkan laporan kewangan |
| R-05 | Guru Ahli | Guru takmir (lebih kurang 300 orang) | Kemas kini profil dan gambar sendiri, bayar yuran, lihat resit, mohon tuntutan, hantar aduan |

Nota: YDP, Setiausaha dan Bendahari juga guru ahli. Akaun mereka dipautkan kepada rekod guru masing-masing supaya mereka boleh bayar yuran dan mohon tuntutan seperti ahli biasa.

## 5. Features

| ID | Feature | Penerangan | Role | Keutamaan | Hasil yang dijangka |
|----|---------|-----------|------|-----------|--------------------|
| F-01 | Log masuk dua pilihan | Log masuk dengan Google (Gmail) atau No. IC + kata laluan; logout; tukar kata laluan | R-01 hingga R-05 | Wajib | Pengguna masuk ikut role, sesi tamat bila logout atau 12 jam |
| F-02 | Aktivasi akaun & urus pengguna | Admin jana kod aktivasi sekali guna untuk setiap guru; guru aktifkan akaun dengan No. IC + kod, kemudian set kata laluan dan/atau pautkan Gmail; admin tetapkan role | R-01, R-05 | Wajib | Hanya guru yang diberi kod boleh aktifkan akaun |
| F-03 | Pangkalan data guru | Senarai guru ikut daerah, carian, profil (nama, no. IC, daerah wajib; telefon, email, sekolah, jawatan, tarikh lantik, status, waris adalah pilihan dan diisi kemudian); gambar guru boleh di-upload guru sendiri atau admin | R-01, R-02, R-03, R-04, R-05 | Wajib | Semua guru ada rekod; gambar dipaparkan |
| F-04 | Import senarai guru | Upload Excel/CSV (nama, no. IC, daerah), pratonton dan semakan ralat sebelum simpan | R-01, R-03 | Wajib | 300 rekod masuk dengan laporan ralat |
| F-05 | Tetapan kadar yuran & jana jadual | Admin tetapkan kadar tahunan dan kadar bulanan bagi setiap tahun 2020 hingga 2027; sistem jana jadual yuran untuk semua guru aktif | R-01 | Wajib | Setiap guru ada jadual yuran 2020-2027 |
| F-06 | Jadual yuran | Matriks guru x tahun/bulan dengan status (Belum Bayar, Menunggu Pengesahan, Dibayar, Dikecualikan); guru nampak jadual sendiri | R-01 hingga R-05 | Wajib | Status yuran semua tahun nampak dalam satu skrin |
| F-07 | Bayaran online (Bayarcash) | Guru pilih tempoh, sistem cipta bayaran dengan jumlah tepat dan hantar guru ke Bayarcash (FPX/kad/e-wallet); callback disahkan dengan checksum dan semakan status transaksi; status dikemas kini automatik | R-05 | Wajib | Bayaran berjaya terus ditanda Dibayar dan resit dijana |
| F-08 | Bayaran manual + slip + kelulusan bendahari | Guru pilih tempoh, upload gambar/PDF slip; bendahari semak dan lulus/tolak (dengan sebab); resit hanya dijana selepas lulus | R-05, R-04 | Wajib | Tiada resit sebelum bendahari lulus |
| F-09 | Resit automatik | Resit bernombor siri (cth RS-2026-000001) selepas bayaran disahkan; paparan dan muat turun PDF; guru boleh lihat semula | R-01 hingga R-05 | Wajib | Setiap bayaran yang sah ada satu resit unik |
| F-10 | Import rekod bayaran lama | Admin upload Excel rekod bayaran sebelum ini (No. IC, tahun, bulan, jumlah, tarikh) supaya jadual 2020-2025 lengkap | R-01 | Wajib | Jadual lama tepat selepas import |
| F-11 | Tuntutan guru | Guru mohon tuntutan (jenis awal: Masuk Wad, Haji, Kematian, Berhenti) dengan lampiran; aliran semakan dan kelulusan; rekod bayaran tuntutan. Kadar, syarat dan dokumen setiap jenis masih HOLD dan dikonfigur kemudian oleh admin | R-05, R-03, R-04, R-02, R-01 | Penting | Tuntutan boleh dihantar dan diproses; konfigurasi dikunci selepas client maklum |
| F-12 | Aduan | Guru dan admin boleh hantar aduan; hanya YDP, Setiausaha dan Admin nampak semua aduan; status ringkas (Baharu, Dalam Semakan, Selesai); tiada peringkat tindakan tatatertib | R-05, R-01, R-02, R-03 | Wajib | Aduan direkod dan dilihat oleh pihak yang dibenarkan sahaja |
| F-13 | Laporan & export | Export PDF dan Excel: senarai guru, penyata yuran guru, tunggakan, kutipan, senarai resit, tuntutan, aduan | R-01 hingga R-04 | Wajib | Fail dijana dan boleh dibuka dalam Excel/PDF |
| F-14 | Dashboard | Ringkasan ikut role: jumlah guru, kutipan, tunggakan, bayaran menunggu kelulusan, tuntutan menunggu | R-01 hingga R-05 | Penting | Angka tepat dan sepadan dengan laporan |
| F-15 | Audit log | Rekod siapa buat apa (log masuk, ubah data, lulus bayaran, lihat aduan) | R-01, R-02 | Penting | Tindakan kritikal ada jejak |
| F-16 | Notis privasi & persetujuan PDPA | Notis ringkas dan persetujuan sekali pada log masuk pertama; persetujuan tambahan untuk lampiran berkaitan kesihatan (surat hospital) | R-05 | Wajib | Persetujuan direkod bersama versi notis |
| F-17 | PWA | Boleh dipasang di telefon dan desktop, antara muka mesra telefon | semua | Wajib | Lulus audit PWA asas dan boleh dipasang |
| F-18 | Semakan resit awam | Halaman awam semak kesahihan resit melalui kod pada resit (tanpa paparkan IC) | awam | Tambahan | Resit boleh disahkan oleh pihak ketiga |
| F-19 | Peringatan tunggakan melalui WhatsApp | Butang buka pautan WhatsApp dengan mesej peringatan sedia ditulis untuk guru yang ada tunggakan | R-01, R-04 | Tambahan | Bendahari boleh hantar peringatan dengan satu klik |

F-18 dan F-19 ialah add-on berpotensi dan boleh dikuotkan berasingan.

## 6. Di Luar Skop

- Resit untuk bayaran lama yang di-import (F-10) tidak dijana automatik. Jika client mahu, ia dikira add-on.
- Perakaunan penuh (lejar, akaun belanja persatuan, penyata bank). Sistem hanya merekod kutipan yuran dan bayaran tuntutan.
- Payment gateway selain Bayarcash (BCL hanya fallback jika pendaftaran merchant Bayarcash tersekat).
- Aplikasi native Play Store/App Store.
- Notifikasi push, SMS dan WhatsApp automatik (hanya pautan wa.me dalam F-19).
- Peringkat tindakan tatatertib (amaran, surat tunjuk sebab, gantung keahlian). Client sahkan tiada.
- Bayaran tuntutan melalui sistem (sistem hanya merekod bahawa bayaran telah dibuat).
- Pelbagai persatuan/negeri dalam satu sistem (multi-tenant).

## 7. Kriteria Penerimaan

- F-01 siap bila: guru boleh log masuk dengan Gmail dan dengan No. IC + kata laluan; role salah ditolak di server; 8 percubaan salah dalam 5 minit menyekat login sementara.
- F-02 siap bila: guru tanpa kod aktivasi tidak boleh cipta akaun; kod hanya boleh guna sekali dan tamat selepas 7 hari.
- F-03/F-04 siap bila: fail 300 baris diimport dalam satu operasi, ralat (IC pendua, daerah salah) dilaporkan per baris, dan senarai boleh ditapis ikut daerah.
- F-05/F-06 siap bila: kadar 2020-2027 boleh ditetapkan dan jadual untuk 300 guru dijana (lebih kurang 28,800 baris bulanan) dan dipaparkan dalam masa kurang 3 saat bagi satu daerah.
- F-07 siap bila: bayaran RM1 di sandbox Bayarcash dan kemudian RM1 sebenar menukar status yuran kepada Dibayar dalam kurang 1 minit tanpa tindakan manual; callback yang dihantar semula atau dipalsukan tidak menggandakan atau mengubah bayaran; jika callback gagal, guru boleh tekan "Semak status" dan sistem bertanya terus kepada Bayarcash.
- F-08 siap bila: slip diupload, bendahari lulus, status bertukar dan resit dijana; jika ditolak, guru nampak sebab dan boleh hantar semula; resit tidak wujud sebelum lulus.
- F-09 siap bila: no. resit unik dan berurutan, PDF boleh dimuat turun, guru hanya nampak resit sendiri.
- F-10 siap bila: fail rekod lama diimport dan status jadual 2020-2025 sepadan dengan fail.
- F-11 siap bila: guru hantar tuntutan dengan lampiran, setiap peringkat kelulusan direkod dengan nama dan masa, dan jenis tuntutan baharu boleh ditambah admin tanpa ubah kod.
- F-12 siap bila: Bendahari dan guru lain tidak boleh buka aduan orang lain (diuji terus pada API, bukan UI sahaja).
- F-13 siap bila: setiap laporan boleh dimuat turun sebagai PDF dan Excel dan jumlahnya sama dengan skrin.
- F-16 siap bila: guru tidak boleh guna sistem sebelum menerima notis.
- F-17 siap bila: boleh dipasang di telefon dan halaman utama dibuka tanpa skrol mendatar.

## 8. Andaian

Andaian ini dibuat kerana maklumat belum diberi. Sila betulkan jika salah.

1. Yuran dikutip bulanan atau tahunan; kadar berbeza bagi dua mod dan ditetapkan admin untuk setiap tahun. Bayaran tahunan dibenarkan jika tiada bulan dalam tahun itu telah dibayar; jika ada, guru bayar baki ikut bulan.
2. Guru boleh bayar tunggakan tahun lama (2020 dan seterusnya) dan bayar awal untuk tahun hadapan hingga 2027.
3. Tarikh mula yuran setiap guru ialah Januari 2020 melainkan admin tetapkan tarikh mula atau tandakan Dikecualikan.
4. Bayaran Bayarcash tidak perlukan kelulusan bendahari kerana gateway sudah mengesahkan bayaran melalui checksum dan semakan transaksi. Hanya bayaran slip manual perlukan kelulusan bendahari.
5. Caj gateway Bayarcash ditanggung persatuan (guru bayar jumlah yuran sahaja). Perlu disahkan dengan Bayarcash.
6. Akaun merchant Bayarcash atas nama persatuan (kelayakan dan dokumen pendaftaran untuk persatuan perlu disahkan). Semasa pembangunan, akaun sandbox digunakan.
7. Aliran tuntutan sementara: Guru hantar, Setiausaha semak, Bendahari sahkan (yuran dan baki), YDP lulus, Bendahari rekod bayaran. Boleh ditukar kerana client minta HOLD.
8. "Berhenti" sebagai jenis tuntutan dianggap tuntutan faedah apabila guru berhenti atau bersara. Perlu disahkan maksudnya.
9. Guru boleh nampak aduan yang dia hantar sendiri (tajuk dan status sahaja). Pihak lain tidak nampak. Jika client mahu guru tidak nampak langsung, tutup pilihan ini.
10. Bendahari tidak boleh lihat aduan, dan Admin tidak boleh lulus bayaran (pengasingan tugas).
11. Resit mengandungi nama persatuan, no. resit, nama guru, IC bertopeng (4 digit akhir), tempoh yuran, jumlah, kaedah dan tarikh. Logo, cop dan tandatangan bendahari ditambah apabila client beri.
12. Bahasa antara muka: Bahasa Melayu sepenuhnya.
13. Fail (gambar dan slip) disimpan dalam Google Drive akaun persatuan melalui Apps Script, dan dipaparkan melalui sistem (bukan pautan Drive awam).
14. Bilangan guru lebih kurang 300; pertumbuhan perlahan.
15. Tempoh simpanan: rekod kewangan 10 tahun (keputusan persatuan 12/2026; asal 7 tahun) (perlu disahkan dengan peraturan persatuan/ROS).
16. Bayarcash mewajibkan email pembayar yang sah dan nombor telefon untuk e-wallet/DuitNow, jadi skrin bayaran meminta email (diisi awal daripada profil jika ada) dan telefon. Jumlah satu transaksi mestilah antara RM1.00 dan RM30,000.00 (minimum berbeza ikut saluran, perlu disahkan).

## 9. Soalan Terbuka

1. Kadar yuran bulanan dan tahunan bagi setiap tahun 2020-2027 (client kata admin akan setup, tetapi pastikan angka lengkap sebelum jana jadual).
2. Format fail rekod bayaran lama 2020-2025 dan bilakah client share.
3. Format senarai guru: PDF (perlu ditukar ke Excel), dan sama ada PDF itu teks atau scan.
4. Tuntutan: kadar, had, syarat, dokumen sokongan, siapa lulus. Client akan maklum. Maksud "berhenti".
5. Resit: logo, cop, tandatangan, format nombor siri yang persatuan mahu.
6. Siapa tanggung caj gateway Bayarcash, dan pendaftaran merchant Bayarcash persatuan sudah dibuat atau belum.
7. Domain: guna subdomain percuma dahulu atau persatuan ada domain sendiri.
8. Deadline dan bajet (belum diberi).
9. Logo dan warna rasmi persatuan.
10. Siapa menjadi Admin sistem selepas serahan.

## 10. Changelog

| Tarikh | Perubahan |
|--------|-----------|
| 11/12/2026 | Versi 1.0: dokumen pertama berdasarkan jawapan client 11/12/2026 |
| 11/12/2026 | Versi 1.1: gateway ditukar kepada Bayarcash API v3 terus (BCL kekal sebagai fallback); tambah medan email dan telefon pembayar |
