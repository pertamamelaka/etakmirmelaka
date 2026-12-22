# Pasang semula dalam akaun client (Cloudflare, Google, Bayarcash)

Andaian: pangkalan data lama hanya berisi data ujian, jadi ia **tidak dipindahkan**. Jika ada data sebenar, berhenti dan baca bahagian "Jika ada data sebenar" di bawah.
Panduan ini menggantikan langkah 1 hingga 3 dalam `LANGKAH-MANUAL.md`. Butiran setiap bahagian ada dalam `DEPLOY.md` (Bahagian A hingga H).

## Akaun yang mesti milik client

Semua daftar guna email rasmi persatuan, dengan 2FA. Kata laluan dan secret disimpan oleh client. AnnurPro dijemput sebagai ahli, bukan berkongsi kata laluan.

| Akaun | Untuk |
|-------|-------|
| Email Google persatuan | Google Cloud, Drive, Gmail, log masuk Google |
| Cloudflare | Worker dan D1 |
| GitHub `pertamamelaka` | Kod (pastikan email dan pemiliknya milik client) |
| Bayarcash merchant | Bayaran online, masuk akaun bank persatuan |
| Domain (pilihan, disyorkan) | Alamat tetap supaya tidak berubah lagi jika akaun ditukar |

## Susunan

1. **Cloudflare client:** Storage & Databases > D1 > Create database `etakmir` (APAC). Console: jalankan `db/schema.sql`, kemudian `db/seed.sql`. Tables: 28. Tidak perlu migrasi.
2. Salin **Database ID** (bukan rahsia) dan beri kepada pembangun untuk dikemas kini dalam `wrangler.toml`, commit dan push. **Buat ini sebelum deploy.**
3. **Workers & Pages** > Create > Import a repository > `pertamamelaka/etakmirmelaka`, branch `main`. Nama `etakmir-melaka`, deploy command `npx wrangler deploy`. Catat alamat baharu.
4. **Google Cloud (email client):** projek baharu, aktifkan Drive API dan Gmail API, skrin persetujuan (Publish app), OAuth client baharu. Origin = alamat baharu; redirect URI = `<alamat>/api/drive/callback`. (DEPLOY Bahagian D, E, G2.)
5. **Secrets** di Worker: `GOOGLE_CLIENT_ID`, `DRIVE_CLIENT_SECRET`, `BAYARCASH_ENV` (`sandbox` dahulu), `BAYARCASH_API_TOKEN`, `BAYARCASH_API_SECRET_KEY`, `BAYARCASH_PORTAL_KEY`, `SETUP_TOKEN` (rawak, 32+ aksara). Semua baharu.
6. `/api/health` mesti `"skema":"ok"`, `"jadual":28`.
7. `/setup`: cipta admin pertama, kemudian padam `SETUP_TOKEN`. Tetapan: Sambung Google Drive dan Sambung Gmail dengan akaun persatuan. (DEPLOY Bahagian H.)
8. Uji bayaran sandbox, kemudian teruskan `LANGKAH-MANUAL.md` dari langkah 4.
9. Selepas semuanya disahkan: tutup Worker dan D1 lama dalam akaun lama. Jangan sebarkan alamat lama.

## Jika ada data sebenar dalam D1 lama

Export dari akaun lama dan import ke D1 baharu (`npx wrangler d1 export etakmir --remote --output backup.sql`, kemudian `d1 execute --remote --file`), pada D1 kosong (jangan jalankan `schema.sql` dahulu), diikuti `db/migrasi/001-bayaran-separa.sql`. Fail dalam Google Drive lama tidak ikut pindah dan perlu dirancang berasingan. Minta bantuan pembangun; laluan ini belum diuji.
