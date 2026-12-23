# DBD: e-Takmir Melaka

Rujuk: 03-AFD.md (skrin S-xx dan komponen)

## 1. Overview

Rasa keseluruhan: bersih, formal tetapi mesra, sesuai untuk persatuan guru agama. Telefon dahulu kerana kebanyakan guru akan guna telefon. Tulisan besar dan jelas, butang besar, sedikit warna, status mudah difahami dengan warna dan teks (bukan warna sahaja).

Palette di bawah ialah cadangan kerana logo dan warna rasmi belum diberi. Tukar apabila client beri logo.

## 2. Brand Identity

- Nama paparan: e-Takmir Melaka (cadangan), tajuk kecil: Persatuan Guru Takmir Negeri Melaka.
- Logo: belum ada. Gunakan lencana teks (singkatan "PGTM" dalam bulatan hijau) sebagai placeholder sehingga logo dibekalkan.
- Nada: formal, sopan, ayat pendek. Bahasa Melayu penuh. Sapaan "ustaz/ustazah" pada mesej sambutan boleh dipertimbangkan.
- Konteks guna: guru di telefon (bayar yuran, muat naik slip), bendahari dan setiausaha di desktop atau telefon, admin di desktop.

## 3. Color Palette

| Peranan | Nama | Hex | Guna untuk |
|---------|------|-----|-----------|
| Primary | Hijau Tua | #1B5E43 | butang utama, header, pautan aktif |
| Primary hover | Hijau Lebih Gelap | #144A35 | hover/ditekan butang utama |
| Secondary | Hijau Muda | #E3F1EA | latar kad terpilih, lencana lembut |
| Accent | Emas | #B8860B | garis hiasan, ikon penting (jangan guna sebagai warna teks pada latar putih) |
| Background | Putih Kehijauan | #F6F8F5 | latar halaman |
| Surface | Putih | #FFFFFF | kad, jadual, borang |
| Text | Arang | #1F2A24 | teks utama |
| Text muted | Kelabu Hijau | #5B6B62 | teks sekunder, label |
| Border | Garis | #D5DED8 | sempadan input dan jadual |
| Success | Hijau Status | #2E7D32 | Dibayar, Diluluskan |
| Warning | Ambar | #B45309 | Menunggu Pengesahan, Menunggu Kelulusan |
| Danger | Merah | #B3261E | Ditolak, Gagal, tunggakan, butang padam |
| Info | Biru | #1D4ED8 | Dalam Semakan, nota maklumat |

Kontras: teks putih pada #1B5E43 dan #144A35 dan #B3261E dan #1D4ED8 melepasi 4.5:1; teks #1F2A24 pada #F6F8F5 dan #FFFFFF melepasi 4.5:1. Teks Ambar #B45309 pada putih melepasi 4.5:1 untuk teks saiz biasa. Sahkan dengan alat kontras sebelum deploy.

## 4. Typography

- Font utama: Inter (Google Fonts), fallback `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. Jika Google Fonts perlahan di rangkaian sekolah, guna fallback sahaja.
- Skala: H1 24px/700, H2 20px/600, H3 16px/600, body 16px/400 (minimum 16px di telefon untuk elak zum automatik), caption 13px/400, nombor jadual 14px dengan `font-variant-numeric: tabular-nums`.
- Nombor wang: RM dengan dua perpuluhan (cth RM120.00). Tarikh: DD/MM/YYYY.
- Nama Arab/Jawi (jika ada) guna font yang menyokong Arab, cth "Noto Naskh Arabic", hanya jika diperlukan.

## 5. Spacing & Layout

- Skala jarak: 4, 8, 12, 16, 24, 32, 48px.
- Lebar kandungan maksimum 1120px, berpusat pada desktop.
- Breakpoint: mobile kurang 640px, tablet 640 hingga 1023px, desktop 1024px ke atas.
- Mobile: satu lajur, bar navigasi bawah untuk guru (Utama, Yuran, Tuntutan, Aduan, Akaun). Desktop: sidebar kiri untuk role pengurusan.
- Jarak sentuh minimum 44 x 44px. Bucu bulat 8px untuk kad dan input, 999px untuk lencana.
- Bayang: satu paras lembut untuk kad (`0 1px 3px rgba(0,0,0,.08)`).

## 6. UI Components

- **Butang**: Primary (latar #1B5E43, teks putih), Secondary (garis hijau, teks hijau), Danger (latar #B3261E), Disabled (kelabu #C9D1CC, teks #5B6B62, kursor tidak dibenarkan). Tinggi 44px (48px pada telefon untuk tindakan utama seperti Bayar). Butang menunjukkan "Memproses..." semasa hantar.
- **Input & borang**: label di atas medan, penanda wajib, mesej ralat merah di bawah medan dengan ikon, input IC guna `inputmode="numeric"` dan format kendiri tanpa sengkang. Medan upload menunjukkan pratonton gambar dan saiz.
- **Jadual**: header melekat (sticky), baris berselang, carian dan penapis di atas, paginasi 25 baris, saiz teks 14px. Pada telefon jadual bertukar kepada kad bertindan.
- **Matriks jadual yuran (S-09)**: sel kecil berwarna mengikut status dengan huruf/ikon (B = Belum, M = Menunggu, ✓ = Dibayar, - = Dikecualikan) supaya tidak bergantung pada warna sahaja. Legend sentiasa kelihatan.
- **Kad**: tajuk, nilai besar (untuk dashboard), butang tindakan.
- **Modal**: untuk Lulus/Tolak, pengesahan padam; tutup dengan Escape dan butang X; fokus dikunci dalam modal.
- **Toast**: kanan atas desktop, atas telefon; berjaya (hijau), ralat (merah), hilang selepas 5 saat kecuali ralat.
- **Lencana status**:
  - Dibayar / Diluluskan / Selesai: hijau
  - Menunggu Pengesahan / Menunggu Kelulusan / Dihantar: ambar
  - Dalam Semakan / Disemak / Disahkan: biru
  - Belum Bayar / Ditolak / Gagal: merah
  - Dikecualikan / Draf: kelabu
- **Navigasi**: bar bawah telefon dengan ikon dan teks; sidebar desktop dengan kumpulan (Keahlian, Kewangan, Tuntutan & Aduan, Pentadbiran).
- **Resit (S-16)**: A4, ikut contoh yang diberi persatuan. Logo penuh kiri atas, "RESIT" dengan no. dan tarikh di kanan, nama/alamat persatuan dan "Terima Daripada", jadual Keterangan (satu baris setiap tahun yuran), jumlah dan cara bayaran di kanan, jadual Transaksi (no. rujukan bayaran), kod semakan pada Catatan.
- **Skrin status bayaran (S-13)**: ikon besar (jam/semak/silang), tajuk jelas dan satu tindakan seterusnya.

## 7. Ikon & Imej

- Set ikon: Lucide (SVG, boleh dimuat sebagai fail setempat; tiada dependensi CDN untuk ikon utama).
- Gambar guru: bulat 96px untuk profil, 40px untuk senarai; avatar inisial jika tiada gambar.
- Tiada imej hiasan berat supaya cepat pada data mudah alih.

## 8. Rujukan

Tiada rujukan visual daripada client. Gaya merit demerit dan sistem sedia ada Dr. Ruz boleh dijadikan asas komponen. Kemas kini seksyen ini apabila logo dan warna rasmi diterima.
