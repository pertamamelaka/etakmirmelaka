# Panduan Deploy & Go-Live e-Takmir Melaka

Untuk: pemilik projek (bukan IT). Ikut susunan. Setiap langkah buat sekali sahaja kecuali dinyatakan.
Anggaran masa: 2 hingga 3 jam (tidak termasuk menunggu kelulusan Bayarcash).

> Peraturan rahsia: nilai secret (token, kunci, kata laluan) hanya ditaip di dashboard Cloudflare, Google Cloud Console atau pengurus kata laluan. Jangan tampal dalam chat, WhatsApp, email atau repo GitHub.

Nama menu di dashboard Cloudflare/Google/Bayarcash kerap berubah. Jika label tidak sama, cari menu yang paling hampir; konsepnya sama.

---

## Bahagian A: Sediakan akaun (sekali)

| # | Akaun | Siapa pemilik | Nota |
|---|-------|---------------|------|
| A1 | Google (Gmail) persatuan, cth `etakmir.pgtm@gmail.com` | Persatuan | Pemilik projek Google Cloud, Drive (fail) dan Google Sign-In. Aktifkan 2FA. Jangan guna Gmail peribadi AJK. |
| A2 | Cloudflare | Persatuan (AnnurPro sebagai ahli/admin sementara) | Pelan percuma mencukupi. Daftar guna email A1. |
| A3 | GitHub | AnnurPro atau persatuan | Repo **private** `pertamamelaka/etakmirmelaka`. |
| A4 | Bayarcash merchant | Persatuan (nama & akaun bank persatuan) | Mohon awal; kelulusan KYC ambil masa. Minta akses sandbox dahulu. |
| A5 | Domain (pilihan) | Persatuan | Cth `etakmir.pgtm.my`. Tanpa domain, guna alamat `*.workers.dev`. |

Simpan semua kata laluan dalam pengurus kata laluan (Bitwarden/1Password), bukan dalam fail Word.

---

## Bahagian B: Pangkalan data D1

1. Cloudflare dashboard > **Storage & Databases** > **D1** > **Create database**. Nama: `etakmir`. Lokasi: pilih Asia (APAC) jika ditanya.
2. Buka database > tab **Console**. Salin seluruh isi `db/schema.sql`, tampal, **Execute**.
3. Salin seluruh isi `db/seed.sql`, tampal, **Execute**.
4. Semak tab **Tables**: patut ada 28 jadual.
   - **Database sedia ada (naik taraf):** jangan jalankan semula `schema.sql`; ia tidak menambah lajur pada jadual lama. Jalankan fail dalam `db/migrasi/` ikut nombor, sekali sahaja, sebelum deploy kod baharu. Ikut `docs/LANGKAH-MANUAL.md`.
5. Salin **Database ID** (bukan rahsia). Buka `wrangler.toml` dalam repo, ganti `database_id = "00000000-..."` dengan ID itu, commit.

---

## Bahagian C: Repo GitHub dan Worker

1. Repo private `pertamamelaka/etakmirmelaka` di GitHub. Muat naik semua fail projek **kecuali** `node_modules/`, `.wrangler/` dan `.dev.vars` (sudah dalam `.gitignore`).
2. Cloudflare > **Workers & Pages** > **Create** > **Import a repository** (Connect to Git) > pilih repo.
   - Project name: `etakmir-melaka`
   - Build command: kosong. Deploy command: `npx wrangler deploy`
3. Selepas deploy pertama, buka Worker > **Settings** > **Bindings**: pastikan D1 `DB` -> `etakmir` wujud (diambil dari `wrangler.toml`).
4. Semak: buka `https://etakmir-melaka.<akaun>.workers.dev/api/health` -> patut nampak `{"ok":true,...}`.
5. Semak **Settings** > **Trigger Events / Cron**: patut ada `17 19 * * *` (03:17 pagi waktu Malaysia: bersih sesi lama, semak bayaran online tergantung).

---

## Bahagian D: Google Cloud Console (projek, Drive API, skrin persetujuan)

Semua bahagian Google dibuat di Cloud Console sahaja. Tiada Apps Script. Satu OAuth client digunakan untuk dua perkara: log masuk Google (guru/AJK) dan simpanan fail dalam Google Drive persatuan.

1. Buka https://console.cloud.google.com dengan akaun Google persatuan (A1). Cipta projek baharu: `e-Takmir`. Tiada kad kredit diperlukan; Drive API percuma.
2. **APIs & Services** > **Library** > cari **Google Drive API** > **Enable**.
3. Skrin persetujuan OAuth. Di konsol baharu menu ini bernama **Google Auth Platform** (dahulu "OAuth consent screen"):
   - **Branding**: nama app `e-Takmir Melaka`, email sokongan dan email pembangun = email persatuan. Jangan muat naik logo (logo mencetuskan semakan Google).
   - **Audience**: User type **External**.
   - **Data Access** > **Add or remove scopes**: tanda `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` dan `.../auth/drive.file` ("See, edit, create, and delete only the specific Google Drive files you use with this app"). **Jangan** pilih scope `drive` penuh.
   - **Audience** > **Publish app** (status **In production**). Penting: jika kekal "Testing", Google tamatkan kebenaran Drive selepas 7 hari dan muat naik fail berhenti.
4. Scope `drive.file` dikelaskan Google sebagai tidak sensitif, jadi app tidak perlu melalui proses verifikasi penuh. (Ini ikut dokumentasi Google semasa ditulis; jika skrin menunjukkan amaran verifikasi lain, berhenti dan rujuk pembangun.)

---

## Bahagian E: Google Cloud Console (OAuth client)

1. **Google Auth Platform** > **Clients** (atau **APIs & Services** > **Credentials**) > **Create client** > jenis **Web application**. Nama: `e-Takmir Web`.
2. **Authorized JavaScript origins** (untuk butang log masuk Google):
   - `https://etakmir-melaka.<akaun>.workers.dev`
   - domain sebenar jika ada (Bahagian I), cth `https://etakmir.pgtm.my`
3. **Authorized redirect URIs** (untuk sambungan Google Drive), tepat seperti ini:
   - `https://etakmir-melaka.<akaun>.workers.dev/api/drive/callback`
   - `https://<domain sebenar>/api/drive/callback` jika ada
   Alamat tepat juga dipaparkan dalam sistem di **Tetapan > Storan fail** selepas deploy; salin dari situ jika ragu.
4. **Create**. Salin dua nilai **serta-merta** ke pengurus kata laluan:
   - **Client ID** (`xxxx.apps.googleusercontent.com`): bukan rahsia.
   - **Client secret**: RAHSIA. Konsol Google mungkin hanya memaparkannya sekali. Jika terlepas, buka client itu > **Add secret** untuk jana yang baharu.

---

## Bahagian F: Bayarcash

1. Log masuk konsol **sandbox** Bayarcash dahulu. Dapatkan tiga nilai: **API Token** (Personal Access Token), **API Secret Key**, dan **Portal Key** (portal pembayaran untuk yuran).
2. Catat **tarikh tamat** token jika dipaparkan. Masukkan tarikh ini dalam sistem nanti (Tetapan > Tarikh tamat token Bayarcash); dashboard admin dan bendahari akan beri amaran 30 hari sebelum tamat.
3. Callback URL dan return URL dihantar automatik oleh sistem bersama setiap bayaran:
   - Callback: `https://<domain>/api/gateway/callback`
   - Return: `https://<domain>/api/gateway/return`
   Jika portal Bayarcash minta domain/URL didaftarkan (whitelist), daftar dua alamat ini.
4. **Perlu disahkan di sandbox (belum dapat diuji tanpa akaun):** format status transaksi yang dipulangkan API (nombor 0-5 atau label). Sistem menerima kedua-dua; semak sekali dalam S-31 Callback Bayarcash selepas bayaran ujian pertama.

---

## Bahagian G: Masukkan secrets di Cloudflare

Worker > **Settings** > **Variables and Secrets** > **Add** (semua jenis **Secret**, termasuk `BAYARCASH_ENV`; variable jenis Text yang ditambah di dashboard boleh hilang pada deploy seterusnya):

| Nama | Nilai | Dari |
|------|-------|------|
| `GOOGLE_CLIENT_ID` | `xxxx.apps.googleusercontent.com` | E4 |
| `DRIVE_CLIENT_SECRET` | Client secret OAuth client yang sama | E4 |
| `BAYARCASH_ENV` | `sandbox` (tukar ke `production` semasa go-live) | |
| `BAYARCASH_API_TOKEN` | token | F1 |
| `BAYARCASH_API_SECRET_KEY` | secret key | F1 |
| `BAYARCASH_PORTAL_KEY` | portal key | F1 |
| `SETUP_TOKEN` | rentetan rawak 32+ aksara, sekali guna | jana sendiri |

| `EMAIL_PROVIDER` | **Pilihan.** Hanya jika guna `resend` atau `brevo`. Kosongkan jika guna Gmail. | G2 |
| `EMAIL_API_KEY` | Pilihan, hanya Resend/Brevo | G2 |
| `EMAIL_FROM` | Pilihan, hanya Resend/Brevo. Contoh `e-Takmir <noreply@domain-anda.my>` | G2 |

**Jangan** tetapkan `BAYARCASH_MOCK_URL`, `DRIVE_MOCK_URL` atau `DRIVE_REFRESH_TOKEN` di Cloudflare (untuk ujian tempatan sahaja).
Selepas tambah secrets, Worker deploy semula secara automatik.

---

## Bahagian G2: Emel (untuk jemputan dan lupa kata laluan)

Worker Cloudflare tidak boleh menghantar emel SMTP terus. Sistem menyokong tiga cara. Tanpa bahagian ini sistem tetap berfungsi: guru diaktifkan dengan kod WhatsApp dan pautan "Lupa kata laluan" disembunyikan.

| Cara | Kos | Secret baharu | Sesuai untuk |
|------|-----|---------------|--------------|
| **Gmail API** (lalai) | Percuma | Tiada | Demo dan persatuan kecil. Emel keluar dari akaun Google persatuan. |
| Resend / Brevo | Semak harga semasa | `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` | Bila domain sudah ada dan mahu deliverability lebih baik. |

Jika `EMAIL_PROVIDER` tidak ditetapkan, sistem guna Gmail apabila ia telah disambung. Jika `EMAIL_PROVIDER` ditetapkan (resend/brevo), Gmail tidak digunakan.

### Cara 1: Gmail API (langkah demi langkah)

Prasyarat: Bahagian D dan E selesai, dan `GOOGLE_CLIENT_ID` serta `DRIVE_CLIENT_SECRET` sudah ada di Cloudflare (Bahagian G).

1. **Aktifkan Gmail API.** Cloud Console > projek yang sama > **APIs & Services** > **Library** > cari **Gmail API** > **Enable**.
2. **Tambah scope.** **Google Auth Platform** > **Data Access** > **Add or remove scopes** > tanda `.../auth/gmail.send` ("Send email on your behalf") > **Update** > **Save**. Jangan pilih scope Gmail lain.
3. **Pastikan status "In production".** **Audience** > jika masih "Testing", tekan **Publish app**. Jika kekal Testing, Google tamatkan kebenaran selepas 7 hari dan emel berhenti. Dalam mod ini Google akan papar amaran "Google hasn't verified this app" semasa anda memberi kebenaran: tekan **Advanced** > **Go to e-Takmir (unsafe)**. Ini normal untuk app sendiri yang tidak diverifikasi.
4. **Redirect URI.** Tiada tambahan: sambungan Gmail guna alamat `/api/drive/callback` yang sama seperti Drive (Bahagian E3).
5. **Sambung.** Log masuk sebagai admin > **Tetapan > Emel** > **Sambung Gmail**. Pilih akaun Google persatuan, tekan Allow/Benarkan untuk "Send email on your behalf". Anda dikembalikan ke Tetapan dengan mesej berjaya.
6. **Uji.** Taip emel anda sendiri > **Hantar emel ujian**. Semak inbox dan folder spam.
7. Mula guna: isi emel guru (import dengan lajur Emel atau di profil guru), kemudian **Urus Pengguna > Jemput semua**.

Nota Gmail:
- Emel keluar daripada alamat Gmail yang disambung. Nama paparan ialah nama persatuan dalam Tetapan.
- Had harian Gmail terpakai (dari ingatan, belum disahkan: sekitar 500 untuk Gmail biasa, lebih untuk Workspace). Jangan jemput ratusan guru dalam sehari; "Jemput semua" boleh diteruskan esok untuk yang tinggal.
- Pilih akaun Google RASMI persatuan, bukan akaun peribadi. Menukar akaun kemudian: **Putuskan Gmail** lalu sambung semula.
- Jika emel berhenti sampai dan mesej "belum disambung" muncul, kebenaran ditarik balik atau tamat: tekan **Sambung semula Gmail**.

### Cara 2: Resend atau Brevo

Syarat dan had percuma penyedia berubah dan belum disemak. Semak halaman harga mereka.

1. Daftar akaun (resend.com atau brevo.com) guna email persatuan.
2. Sahkan **domain** (rekod DNS SPF dan DKIM di Cloudflare DNS) supaya emel masuk inbox dan boleh dihantar kepada sesiapa.
3. Cipta **API key** dan simpan di pengurus kata laluan.
4. Di Cloudflare tambah `EMAIL_PROVIDER`, `EMAIL_API_KEY` dan `EMAIL_FROM` (jadual Bahagian G). Alamat dalam `EMAIL_FROM` mesti alamat yang disahkan.
5. Deploy semula, buka **Tetapan > Emel**: status "Aktif". Hantar emel ujian.

Semua penyedia diuji dengan mock sahaja. **Belum diuji dengan akaun sebenar**; emel ujian ialah ujian pertama yang sebenar.

---

## Bahagian H: Admin pertama dan tetapan

1. Buka `https://<domain>/setup`. Masukkan `SETUP_TOKEN`, nama penuh dan No. IC admin. Kata laluan sementara dipaparkan **sekali**; salin.
2. **Padam secret `SETUP_TOKEN`** di Cloudflare. (Halaman `/setup` juga terkunci automatik selepas admin wujud.)
3. Log masuk sebagai admin, tukar kata laluan, terima notis privasi.
4. **Tetapan > Storan fail (Google Drive)** > **Sambung Google Drive**. Google akan minta log masuk: pilih **akaun Google persatuan (A1)**, bukan akaun peribadi. Tanda kotak kebenaran Google Drive, kemudian **Continue**. Sistem kembali ke Tetapan dengan mesej "berjaya disambung" dan mencipta folder `e-Takmir Melaka/{gambar,slip,tuntutan,aduan,_arkib}` dalam Drive akaun itu. Tekan **Uji sambungan**. **Jangan kongsi folder ini kepada sesiapa.**
   - Jika Google papar "Google hasn't verified this app": semak D3 dan D4 (app mesti In production, scope hanya yang disenaraikan).
   - Jika ralat `redirect_uri_mismatch`: alamat di E3 tidak sama dengan yang dipaparkan di Tetapan. Betulkan di Cloud Console, tunggu beberapa minit, cuba lagi.
5. **Tetapan** (S-27): isi nama persatuan, no. pendaftaran ROS, alamat, **maklumat akaun bank** (untuk guru yang bayar melalui slip), nota resit, tarikh tamat token Bayarcash. Hidup/matikan add-on semak resit awam dan WhatsApp.
6. **Jenis tuntutan**: kemas kini kadar, had, syarat dan dokumen setiap jenis apabila persatuan maklum. Jenis baharu boleh ditambah tanpa ubah kod.
7. Notis privasi dalam sistem masih **DRAF** (`public/js/views/privasi.js`). Dapatkan kelulusan persatuan; jika teks diubah, naikkan **Versi notis privasi** di Tetapan supaya semua pengguna bersetuju semula.

---

## Bahagian I: Domain (pilihan)

1. Domain mesti diurus DNS oleh Cloudflare (tukar nameserver di pendaftar domain).
2. Worker > **Settings** > **Domains & Routes** > **Add** > Custom domain > `etakmir.<domain>`.
3. Tambah domain ini dalam Google OAuth client (E2 dan E3) dan Bayarcash (F3). Sambungan Drive sedia ada kekal; tekan Tetapan > Storan fail > Uji sambungan untuk pastikan.

---

## Bahagian J: Import data sebenar (susunan penting)

Rekod lama dalam bentuk PDF: tukar dahulu dengan `alat/penukar-yuran/penukar-yuran.html` (lihat `docs/LANGKAH-MANUAL.md`). Satu Excel digunakan untuk kedua-dua import.

1. **Kadar yuran** (S-17): tetapkan kadar bulanan/tahunan 2020 hingga 2027 dengan bendahari.
2. **Guru** (S-08 Import Guru): No. IC, Nama, Daerah; pilihan Telefon, Emel, Status, Tahun Mula, Tahun Tamat. Buat **pratonton** dahulu, betulkan ralat, kemudian import.
3. **Jana jadual** setiap tahun (S-17 > Jana). Selamat diulang; tidak menimpa status bayaran.
4. **Bayaran lama** (S-18): No. IC, Tahun, Bulan (kosong = tahunan), Jumlah (RM), Tarikh Bayar; pilihan Kaedah, Rujukan, Status Bayaran (Jelas/Separa). Lajur Sepadan mesti "Ya" bagi semua tahun.
5. **Pengecualian** (S-09): tandakan bulan dikecualikan dengan catatan jika ada.
6. **Akaun guru** (S-26 Urus Pengguna):
   - **Ada emel** (lajur Emel dalam fail import, atau diisi di profil guru oleh admin/Setiausaha): tekan **Jemput semua yang belum dijemput**. Setiap guru dapat emel dengan pautan (sah 7 hari, sekali guna) untuk memilih kata laluan sendiri.
   - **Tiada emel**: jana kod aktivasi, eksport CSV, hantar melalui WhatsApp (sah 7 hari, sekali guna). Gunakan penapis "Tiada akaun & tiada emel" untuk mengumpul emel yang tinggal.
   - Selepas itu guru yang lupa kata laluan boleh minta pautan sendiri di skrin log masuk.
7. Lantik role: YDP, Setiausaha, Bendahari (selepas mereka aktifkan akaun guru masing-masing). **Disyorkan dua Bendahari** (Bendahari dan Penolong) kerana bendahari tidak boleh meluluskan bayaran atau mengesahkan tuntutan sendiri.

---

## Bahagian K: Ujian akhir sebelum umum kepada guru (UAT)

Tanda setiap satu:

- [ ] Log masuk IC + kata laluan (admin, YDP, SU, bendahari, 1 guru)
- [ ] Log masuk Google (pautkan Gmail di Akaun Saya dahulu)
- [ ] Tetapan > Storan fail: status Tersambung, akaun persatuan, Uji sambungan OK
- [ ] Muat naik gambar profil (semak fail muncul dalam folder Drive `e-Takmir Melaka/gambar`)
- [ ] Guru bayar 1 bulan melalui slip; bendahari lulus; resit PDF dijana
- [ ] Bayar RM1 di **sandbox** Bayarcash; status bertukar Diluluskan; resit dijana
- [ ] Tukar `BAYARCASH_ENV` ke `production` (dan kunci production), bayar **RM1 sebenar**, semak masuk akaun bank persatuan
- [ ] Hantar tuntutan; lalui semua peringkat (SU, Bendahari, YDP, Bendahari bayar)
- [ ] Hantar aduan; YDP/SU nampak; bendahari tidak nampak
- [ ] Eksport setiap laporan ke Excel dan PDF; jumlah sama dengan skrin
- [ ] Buka di telefon Android dan iPhone; pasang sebagai aplikasi (Android: butang Pasang; iPhone: Safari > Kongsi > Add to Home Screen)
- [ ] Ukur CPU log masuk: `npx wrangler tail` semasa log masuk; jika ralat "exceeded CPU", beritahu pembangun (iterasi PBKDF2 boleh dikurangkan tanpa pecahkan akaun)

---

## Bahagian L: Penyelenggaraan berkala

| Bila | Tindakan |
|------|----------|
| Setiap hari | Tiada. Cron 03:17 membersihkan sesi dan menyemak bayaran online tergantung. |
| Setiap minggu | Bendahari: semak S-31 Callback Bayarcash untuk status "Tidak Sepadan" atau "Checksum Tidak Sah". |
| Sebelum token Bayarcash tamat | Jana token baharu di portal Bayarcash, kemas kini secret `BAYARCASH_API_TOKEN`, kemas kini tarikh tamat di Tetapan. |
| Setiap bulan | Eksport D1 sebagai backup: D1 > database > (menu) Export, atau `npx wrangler d1 export etakmir --remote --output backup-YYYYMMDD.sql`. Simpan di Drive persatuan (folder berasingan, tidak dikongsi). |
| Setiap tahun | Semak kadar yuran tahun baharu (S-17) dan jana jadual. Tambah tahun dalam `fee_rates` jika melebihi 2027 (perlu pembangun). |
| Tukar AJK | Admin tukar role di S-26. Role lama hilang serta-merta (sesi ditamatkan). |
| Drive terputus (mesej "Storan fail belum disambung atau kebenaran telah ditarik balik") | Admin: Tetapan > Storan fail > Sambung semula dengan akaun persatuan yang sama. Punca biasa: akses app dibuang di myaccount.google.com, kata laluan akaun Google persatuan ditukar, atau app masih status Testing. |
| Emel tidak sampai | Tetapan > Emel > Hantar emel ujian. Semak folder spam, kunci API, alamat penghantar yang disahkan, dan rekod DNS (SPF/DKIM) domain. |
| Jika kebocoran disyaki | Cloud Console: OAuth client > Add secret, kemas kini `DRIVE_CLIENT_SECRET` di Cloudflare, padam secret lama, Sambung semula Drive di Tetapan; jana semula token Bayarcash, minta semua pengguna log keluar semua peranti. Rujuk prosedur makluman PDPA persatuan. |

---

## Ujian tempatan (untuk pembangun)

```bash
npm install
# .dev.vars (tidak di-commit) untuk ujian: BAYARCASH_ENV=mock, BAYARCASH_MOCK_URL=http://127.0.0.1:8791/v3/,
# BAYARCASH_API_TOKEN=mock-token, BAYARCASH_API_SECRET_KEY=<apa-apa>, BAYARCASH_PORTAL_KEY=<apa-apa>,
# DRIVE_MOCK_URL=http://127.0.0.1:8790, DRIVE_CLIENT_SECRET=<sama dengan tests/mock-google.mjs>,
# DRIVE_REFRESH_TOKEN=<token statik mock>, EMAIL_PROVIDER=mock, EMAIL_MOCK_URL=http://127.0.0.1:8792, EMAIL_FROM=e-Takmir <noreply@contoh.invalid>, GOOGLE_CLIENT_ID=<apa-apa>, SETUP_TOKEN=<apa-apa>
npm test        # reset DB, mula pelayan + mock Google + mock Bayarcash, jalankan Fasa 0-9, Drive dan pentest
```
