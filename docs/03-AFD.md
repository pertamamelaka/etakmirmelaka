# AFD: e-Takmir Melaka

Rujuk: 01-PRD.md (F-xx, R-xx), 05-BSD.md (nama table)

## 1. Overview

Pengguna membuka aplikasi, log masuk dengan Google atau No. IC + kata laluan, menerima notis privasi pada kali pertama, kemudian masuk ke Dashboard mengikut role. Guru nampak menu ringkas (Yuran Saya, Resit, Tuntutan, Aduan, Profil). YDP, Setiausaha, Bendahari dan Admin nampak menu pengurusan tambahan mengikut kebenaran masing-masing. Akaun baharu dicipta melalui aktivasi dengan kod daripada admin.

## 2. Senarai Skrin

| ID | Skrin | Role | Feature | Tujuan | Data dipaparkan (rujuk BSD) |
|----|-------|------|---------|--------|-----------------------------|
| S-01 | Log Masuk | awam | F-01 | Pilih Google atau No. IC + kata laluan | users.ic_no, users.email |
| S-02 | Aktivasi Akaun | awam | F-02 | Masukkan IC + kod aktivasi, set kata laluan, pautkan Gmail | activation_codes, users |
| S-03 | Notis Privasi & Persetujuan | R-05 (semua pengguna bila versi notis baharu) | F-16 | Terima notis sebelum guna sistem | consents |
| S-04 | Dashboard | R-01 hingga R-05 | F-14 | Ringkasan ikut role dan pintasan tugas | ringkasan dari members, fee_dues, payments, claims, complaints |
| S-05 | Senarai Guru | R-01 hingga R-04 | F-03 | Cari/tapis ikut daerah, status | members, daerah |
| S-06 | Profil Guru | R-01 hingga R-05 | F-03 | Lihat/edit maklumat dan gambar (guru edit profil sendiri sahaja) | members, files |
| S-07 | Tambah/Edit Guru | R-01, R-03 | F-03 | Borang rekod guru | members |
| S-08 | Import Guru | R-01, R-03 | F-04 | Upload fail, pratonton, semak ralat, sahkan | import_batches, members |
| S-09 | Jadual Yuran | R-01 hingga R-04 | F-06 | Matriks guru x tahun/bulan 2020-2027 dengan status; tapis daerah | fee_dues, members |
| S-10 | Yuran Saya | R-05 (juga R-02 hingga R-04 untuk diri sendiri) | F-06, F-07, F-08 | Lihat status yuran sendiri, pilih tempoh untuk bayar | fee_dues, fee_rates |
| S-11 | Pilih Kaedah Bayaran | R-05 | F-07, F-08 | Ringkasan jumlah, pilih "Bayar Online" (isi email dan telefon pembayar) atau "Upload Slip" | payments, payment_items |
| S-12 | Hantar Slip Bayaran | R-05 | F-08 | Upload slip, isi tarikh dan catatan | payments, files |
| S-13 | Status Bayaran Online | R-05 | F-07 | Halaman pulangan dari Bayarcash; sistem semak status terus dengan Bayarcash dan tunjuk Menunggu/Berjaya/Gagal | payments, gateway_events |
| S-14 | Giliran Kelulusan Bayaran | R-04 | F-08 | Senarai slip menunggu; lihat slip; lulus atau tolak dengan sebab | payments, payment_items, files |
| S-15 | Senarai Bayaran & Resit | R-01 hingga R-05 (guru: sendiri sahaja) | F-09 | Cari bayaran, buka resit | payments, receipts |
| S-16 | Paparan Resit | R-01 hingga R-05 | F-09 | Resit, cetak/muat turun PDF | receipts, payments, settings |
| S-17 | Tetapan Kadar Yuran | R-01 | F-05 | Tetapkan kadar tahunan/bulanan per tahun, jana jadual | fee_rates, fee_dues |
| S-18 | Import Rekod Bayaran Lama | R-01 | F-10 | Upload rekod 2020-2025, pratonton, sahkan | import_batches, payments, fee_dues |
| S-19 | Senarai Tuntutan | R-01 hingga R-05 (guru: sendiri) | F-11 | Lihat tuntutan dan status | claims, claim_types |
| S-20 | Borang Tuntutan | R-05 | F-11 | Pilih jenis, isi butiran, upload lampiran | claims, claim_types, files |
| S-21 | Butiran & Kelulusan Tuntutan | R-01 hingga R-05 | F-11 | Lihat sejarah, semak, sahkan, lulus/tolak, rekod bayaran | claims, claim_events, files |
| S-22 | Senarai Aduan | R-01, R-02, R-03 (guru: aduan sendiri) | F-12 | Lihat dan tapis aduan | complaints |
| S-23 | Borang Aduan | R-05, R-01 | F-12 | Hantar aduan baharu | complaints, files |
| S-24 | Butiran Aduan | R-01, R-02, R-03 | F-12 | Lihat aduan, kemas kini status dan catatan dalaman | complaints, audit_log |
| S-25 | Laporan & Export | R-01 hingga R-04 | F-13 | Pilih laporan, tapis, export PDF/Excel | semua jadual berkaitan |
| S-26 | Urus Pengguna & Kod Aktivasi | R-01 | F-02 | Jana kod aktivasi, tetapkan role, nyahaktif akaun, reset | users, activation_codes |
| S-27 | Tetapan Sistem | R-01 | F-11, F-09 | Maklumat persatuan, format resit, jenis tuntutan | settings, claim_types |
| S-28 | Audit Log | R-01, R-02 | F-15 | Cari tindakan ikut pengguna, tarikh, jenis | audit_log |
| S-29 | Akaun Saya | R-01 hingga R-05 | F-01 | Tukar kata laluan, pautkan/nyahpautkan Gmail, log keluar semua peranti | users, sessions |
| S-30 | Semak Resit Awam | awam | F-18 | Masukkan kod resit untuk semak kesahihan | receipts |
| S-31 | Pemprosesan Callback Bayarcash (Admin) | R-01 | F-07 | Senarai callback, status pengesahan, semak status dan proses semula | gateway_events |

## 3. Key User Journeys

### Journey: Guru aktifkan akaun (R-05)
1. Guru terima kod aktivasi daripada admin melalui WhatsApp.
2. Buka S-02, masukkan No. IC dan kod.
3. Sistem semak kod belum guna dan belum tamat serta IC wujud dalam members. Jika gagal: paparkan "Maklumat tidak sah atau kod telah tamat" (mesej sama untuk semua sebab).
4. Guru set kata laluan (minimum 8 aksara) dan boleh tekan "Pautkan Gmail".
5. Sistem tunjuk S-03 notis privasi; guru terima.
6. Masuk ke S-04.

### Journey: Guru bayar yuran online (R-05)
1. S-04 > "Bayar Yuran" > S-10 Yuran Saya.
2. Guru pilih tahun (bayaran tahunan) atau bulan-bulan tertentu. Jika bayaran tahunan tidak dibenarkan (ada bulan telah dibayar), sistem tunjuk bulan baki sahaja.
3. S-11: nampak jumlah. Pilih "Bayar Online".
4. Guru isi email pembayar (wajib) dan telefon (wajib jika e-wallet/DuitNow). Sistem cipta rekod payments status "Menunggu Bayaran" dan hantar guru ke halaman bayaran Bayarcash.
5. Guru bayar. Bayarcash memanggil callback; Worker sahkan checksum, tanya API Bayarcash, tanda bayaran Diluluskan, tanda yuran Dibayar dan jana resit.
6. Guru kembali ke S-13 yang tunjuk "Berjaya" dan pautan ke S-16. Jika callback belum tiba, S-13 bertanya terus kepada Bayarcash dan jika masih belum selesai tunjuk "Menunggu pengesahan" dengan semakan semula setiap beberapa saat serta butang "Semak status". Jika gagal, tunjuk "Bayaran tidak berjaya" dengan butang cuba lagi.

### Journey: Guru bayar dengan slip (R-05)
1. Sama seperti di atas hingga S-11, pilih "Upload Slip".
2. S-12: pilih fail (gambar/PDF), isi tarikh bayar dan catatan. Fail dimampatkan sebelum hantar.
3. Rekod payments status "Menunggu Kelulusan"; yuran berkaitan status "Menunggu Pengesahan".
4. Bendahari lulus: resit dijana, yuran Dibayar. Jika ditolak: guru nampak sebab di S-15 dan boleh hantar semula; yuran kembali Belum Bayar.

### Journey: Bendahari lulus slip (R-04)
1. S-04 tunjuk bilangan "Menunggu Kelulusan" > S-14.
2. Buka satu rekod: lihat nama guru, IC, tempoh, jumlah dan slip.
3. Tekan Lulus (sistem jana resit dan audit) atau Tolak (wajib isi sebab).
4. Rekod berikut dibuka secara automatik.

### Journey: Admin sediakan sistem baharu (R-01)
1. Run setup awal (BSD seksyen 6) dan cipta admin pertama melalui halaman `/setup` sekali guna.
2. S-27: isi maklumat persatuan dan jenis tuntutan.
3. S-08: import senarai guru.
4. S-17: tetapkan kadar 2020-2027, tekan Jana Jadual.
5. S-18: import rekod bayaran lama.
6. S-26: jana kod aktivasi (export senarai kod untuk dihantar kepada guru).

### Journey: Guru hantar tuntutan (R-05)
1. S-19 > Tuntutan Baharu > S-20.
2. Pilih jenis (Masuk Wad, Haji, Kematian, Berhenti), isi tarikh kejadian dan butiran, upload lampiran, terima persetujuan data kesihatan jika jenis berkaitan.
3. Hantar: status Dihantar.
4. Setiap peringkat kelulusan di S-21 menambah rekod dalam claim_events dan guru nampak status terkini.

### Journey: Pemprosesan tuntutan (R-03, R-04, R-02) (aliran sementara, boleh ditukar)
1. Setiausaha buka S-21: semak kelengkapan; tekan Disemak atau Pulang kepada guru.
2. Bendahari: sahkan status yuran dan baki; tekan Disahkan.
3. YDP: Lulus (isi jumlah diluluskan) atau Tolak (sebab).
4. Bendahari: rekod bayaran (tarikh, rujukan); status Dibayar.

### Journey: Hantar dan semak aduan (R-05, R-03, R-02)
1. Guru S-22 > Aduan Baharu > S-23: tajuk, butiran, guru yang diadu (pilihan), lampiran (pilihan).
2. Setiausaha/YDP/Admin buka S-22/S-24, tukar status Baharu, Dalam Semakan, Selesai dan tulis catatan dalaman. Setiap kali dibuka, audit log merekod.

## 4. App Flow Diagram

```mermaid
flowchart TD
  A[Buka aplikasi] --> B{Ada sesi sah?}
  B -- Ya --> D[S-04 Dashboard]
  B -- Tidak --> C[S-01 Log Masuk]
  C -->|Google atau IC+kata laluan| V{Sah dan akaun aktif?}
  V -- Tidak --> C
  C -->|Belum ada akaun| S2[S-02 Aktivasi]
  S2 --> P[S-03 Notis Privasi]
  V -- Ya --> N{Sudah terima notis versi semasa?}
  N -- Tidak --> P
  N -- Ya --> D
  P --> D
  D --> G[Guru: S-10 Yuran Saya]
  G --> K[S-11 Pilih Kaedah]
  K -->|Online| BC[Halaman Bayarcash] --> S13[S-13 Status Bayaran]
  K -->|Slip| S12[S-12 Hantar Slip] --> Q[Menunggu Kelulusan]
  Q --> S14[S-14 Bendahari]
  S14 -->|Lulus| R[S-16 Resit]
  S14 -->|Tolak + sebab| G
  S13 -->|Berjaya| R
  D --> T[S-19/S-20/S-21 Tuntutan]
  D --> AD[S-22/S-23/S-24 Aduan]
  D --> ADM[Pentadbir: S-05 S-08 S-09 S-17 S-18 S-25 S-26 S-27 S-28]
```

## 5. Navigasi

| Menu | Guru (R-05) | Admin (R-01) | YDP (R-02) | Setiausaha (R-03) | Bendahari (R-04) |
|------|:-----------:|:------------:|:----------:|:-----------------:|:----------------:|
| Dashboard S-04 | ya | ya | ya | ya | ya |
| Senarai Guru S-05/S-06 | profil sendiri | ya | baca | ya (tambah/edit) | baca |
| Import Guru S-08 | - | ya | - | ya | - |
| Jadual Yuran S-09 | - | ya | baca | baca | ya |
| Yuran Saya S-10/S-11/S-12/S-13 | ya | jika berkaitan guru | jika berkaitan guru | jika berkaitan guru | jika berkaitan guru |
| Kelulusan Bayaran S-14 | - | - | - | - | ya |
| Bayaran & Resit S-15/S-16 | sendiri | ya (baca) | ya (baca) | ya (baca) | ya |
| Kadar Yuran S-17 | - | ya | - | - | baca |
| Import Bayaran Lama S-18 | - | ya | - | - | - |
| Tuntutan S-19 hingga S-21 | sendiri | ya (baca, konfigurasi) | lulus | semak | sahkan dan bayar |
| Aduan S-22 hingga S-24 | hantar, lihat sendiri | ya | ya | ya | - |
| Laporan S-25 | - | ya | ya | ya | ya |
| Urus Pengguna S-26 | - | ya | - | - | - |
| Tetapan S-27 | - | ya | - | - | - |
| Audit Log S-28 | - | ya | ya | - | - |
| Akaun Saya S-29 | ya | ya | ya | ya | ya |
| Callback Bayarcash S-31 | - | ya | - | - | baca |

Susunan menu telefon: bar bawah (Utama, Yuran, Tuntutan, Aduan, Akaun) untuk guru; menu laci (drawer) untuk role pengurusan.

## 6. Keadaan Khas (setiap skrin utama)

- **Empty state**: S-10 tiada tunggakan ("Semua yuran sehingga tahun ini sudah dijelaskan"); S-14 tiada slip ("Tiada bayaran menunggu kelulusan"); S-19/S-22 tiada rekod dengan butang tindakan utama.
- **Loading**: skeleton pada jadual, butang bertukar "Memproses..." dan dinyahaktifkan semasa hantar untuk elak klik dua kali.
- **Ralat**: ralat rangkaian dengan butang Cuba Lagi; ralat validasi di bawah medan; 401 membawa ke S-01 dengan mesej "Sesi tamat"; 403 papar "Anda tidak mempunyai kebenaran".
- **Sesi tamat semasa borang**: simpan input dalam memori, minta log masuk semula dan kembali.
- **S-09 Jadual Yuran**: desktop papar matriks penuh dengan header terkunci; telefon papar satu guru dengan senarai tahun yang boleh dikembangkan dan tapis ikut daerah/tahun, bukan jadual lebar.
- **S-08/S-18 Import**: pratonton 20 baris pertama, ringkasan baris sah/ralat, butang Sahkan hanya aktif jika tiada ralat kritikal; ralat boleh dimuat turun.
- **S-12**: muat naik gagal menunjukkan sebab (saiz, jenis); kemajuan muat naik dipaparkan.
- **S-13**: tiga keadaan jelas (Menunggu, Berjaya, Gagal) dan butang "Semak semula" tanpa membayar dua kali.
- **S-14**: papar slip dalam paparan penuh dengan zum; butang Tolak memaksa sebab.
- **Pasang aplikasi (F-17)**: selepas log masuk pertama S-04 menunjukkan sepanduk "Pasang aplikasi" (arahan Android dan iPhone). Service worker hanya cache fail statik; halaman data sentiasa dari server dan jika tiada rangkaian paparkan mesej "Tiada sambungan internet".
- **Mobile**: tiada skrol mendatar; butang sekurang-kurangnya 44px; jadual bertukar kepada kad.

## 7. Notifikasi & Automasi

- Tiada email dan SMS automatik.
- F-19: butang "Hantar peringatan WhatsApp" membuka `wa.me` dengan mesej sedia ditulis (nama guru, tunggakan, pautan sistem). Mesej hanya dihantar apabila pengguna menekan Hantar dalam WhatsApp.
- Dalam aplikasi: lencana bilangan pada menu (cth Kelulusan Bayaran, Tuntutan menunggu tindakan anda).
- Automasi di server: jana resit selepas bayaran disahkan; kod aktivasi tamat selepas 7 hari; sesi tamat 12 jam (4 jam untuk Admin dan Bendahari).
