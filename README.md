# e-Takmir Melaka

Sistem Persatuan Guru Takmir Negeri Melaka. PWA vanilla JS dihidang oleh Cloudflare Worker yang sama dengan API, data dalam D1, fail dalam Google Drive persatuan melalui Google Drive API (OAuth, scope `drive.file`, disambung oleh admin di Tetapan), bayaran online melalui Bayarcash API v3.

Dokumen rujukan: `docs/01-PRD.md` hingga `docs/06-IPD.md`.

## Struktur

```
public/     PWA (index.html, setup.html, css/, js/, sw.js, manifest, ikon)
src/        Worker: index.js (router), lib/ (sesi, crypto, Google, Bayarcash, Drive), routes/
db/         schema.sql, seed.sql (jalankan di konsol D1); migrasi/ untuk pangkalan data sedia ada
alat/       penukar PDF yuran lama ke Excel (luar talian)
tests/      ujian (Node), pentest, mock Google OAuth/Drive + mock Bayarcash + mock emel, fixture data ujian
```

## Jalankan secara local

```bash
npm install
npm run db:local                                    # schema + seed ke D1 local
npx wrangler d1 execute etakmir --local --file tests/fixtures/members-ujian.sql   # 5 guru ujian (Fasa 1)
npm run mock:email                                  # terminal lain: mock penyedia emel port 8792
npm run mock:google                                 # terminal lain: mock Google OAuth + Drive API port 8790
npm run mock:bayarcash                              # terminal lain: mock Bayarcash API v3 port 8791
npm run dev                                         # http://127.0.0.1:8787
```

Rahsia local dalam `.dev.vars` (tidak di-commit). Contoh:

```
SETUP_TOKEN=...            GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
DRIVE_CLIENT_SECRET=...    DRIVE_MOCK_URL=http://127.0.0.1:8790 (tempatan sahaja)
DRIVE_REFRESH_TOKEN=...    (pilihan, tempatan; dalam production admin sambung di Tetapan)
BAYARCASH_ENV=sandbox      BAYARCASH_API_TOKEN=  BAYARCASH_API_SECRET_KEY=  BAYARCASH_PORTAL_KEY=
```

Admin pertama: buka `/setup`, masukkan `SETUP_TOKEN`, nama dan IC. Kata laluan sementara dipaparkan sekali.

## Ujian

```bash
npm test               # reset DB tempatan, mula pelayan + mock, jalankan Fasa 0-9, Drive, Emel, kewangan, migrasi + pentest (556 ujian)
npm run test:pentest   # pentest sahaja (perlu data dari ujian fasa)
```

`.dev.vars` untuk ujian perlu nilai mock Bayarcash: lihat `docs/DEPLOY.md` bahagian "Ujian tempatan".

## Deploy

Tukar repo dan import data lama: `docs/LANGKAH-MANUAL.md`. Langkah penuh untuk bukan IT: `docs/DEPLOY.md`. Manual pengguna: `docs/MANUAL.md`.

## Status

Lihat `docs/STATUS.md`.
