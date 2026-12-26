// Laman web ahli: pengumuman dan artikel. Kawalan akses, draf/berjadual tidak bocor, fail awam, slug, tetapan hubungi.
import { assert, ok, done, sql, seedUsers, loginAll, png1x1, PDF_B64 } from './lib.mjs';

seedUsers();
sql("DELETE FROM post_files; DELETE FROM posts;");
const S = await loginAll();
let r;
const isoDepan = new Date(Date.now() + 3 * 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z');

console.log('Laman: kawalan akses');
r = await S.anon.get('/api/posts'); assert.equal(r.status, 401); ok('senarai penulis tanpa sesi: 401');
for (const k of ['ydp', 'bendahari', 'guru']) { r = await S[k].get('/api/posts'); assert.equal(r.status, 403, k); }
ok('senarai penulis: ydp/bendahari/guru 403');
r = await S.guru.post('/api/posts', { jenis: 'pengumuman', tajuk: 'Cubaan guru menulis', kandungan: 'Kandungan cubaan oleh guru.' }); assert.equal(r.status, 403); ok('guru cipta pos: 403');
r = await S.admin.post('/api/posts', { jenis: 'pengumuman', tajuk: 'Tanpa origin', kandungan: 'Kandungan tanpa origin.' }, { Origin: null }); assert.equal(r.status, 403); ok('cipta tanpa Origin: 403');
for (const k of ['admin', 'su']) { r = await S[k].get('/api/posts'); assert.equal(r.status, 200, k); }
ok('admin dan SU boleh senarai');

console.log('Laman: validasi');
r = await S.su.post('/api/posts', { jenis: 'berita', tajuk: 'Jenis salah sekali', kandungan: 'Kandungan cukup panjang.' }); assert.equal(r.status, 400); ok('jenis tidak sah: 400');
r = await S.su.post('/api/posts', { jenis: 'pengumuman', tajuk: 'abc', kandungan: 'pendek' }); assert.equal(r.status, 400); assert.equal(r.data.kod, 'VALIDASI'); assert.ok(r.data.ralat.tajuk && r.data.ralat.kandungan); ok('tajuk/kandungan pendek: 400 dengan ralat medan');
r = await S.su.post('/api/posts', { jenis: 'pengumuman', tajuk: 'Kategori salah', kandungan: 'Kandungan cukup panjang.', kategori: 'Ilmu' }); assert.equal(r.status, 400); ok('kategori artikel pada pengumuman: 400');
r = await S.su.post('/api/posts', { jenis: 'pengumuman', tajuk: 'Tarikh salah', kandungan: 'Kandungan cukup panjang.', terbit_pada: 'esok' }); assert.equal(r.status, 400); ok('tarikh terbit tidak sah: 400');

console.log('Laman: draf tidak bocor ke awam');
const kandungan = 'Perenggan pertama.\n\n## Subtajuk\n- satu\n- dua\n\n<script>alert(1)</script> https://contoh.my/borang';
r = await S.su.post('/api/posts', { jenis: 'pengumuman', tajuk: 'Yuran tahunan 2027 dibuka', kandungan, kategori: 'Yuran' });
assert.equal(r.status, 201); const p1 = r.data.id; const slug1 = r.data.slug; assert.equal(slug1, 'yuran-tahunan-2027-dibuka'); ok(`draf dicipta, slug ${slug1}`);
r = await S.anon.get('/api/public/pos?jenis=pengumuman'); assert.equal(r.status, 200); assert.equal(r.data.items.length, 0); ok('draf tiada dalam senarai awam');
r = await S.anon.get('/api/public/pos/' + slug1); assert.equal(r.status, 404); ok('draf melalui slug: 404');
r = await S.anon.get('/api/public/laman'); assert.equal(r.data.pengumuman.length, 0); ok('draf tiada di halaman hadapan');
r = await S.su.get('/api/posts/' + p1); assert.equal(r.status, 200); assert.equal(r.data.post.kandungan, kandungan); ok('kandungan disimpan apa adanya (baris baru kekal; dipapar sebagai teks)');

console.log('Laman: fail');
r = await S.su.post(`/api/posts/${p1}/fail`, { peranan: 'gambar', fail: { nama_asal: 'muka.png', data_base64: png1x1() } }); assert.equal(r.status, 201); const g1 = r.data.file.id; ok('gambar muka dimuat naik');
r = await S.su.post(`/api/posts/${p1}/fail`, { peranan: 'lampiran', fail: { nama_asal: 'panduan.pdf', data_base64: PDF_B64 } }); assert.equal(r.status, 201); const l1 = r.data.file.id; ok('lampiran PDF dimuat naik');
r = await S.su.post(`/api/posts/${p1}/fail`, { peranan: 'lampiran', fail: { nama_asal: 'x.txt', data_base64: Buffer.from('bukan fail sah').toString('base64') } }); assert.equal(r.status, 415); ok('fail bukan PDF/JPEG/PNG: 415');
r = await S.su.post(`/api/posts/${p1}/fail`, { peranan: 'gambar', fail: { nama_asal: 'g.pdf', data_base64: PDF_B64 } }); assert.equal(r.status, 415); ok('PDF sebagai gambar muka: 415');
r = await S.guru.post(`/api/posts/${p1}/fail`, { peranan: 'lampiran', fail: { nama_asal: 'p.pdf', data_base64: PDF_B64 } }); assert.equal(r.status, 403); ok('guru muat naik fail pos: 403');
r = await S.anon.get('/api/public/fail/' + g1); assert.equal(r.status, 404); r = await S.anon.get('/api/public/fail/' + l1); assert.equal(r.status, 404); ok('fail pos draf melalui laluan awam: 404');
r = await S.su.get(`/api/posts/${p1}/fail/${l1}`); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/pdf'); assert.match(r.headers.get('cache-control'), /no-store/); ok('penulis boleh lihat fail draf (no-store)');
r = await S.guru.get(`/api/posts/${p1}/fail/${l1}`); assert.equal(r.status, 403); ok('guru lihat fail draf: 403');
r = await S.su.get('/api/files/' + l1); assert.equal(r.status, 404); ok('fail pos tidak boleh dicapai melalui /api/files');

console.log('Laman: terbit');
r = await S.su.put('/api/posts/' + p1, { status: 'terbit' }); assert.equal(r.status, 200); ok('diterbitkan');
r = await S.anon.get('/api/public/pos?jenis=pengumuman'); assert.equal(r.data.items.length, 1); assert.equal(r.data.items[0].bil_lampiran, 1); assert.match(r.headers.get('cache-control'), /^public/); ok('muncul dalam senarai awam (cache public, 1 lampiran)');
r = await S.anon.get('/api/public/pos/' + slug1); assert.equal(r.status, 200); assert.equal(r.data.lampiran.length, 1); assert.equal(r.data.post.gambar_file_id, g1); assert.ok(!('penulis_user_id' in r.data.post)); ok('butiran awam: lampiran + gambar, tiada id penulis');
r = await S.anon.get('/api/public/fail/' + l1); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/pdf'); assert.match(r.headers.get('cache-control'), /^public/); ok('lampiran pos terbit boleh dimuat turun awam');
r = await S.anon.get('/api/public/fail/' + g1); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png'); ok('gambar muka awam');
r = await S.anon.get('/api/public/fail/00000000-0000-4000-8000-000000000000'); assert.equal(r.status, 404); ok('fail tidak wujud: 404');
r = await S.anon.get('/api/public/pos/../posts'); assert.ok([404, 400].includes(r.status)); ok('slug tidak sah ditolak');

console.log('Laman: slug dan sematan');
r = await S.su.put('/api/posts/' + p1, { tajuk: 'Yuran tahunan 2027 dibuka sekarang' }); assert.equal(r.data.slug, slug1); ok('slug kekal selepas terbit walau tajuk berubah');
r = await S.admin.post('/api/posts', { jenis: 'pengumuman', tajuk: 'Yuran tahunan 2027 dibuka', kandungan: 'Tajuk sama dengan pos lain.', status: 'terbit' }); assert.equal(r.status, 201); assert.equal(r.data.slug, slug1 + '-2'); const p2 = r.data.id; ok('tajuk sama: slug unik ' + r.data.slug);
r = await S.admin.post('/api/posts', { jenis: 'pengumuman', tajuk: 'Notis penting disemat', kandungan: 'Pengumuman ini disematkan.', status: 'terbit', disemat: true, terbit_pada: '2026-01-01T09:00' }); const pPin = r.data.id;
r = await S.anon.get('/api/public/laman'); assert.equal(r.data.pengumuman[0].id, pPin); assert.equal(r.data.pengumuman.length, 3); ok('pengumuman disemat di atas walaupun lebih lama');
r = await S.admin.post('/api/posts', { jenis: 'artikel', tajuk: 'Artikel cuba semat', kandungan: 'Artikel tidak boleh disemat.', kategori: 'Ilmu', disemat: true, status: 'terbit' }); const a0 = r.data.id;
r = await S.admin.get('/api/posts/' + a0); assert.equal(r.data.post.disemat, 0); ok('artikel tidak boleh disemat');

console.log('Laman: berjadual');
r = await S.su.post('/api/posts', { jenis: 'artikel', tajuk: 'Artikel berjadual minggu depan', kandungan: 'Belum patut kelihatan.', kategori: 'Berita', status: 'terbit', terbit_pada: isoDepan }); assert.equal(r.status, 201); const a1 = r.data.id; const slugA1 = r.data.slug;
r = await S.anon.get('/api/public/pos?jenis=artikel'); assert.ok(!r.data.items.some((x) => x.id === a1)); r = await S.anon.get('/api/public/pos/' + slugA1); assert.equal(r.status, 404); ok('pos berjadual belum kelihatan kepada awam');
r = await S.su.get('/api/posts?status=berjadual'); assert.deepEqual(r.data.items.map((x) => x.id), [a1]); ok('penapis status berjadual untuk penulis');
r = await S.su.get('/api/posts?status=draf'); assert.equal(r.data.items.length, 0); r = await S.su.get('/api/posts?jenis=artikel'); assert.equal(r.data.items.length, 2); ok('penapis jenis/status');
r = await S.anon.get('/api/public/pos?jenis=artikel&kategori=Ilmu'); assert.equal(r.data.items.length, 1); r = await S.anon.get('/api/public/pos?jenis=artikel&kategori=Yuran'); assert.equal(r.status, 400); ok('tapis kategori awam');

console.log('Laman: tarik balik, had lampiran, padam');
r = await S.su.put('/api/posts/' + p1, { status: 'draf' }); assert.equal(r.status, 200);
r = await S.anon.get('/api/public/pos/' + slug1); assert.equal(r.status, 404); r = await S.anon.get('/api/public/fail/' + l1); assert.equal(r.status, 404); ok('tarik balik ke draf: pos dan fail tidak lagi awam');
for (let i = 0; i < 4; i++) { r = await S.su.post(`/api/posts/${p1}/fail`, { peranan: 'lampiran', fail: { nama_asal: `l${i}.pdf`, data_base64: PDF_B64 } }); assert.equal(r.status, 201); }
r = await S.su.post(`/api/posts/${p1}/fail`, { peranan: 'lampiran', fail: { nama_asal: 'lebih.pdf', data_base64: PDF_B64 } }); assert.equal(r.status, 409); ok('had 5 lampiran');
r = await S.su.post(`/api/posts/${p1}/fail`, { peranan: 'gambar', fail: { nama_asal: 'baru.png', data_base64: png1x1() } }); assert.equal(r.status, 201);
assert.equal(sql(`SELECT COUNT(*) AS n FROM post_files WHERE post_id = '${p1}' AND peranan = 'gambar'`)[0].n, 1); ok('tukar gambar muka: gambar lama dibuang');
r = await S.su.del(`/api/posts/${p1}/fail/${l1}`); assert.equal(r.status, 200); r = await S.su.del(`/api/posts/${p2}/fail/${l1}`); assert.equal(r.status, 404); ok('buang lampiran (pos lain: 404)');
r = await S.guru.del('/api/posts/' + p1); assert.equal(r.status, 403); ok('guru padam pos: 403');
r = await S.admin.del('/api/posts/' + p1); assert.equal(r.status, 200);
assert.equal(sql(`SELECT COUNT(*) AS n FROM post_files WHERE post_id = '${p1}'`)[0].n, 0); r = await S.admin.get('/api/posts/' + p1); assert.equal(r.status, 404); ok('padam pos: rekod dan fail dibuang');
const au = sql("SELECT tindakan, COUNT(*) AS n FROM audit_log WHERE entiti = 'posts' GROUP BY tindakan").map((x) => x.tindakan).sort();
for (const t of ['CIPTA_POS', 'UBAH_POS', 'PADAM_POS', 'TAMBAH_FAIL_POS', 'BUANG_FAIL_POS']) assert.ok(au.includes(t), t);
ok('audit: cipta, ubah, padam, tambah/buang fail');

console.log('Laman: Ahli sahaja');
r = await S.su.post('/api/posts', { jenis: 'pengumuman', tajuk: 'Khalayak salah', kandungan: 'Kandungan cukup panjang.', khalayak: 'semua' }); assert.equal(r.status, 400); assert.ok(r.data.ralat.khalayak); ok('khalayak tidak sah: 400');
r = await S.su.post('/api/posts', { jenis: 'pengumuman', tajuk: 'RAHSIA mesyuarat agung ahli', kandungan: 'RAHSIA butiran mesyuarat.', status: 'terbit', khalayak: 'ahli', disemat: true }); assert.equal(r.status, 201, JSON.stringify(r.data)); const h1 = r.data.id; const sh = r.data.slug;
r = await S.su.post(`/api/posts/${h1}/fail`, { peranan: 'lampiran', fail: { nama_asal: 'minit.pdf', data_base64: PDF_B64 } }); const fh = r.data.file.id; r = await S.su.post(`/api/posts/${h1}/fail`, { peranan: 'gambar', fail: { nama_asal: 'm.png', data_base64: png1x1() } }); const gh = r.data.file.id;
for (const k of ['anon', 'guru', 'admin']) { // laluan awam sentiasa menapis, walaupun dengan sesi (respons boleh dicache)
  for (const u of ['laman', 'pos?jenis=pengumuman', 'pos?jenis=pengumuman&kategori=Umum']) { r = await S[k].get('/api/public/' + u); assert.equal(r.status, 200); assert.ok(!r.text.includes('RAHSIA') && !r.text.includes(h1), k + u); }
  for (const u of ['pos/' + sh, 'fail/' + fh, 'fail/' + gh]) { r = await S[k].get('/api/public/' + u); assert.equal(r.status, 404, k + u); } }
r = await S.anon.get('/api/public/pos?jenis=pengumuman'); assert.equal(r.data.total, sql("SELECT COUNT(*) AS n FROM posts WHERE jenis='pengumuman' AND status='terbit' AND khalayak='awam'")[0].n); ok('laluan awam: tiada tajuk, bilangan, kandungan, lampiran atau gambar pos ahli');
for (const u of ['laman', 'pos?jenis=pengumuman', 'pos/' + sh, 'fail/' + fh]) { r = await S.anon.get('/api/ahli/' + u); assert.equal(r.status, 401, u); } ok('laluan ahli tanpa sesi: 401');
for (const k of ['guru', 'bendahari', 'ydp', 'su', 'admin']) { r = await S[k].get('/api/ahli/pos?jenis=pengumuman'); assert.equal(r.status, 200); assert.equal(r.data.items[0].id, h1); assert.equal(r.data.items[0].khalayak, 'ahli'); assert.ok(r.data.items.some((x) => x.khalayak === 'awam')); assert.match(r.headers.get('cache-control'), /no-store/); } ok('semua peranan nampak pos ahli dan awam, tidak dicache');
r = await S.guru.get('/api/ahli/laman'); assert.equal(r.data.pengumuman[0].id, h1); r = await S.guru.get('/api/ahli/pos/' + sh); assert.equal(r.status, 200); assert.equal(r.data.lampiran.length, 1); assert.match(r.headers.get('cache-control'), /no-store/); r = await S.guru.get('/api/ahli/fail/' + fh); assert.equal(r.status, 200); assert.match(r.headers.get('cache-control'), /no-store/); ok('ahli baca butiran dan lampiran (no-store)');
r = await S.su.put('/api/posts/' + h1, { status: 'draf' }); assert.equal(r.status, 200); r = await S.guru.get('/api/ahli/pos/' + sh); assert.equal(r.status, 404); r = await S.guru.get('/api/ahli/fail/' + fh); assert.equal(r.status, 404); ok('draf tidak dilihat ahli');
r = await S.su.put('/api/posts/' + h1, { status: 'terbit', tajuk: 'RAHSIA mesyuarat agung ahli' }); r = await S.anon.get('/api/public/pos/' + sh); assert.equal(r.status, 404); ok('ubah tanpa hantar khalayak: kekal ahli sahaja');
r = await S.su.put('/api/posts/' + h1, { khalayak: 'awam' }); r = await S.anon.get('/api/public/pos/' + sh); assert.equal(r.status, 200); assert.match(sql(`SELECT ringkasan AS r FROM audit_log WHERE entiti_id='${h1}' ORDER BY rowid DESC LIMIT 1`)[0].r, /khalayak ahli->awam/); r = await S.su.del('/api/posts/' + h1); assert.equal(r.status, 200); ok('tukar kepada awam: diaudit');

console.log('Laman: maklumat hubungi (Tetapan)');
r = await S.admin.put('/api/settings', { emel_hubungi: 'bukan-emel' }); assert.equal(r.status, 400); ok('emel hubungi tidak sah: 400');
r = await S.su.put('/api/settings', { telefon_hubungi: '06-1234567' }); assert.equal(r.status, 403); ok('SU tidak boleh ubah tetapan');
r = await S.admin.put('/api/settings', { telefon_hubungi: '06-1234567', emel_hubungi: 'urusetia@contoh.my', waktu_operasi: 'Isnin - Khamis', tentang_persatuan: 'Baris satu.\n\nBaris dua.' }); assert.equal(r.status, 200);
r = await S.anon.get('/api/public/laman'); assert.equal(r.data.info.telefon_hubungi, '06-1234567'); assert.equal(r.data.info.emel_hubungi, 'urusetia@contoh.my'); assert.equal(r.data.info.tentang_persatuan, 'Baris satu.\n\nBaris dua.'); ok('maklumat hubungi dan tentang (baris baru kekal) di halaman hadapan');
assert.ok(!('maklumat_bank' in r.data.info) && !('drive_token_enc' in r.data.info)); ok('halaman hadapan tidak dedahkan tetapan lain');

console.log('Laman: gambar header (pautan)');
for (const x of ['http://contoh.my/a.jpg', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'gambar.jpg', 'https://a:b@contoh.my/a.jpg', 'https://contoh.my/a b.jpg', 'https://contoh.my/' + 'a'.repeat(700), Array(7).fill('https://contoh.my/a.jpg').join('\n')]) { r = await S.admin.put('/api/settings', { hero_gambar: x }); assert.equal(r.status, 400, x.slice(0, 40)); }
ok('bukan https, ada kelayakan/ruang, terlalu panjang atau lebih 6 pautan: 400');
r = await S.su.put('/api/settings', { hero_gambar: 'https://contoh.my/a.jpg' }); assert.equal(r.status, 403); ok('SU tidak boleh ubah gambar header');
r = await S.admin.put('/api/settings', { hero_gambar: ' https://contoh.my/a.jpg \r\n\r\nhttps://contoh.my/b.jpg?x=1' }); assert.equal(r.status, 200);
r = await S.anon.get('/api/public/laman'); assert.equal(r.data.info.hero_gambar, 'https://contoh.my/a.jpg\nhttps://contoh.my/b.jpg?x=1'); ok('pautan dikemaskan dan dipapar kepada awam');
r = await S.admin.put('/api/settings', { hero_gambar: '' }); assert.equal(r.status, 200); r = await S.anon.get('/api/public/laman'); assert.equal(r.data.info.hero_gambar, ''); ok('kosong: kembali kepada header biasa');

console.log('Laman: video header');
for (const x of ['../rahsia', 'https://contoh.my/a.mp4', 'a b', 'A', 'a-', 'a_b']) { r = await S.admin.put('/api/settings', { hero_video: x }); assert.equal(r.status, 400, x); } ok('selain nama fail ringkas: 400');
r = await S.su.put('/api/settings', { hero_video: 'masjid-al-azim' }); assert.equal(r.status, 403); ok('SU tidak boleh ubah video header');
r = await S.admin.put('/api/settings', { hero_video: 'masjid-al-azim' }); assert.equal(r.status, 200); r = await S.anon.get('/api/public/laman'); assert.equal(r.data.info.hero_video, 'masjid-al-azim'); ok('video dipilih dan dipapar kepada awam');
{ const { VIDEO_HERO } = await import('../public/js/hero.js'); const { statSync } = await import('node:fs');
  for (const v of VIDEO_HERO) for (const s of ['.mp4', '.jpg', '-telefon.mp4', '-telefon.jpg']) assert.ok(statSync(new URL(`../public/video/${v.id}${s}`, import.meta.url)).size < 25 * 1024 * 1024, v.id + s); ok('setiap video ada empat fail, bawah 25 MiB'); }
r = await S.admin.put('/api/settings', { hero_video: '' }); assert.equal(r.status, 200); r = await S.anon.get('/api/public/laman'); assert.equal(r.data.info.hero_video, ''); ok('kosong: tiada video');

console.log('Laman: halaman SPA');
r = await S.anon.get('/'); assert.equal(r.status, 200); assert.match(r.text, /app\.js/); ok('/ masih menghidang SPA (laman dipapar oleh app.js)');

done('laman');
