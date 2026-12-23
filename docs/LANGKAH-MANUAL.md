# Langkah manual: tukar ke repo baharu dan masukkan data lama

**Jika pindah ke akaun Cloudflare/Google client: ikut `PINDAH-AKAUN-CLIENT.md` dahulu, kemudian sambung dari langkah 4 di sini.**

Buat ikut susunan. Pilih waktu malam atau waktu tiada siapa membayar, kerana langkah 1 hingga 3 perlu dibuat sekali jalan.
Label menu Cloudflare kadang-kadang berubah. Cari yang paling hampir.

## 1. Simpan salinan pangkalan data

Cloudflare > Storage & Databases > D1 > `etakmir` > tab **Time Travel** (atau **Backups**). Catat masa sekarang; pangkalan data boleh dipulihkan ke masa itu jika ada masalah. Tempoh simpanan bergantung pada pelan akaun.
Jika tiada tab itu, berhenti dan tanya dahulu sebelum teruskan.

## 2. Jalankan migrasi (sebelum kod baharu dipasang)

1. D1 > `etakmir` > tab **Console**.
2. Buka `db/migrasi/001-bayaran-separa.sql`, salin semua, tampal, **Execute**. Sekali sahaja.
3. Semak tab **Tables**: 28 jadual. Data lama tidak dipadam.
4. Jika keluar "duplicate column name", migrasi sudah pernah dijalankan. Jangan ulang. Semak `skema` di langkah 3.5.

## 3. Sambung Worker kepada repo baharu

1. Workers & Pages > `etakmir-melaka` > **Settings** > **Build**.
2. **Disconnect** repo lama. Demo (`etakmir-demo`) jangan disentuh.
3. **Connect** > GitHub > akaun `pertamamelaka` > repo `etakmirmelaka`, branch `main`. Jika repo tidak muncul, beri kebenaran aplikasi GitHub Cloudflare kepada akaun itu.
4. Build command: kosong. Deploy command: `npx wrangler deploy`. Mulakan deploy jika tidak berjalan sendiri. Secrets kekal kerana Worker sama.
5. Buka `/api/health` pada alamat sistem. Mesti ada `"skema":"ok"` dan `"jadual":28`. Jika `perlu_migrasi`, ulang langkah 2.

Jika mahu guna akaun Cloudflare lain, langkah ini tidak cukup: perlu D1, `database_id`, secrets dan redirect URI Google yang baharu. Rujuk `docs/DEPLOY.md`.

## 4. Tetapkan kadar yuran

Admin > **Kadar Yuran**: isi kadar 2020 hingga 2026 (dan 2027 jika sudah diputuskan). **Jangan jana lagi.** Kadar mesti betul sebelum bayaran lama diimport; selepas ada bayaran, perubahan kadar perlu sebab dan direkod dalam audit.

## 5. Tukar PDF lama kepada Excel (dalam komputer sendiri)

1. Buka `penukar-yuran.html` dengan Chrome atau Edge. Ia berjalan luar talian; PDF tidak dihantar ke mana-mana.
2. Pilih PDF, semak ringkasan, muat turun Excel.
3. Helaian **Ahli**: isi No. IC, daerah, telefon dan emel. Lajur No. IC sebagai teks supaya sifar di hadapan tidak hilang. Isi Tahun Mula/Tamat yang kosong.
4. Helaian **Semakan**: selesaikan setiap perkara yang ditanda dengan Bendahari, betulkan dalam helaian **Bayaran**.
5. Simpan dalam Excel (formula IC dalam helaian Bayaran perlu dikira oleh Excel). Jangan hantar fail ini melalui WhatsApp atau AI.

## 6. Import, ikut susunan

**Had pelan percuma Cloudflare D1:** 100,000 baris tulis sehari, reset 00:00 UTC (8 pagi Malaysia). Setiap index dikira sebagai tulisan tambahan. Bagi kira-kira 270 ahli dan 8 tahun: Jana lebih kurang 119,000 dan Import Bayaran lebih kurang 105,000. Guna Workers Paid semasa import, atau pecahkan mengikut hari. Jika had tercapai, sistem berhenti menulis sehingga reset; muat naik semula fail yang sama selepas itu dan langkau baris yang sudah diimport.

1. **Import Guru** > pilih Excel > pratonton > import.
2. **Kadar Yuran** > **Jana** bagi setiap tahun. (Setiap kali ahli baharu ditambah selepas itu, tekan **Jana semula**.)
3. **Import Bayaran Lama** > fail yang sama > **Semak fail**. Baca semua ralat dan amaran. Import tidak boleh dibuat asal.
4. Selepas import, lajur **Sepadan** mesti "Ya" untuk semua tahun. Bandingkan juga dengan helaian **Ringkasan** dan buku Bendahari.
5. Ambil 10 ahli secara rawak, bandingkan **Jadual Yuran** dengan PDF asal.

## 7. Sebelum ahli mula guna

1. **Tetapan**: bayaran sebahagian minimum, cara bayaran, kategori perbelanjaan.
2. Lantik sekurang-kurangnya dua orang berperanan Bendahari. Bendahari tidak boleh merekod atau meluluskan bayaran sendiri.
3. Bendahari merekod **Perbelanjaan**, kemudian **Kewangan Persatuan** > Semak draf > Terbitkan. Ahli tidak nampak apa-apa sebelum diterbitkan.
4. Notis privasi kini menyebut simpanan rekod kewangan 10 tahun. Selepas persatuan bersetuju, naikkan **Versi notis privasi** di Tetapan (cth 1.1). Semua pengguna akan diminta bersetuju semula.
