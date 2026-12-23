// S-27 Tetapan Sistem (admin): storan Google Drive, maklumat persatuan, resit, bank, notis privasi, token Bayarcash, jenis tuntutan.
import { h, mount, alertBox, busy, toast, badge, field, modal } from '../ui.js';
import { api } from '../api.js';
import { muatGambar, VIDEO_HERO } from '../hero.js';
import { rmText } from './kadar-yuran.js';

const MEDAN = [
  ['nama_persatuan', 'Nama persatuan', { required: true, attrs: { maxlength: 150 } }],
  ['no_pendaftaran', 'No. pendaftaran (ROS)', { attrs: { maxlength: 50 } }],
  ['alamat', 'Alamat', { attrs: { maxlength: 300 } }],
  ['maklumat_bank', 'Maklumat akaun bank (untuk bayaran slip)', { attrs: { maxlength: 300 }, hint: 'Cth: Bank Islam 1234567890 (Persatuan Guru Ta\'amir Masjid & Madrasah Negeri Melaka)' }],
  ['nota_resit', 'Nota kaki resit', { attrs: { maxlength: 300 } }],
  ['telefon_hubungi', 'Telefon untuk dihubungi (laman web)', { attrs: { maxlength: 50 }, hint: 'Dipapar kepada orang awam di halaman hadapan.' }],
  ['emel_hubungi', 'Emel untuk dihubungi (laman web)', { type: 'email', attrs: { maxlength: 120 }, hint: 'Dipapar kepada orang awam. Guna emel rasmi persatuan, bukan emel peribadi.' }],
  ['waktu_operasi', 'Waktu operasi urusetia (laman web)', { attrs: { maxlength: 150, placeholder: 'Cth: Isnin – Khamis, 9.00 pagi – 4.00 petang' } }],
  ['versi_notis_privasi', 'Versi notis privasi', { required: true, attrs: { maxlength: 10 }, hint: 'Tukar nombor versi hanya selepas notis dikemas kini. Semua pengguna perlu bersetuju semula.' }],
  ['bayarcash_token_tamat', 'Tarikh tamat token Bayarcash', { type: 'date', hint: 'Dashboard admin akan beri amaran 30 hari sebelum tarikh ini.' }],
];

export async function renderTetapan(main, ctx) {
  const d = await api('/settings');
  const alert = alertBox();
  const fields = MEDAN.map(([k, label, o]) => { const f = field({ label, name: k, type: o.type || 'text', required: !!o.required, attrs: { ...(o.attrs || {}), value: d.settings[k] || '' }, hint: o.hint }); f.key = k; return f; });
  const sw = (k, label, hint) => { const c = h('input', { type: 'checkbox', id: 'sw-' + k, checked: d.settings[k] !== '0' }); const el = h('label', { class: 'check-row', for: 'sw-' + k }, c, h('span', {}, h('strong', {}, label), h('br'), h('span', { class: 'caption' }, hint))); el.key = k; el.val = () => (c.checked ? '1' : '0'); return el; };
  const addons = [sw('addon_semak_resit', 'Semak resit awam (F-18)', 'Halaman awam untuk pihak ketiga semak kesahihan resit melalui kod.'),
    sw('addon_whatsapp', 'Peringatan WhatsApp (F-19)', 'Butang wa.me pada laporan tunggakan untuk Admin dan Bendahari.')];
  const tentangId = 'f-tentang';
  const tentang = h('div', { class: 'field' }, h('label', { for: tentangId }, 'Tentang persatuan (laman web)'),
    h('textarea', { class: 'input', id: tentangId, rows: 4, maxlength: 2000 }, d.settings.tentang_persatuan || ''),
    h('div', { class: 'caption' }, 'Perenggan ringkas di halaman hadapan. Dipapar kepada orang awam.'));
  tentang.key = 'tentang_persatuan'; tentang.input = tentang.querySelector('textarea');
  fields.push(tentang, medanVideo(d.settings.hero_video), medanGambar(d.settings.hero_gambar));
  const minAnsur = field({ label: 'Bayaran sebahagian minimum (RM)', name: 'min_separa', attrs: { inputmode: 'decimal', value: (Number(d.settings.min_separa_sen || 1000) / 100).toFixed(2) }, hint: 'Jumlah paling rendah ahli boleh bayar setiap kali. Bendahari yang merekod kutipan tidak terikat dengan had ini.' });
  const versiAsal = d.settings.versi_notis_privasi;
  const save = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Simpan tetapan');
  const form = h('form', { class: 'card', novalidate: true }, h('h2', {}, 'Maklumat persatuan'), alert, fields, minAnsur, h('h3', { class: 'mt' }, 'Add-on'), addons, h('div', { class: 'actions' }, save));
  form.addEventListener('submit', (e) => { e.preventDefault(); busy(save, async () => {
    const body = Object.fromEntries([...fields.map((f) => [f.key, f.input.value.trim()]), ...addons.map((a) => [a.key, a.val()])]);
    const m = minAnsur.input.value.trim(); minAnsur.setError('');
    if (!/^\d{1,4}(\.\d{1,2})?$/.test(m)) return minAnsur.setError('Masukkan jumlah dalam RM, cth 10 atau 10.00');
    body.min_separa_sen = String(Math.round(Number(m) * 100));
    if (body.versi_notis_privasi !== versiAsal && !confirm('Tukar versi notis privasi? Semua pengguna perlu bersetuju semula pada log masuk seterusnya.')) return;
    try { await api('/settings', { method: 'PUT', body }); alert.show(''); toast('Tetapan disimpan.'); }
    catch (err) { alert.show(err.message); }
  }); });

  const list = h('div', { class: 'type-list' });
  async function loadTypes() {
    const t = await api('/claim-types?semua=1');
    list.replaceChildren(...t.items.map((x) => h('div', { class: 'type-item card-sub' },
      h('div', {}, h('strong', {}, x.nama), ' ', x.aktif ? null : badge('Tidak aktif'), x.perlu_persetujuan_kesihatan ? badge('Data kesihatan', 'warning') : null,
        h('span', { class: 'caption' }, `Kadar tetap: ${rmText(x.kadar_tetap_sen)} · Had: ${rmText(x.had_maksimum_sen)}`),
        h('span', { class: 'caption' }, `Syarat: ${x.syarat || 'belum ditetapkan'}`),
        h('span', { class: 'caption' }, `Dokumen: ${x.dokumen_diperlukan || 'belum ditetapkan'}`)),
      h('button', { class: 'btn btn-secondary btn-sm', onclick: () => typeModal(x, loadTypes) }, 'Ubah'))));
  }
  const emel = h('section', { class: 'card mt' });
  renderEmel(emel, new URLSearchParams(location.hash.split('?')[1] || ''));
  const drive = h('section', { class: 'card mt' });
  renderDrive(drive, new URLSearchParams(location.hash.split('?')[1] || ''));
  mount(main, h('h1', {}, 'Tetapan Sistem'), drive, emel, form, kadSenarai('cara', 'Cara bayaran', 'Pilihan yang dilihat Bendahari semasa merekod kutipan.'), kadSenarai('kategori', 'Kategori perbelanjaan', 'Ahli nampak nama kategori ini dalam Kewangan Persatuan.'),
    h('section', { class: 'card mt' }, h('div', { class: 'page-head' }, h('h2', {}, 'Jenis tuntutan'), h('button', { class: 'btn btn-primary btn-sm', onclick: () => typeModal(null, loadTypes) }, '+ Jenis baharu')),
      h('p', { class: 'caption' }, 'Jenis yang sudah digunakan tidak boleh dipadam; nyahaktifkan sahaja. Kadar dan syarat ikut keputusan persatuan.'), list));
  loadTypes();
}

/** Video header laman: pilihan daripada fail yang sudah ada dalam sistem (public/video). */
function medanVideo(nilai) {
  const input = h('select', { class: 'input', id: 'f-hero-video' }, h('option', { value: '' }, 'Tiada video'), VIDEO_HERO.map((v) => h('option', { value: v.id }, v.nama)));
  input.value = VIDEO_HERO.some((v) => v.id === nilai) ? nilai : '';
  const el = h('div', { class: 'field' }, h('label', { for: 'f-hero-video' }, 'Video header (laman web)'), input,
    h('div', { class: 'caption' }, 'Main tanpa bunyi dan berulang. Jika video dipilih, gambar header di bawah tidak dipapar.'));
  el.key = 'hero_video'; el.input = input;
  return el;
}

/** Pautan gambar header laman (satu sebaris) dengan pratonton supaya pautan yang tidak berfungsi dikesan sebelum disimpan. */
function medanGambar(nilai) {
  const input = h('textarea', { class: 'input', id: 'f-hero', rows: 4, maxlength: 4000, spellcheck: 'false', placeholder: 'https://contoh.com/gambar-1.jpg\nhttps://contoh.com/gambar-2.jpg' }, nilai || '');
  const pratonton = h('div', { class: 'hero-pratonton', 'aria-live': 'polite' });
  const el = h('div', { class: 'field' }, h('label', { for: 'f-hero' }, 'Gambar header (laman web)'), input,
    h('div', { class: 'caption' }, 'Satu pautan sebaris, maksimum 6. Lebih daripada satu akan bertukar sendiri dari kanan ke kiri. Guna pautan terus ke fail gambar (https), melintang sekitar 1920 x 700, bawah 300 KB. Kosongkan untuk header hijau biasa.'), pratonton);
  let giliran = 0; let t = null;
  function lukis() {
    const g = ++giliran;
    const urls = input.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 6);
    pratonton.replaceChildren(...urls.map((u, i) => {
      const kotak = h('div', { class: 'hero-pra' }, h('span', { class: 'caption' }, 'Memuatkan...'));
      const gagal = (m) => { kotak.classList.add('gagal'); kotak.replaceChildren(h('span', {}, `Gambar ${i + 1}: ${m}`)); };
      if (!/^https:\/\//i.test(u)) gagal('mesti bermula dengan https://');
      else muatGambar(u).then((img) => { if (g !== giliran) return; if (!img) return gagal('tidak dapat dibuka'); img.alt = `Gambar ${i + 1}`; kotak.replaceChildren(img); });
      return kotak;
    }));
  }
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(lukis, 500); });
  lukis();
  el.key = 'hero_gambar'; el.input = input;
  return el;
}

/** Senarai ringkas (cara bayaran, kategori belanja): tambah dan hidup/matikan. Tiada padam kerana rekod lama merujuknya. */
function kadSenarai(jenis, tajuk, nota) {
  const list = h('div', { class: 'chip-list' }); const alert = alertBox();
  const nama = h('input', { class: 'input', maxlength: 40, placeholder: 'Nama baharu', 'aria-label': `${tajuk}: nama baharu` });
  const add = h('button', { class: 'btn btn-secondary', type: 'submit' }, 'Tambah');
  async function load() {
    const d = await api('/senarai');
    list.replaceChildren(...d[jenis].map((x) => { const b = h('button', { class: 'btn btn-ghost btn-sm' }, x.aktif ? 'Matikan' : 'Aktifkan');
      b.addEventListener('click', () => busy(b, async () => { try { await api('/senarai/' + jenis, { method: 'POST', body: { id: x.id, aktif: !x.aktif } }); await load(); } catch (e) { alert.show(e.message); } }));
      return h('div', { class: 'type-item card-sub' }, h('div', {}, h('strong', {}, x.nama), ' ', x.aktif ? null : badge('Tidak aktif')), b); }));
  }
  const f = h('form', { class: 'toolbar mt', novalidate: true }, nama, add);
  f.addEventListener('submit', (e) => { e.preventDefault(); busy(add, async () => { alert.show(''); try { await api('/senarai/' + jenis, { method: 'POST', body: { nama: nama.value } }); nama.value = ''; await load(); } catch (err) { alert.show(err.message); } }); });
  load().catch((e) => alert.show(e.message));
  return h('section', { class: 'card mt' }, h('h2', {}, tajuk), h('p', { class: 'caption' }, nota), alert, list, f);
}

function typeModal(x, done) {
  const alert = alertBox();
  const rm = (sen) => (sen == null ? '' : (sen / 100).toFixed(2));
  const nama = field({ label: 'Nama', name: 'tn', required: true, attrs: { maxlength: 80, value: x ? x.nama : '' } });
  const kadar = field({ label: 'Kadar tetap (RM, pilihan)', name: 'tk', type: 'number', attrs: { min: 0, step: '0.01', value: x ? rm(x.kadar_tetap_sen) : '' } });
  const had = field({ label: 'Had maksimum (RM, pilihan)', name: 'th', type: 'number', attrs: { min: 0, step: '0.01', value: x ? rm(x.had_maksimum_sen) : '' } });
  const syarat = h('textarea', { class: 'input', id: 'ts', rows: 3, maxlength: 2000 }, x ? x.syarat || '' : '');
  const dok = h('textarea', { class: 'input', id: 'td', rows: 2, maxlength: 1000 }, x ? x.dokumen_diperlukan || '' : '');
  const kes = h('input', { type: 'checkbox', id: 'tkes', checked: !!(x && x.perlu_persetujuan_kesihatan) });
  const aktif = h('input', { type: 'checkbox', id: 'takt', checked: !x || !!x.aktif });
  modal({ title: x ? `Ubah: ${x.nama}` : 'Jenis tuntutan baharu', body: h('div', {}, alert, nama, kadar, had,
    h('div', { class: 'field' }, h('label', { for: 'ts' }, 'Syarat'), syarat), h('div', { class: 'field' }, h('label', { for: 'td' }, 'Dokumen diperlukan'), dok),
    h('label', { class: 'check-row', for: 'tkes' }, kes, h('span', {}, 'Melibatkan data kesihatan (perlu persetujuan tambahan)')),
    h('label', { class: 'check-row', for: 'takt' }, aktif, h('span', {}, 'Aktif (boleh dipilih guru)'))), actions: [
    { label: 'Batal', onClick: (close) => close() },
    { label: 'Simpan', class: 'btn-primary', onClick: (close, btn) => busy(btn, async () => {
      const body = { nama: nama.input.value, kadar_tetap: kadar.input.value, had_maksimum: had.input.value, syarat: syarat.value, dokumen_diperlukan: dok.value, perlu_persetujuan_kesihatan: kes.checked, aktif: aktif.checked };
      try { await api(x ? '/claim-types/' + x.id : '/claim-types', { method: x ? 'PUT' : 'POST', body }); close(); toast('Jenis tuntutan disimpan.'); done(); }
      catch (e) { alert.show(e.message); }
    }) },
  ] });
}

// Storan fail: sambung akaun Google persatuan ke Google Drive (OAuth). Token tidak pernah sampai ke pelayar.
async function renderDrive(box, params) {
  const alert = alertBox();
  const hasil = params ? params.get('drive') : null;
  if (hasil) {
    if (hasil === 'ok') alert.show('Google Drive berjaya disambung.', 'success');
    else alert.show(params.get('sebab') || 'Sambungan Google Drive gagal. Cuba lagi.');
    history.replaceState(null, '', '#/tetapan');
  }
  let st;
  try { st = await api('/drive/status'); } catch (e) { mount(box, h('h2', {}, 'Storan fail (Google Drive)'), h('p', { class: 'caption' }, e.message)); return; }
  const sambung = h('button', { class: 'btn btn-primary btn-sm' }, st.sumber === 'aplikasi' ? 'Sambung semula' : 'Sambung Google Drive');
  sambung.onclick = () => busy(sambung, async () => {
    try { const r = await api('/drive/sambung', { method: 'POST', body: {} }); location.href = r.url; }
    catch (e) { alert.show(e.message); }
  });
  const uji = h('button', { class: 'btn btn-secondary btn-sm' }, 'Uji sambungan');
  uji.onclick = () => busy(uji, async () => {
    try { const r = await api('/drive/status?uji=1'); r.uji === 'ok' ? alert.show('Sambungan OK. Folder "e-Takmir Melaka" tersedia.', 'success') : alert.show(r.uji || 'Belum disambung.'); }
    catch (e) { alert.show(e.message); }
  });
  const putus = h('button', { class: 'btn btn-secondary btn-sm' }, 'Putuskan');
  putus.onclick = () => {
    if (!confirm('Putuskan Google Drive? Muat naik dan paparan gambar, slip dan lampiran akan berhenti sehingga disambung semula. Fail di Drive tidak dipadam.')) return;
    busy(putus, async () => {
      try { await api('/drive/putus', { method: 'POST', body: { sahkan: true } }); toast('Google Drive diputuskan.'); box.replaceChildren(); renderDrive(box); }
      catch (e) { alert.show(e.message); }
    });
  };
  const status = !st.disediakan ? badge('Belum dikonfigurasi', 'warning')
    : st.tersambung ? badge(st.sumber === 'aplikasi' ? 'Tersambung' : 'Tersambung (secret)', 'success') : badge('Belum disambung', 'warning');
  mount(box,
    h('div', { class: 'page-head' }, h('h2', {}, 'Storan fail (Google Drive)'), status),
    alert,
    st.akaun ? h('p', {}, 'Akaun: ', h('strong', {}, st.akaun)) : null,
    !st.disediakan
      ? h('p', { class: 'caption' }, 'Secret DRIVE_CLIENT_SECRET belum ditetapkan di Cloudflare. Rujuk panduan pemasangan (DEPLOY.md, Bahagian D).')
      : h('p', { class: 'caption' }, 'Gambar, slip dan lampiran disimpan dalam folder "e-Takmir Melaka" di Google Drive akaun ini. Guna akaun Google RASMI persatuan, bukan akaun peribadi. Selepas ada fail, akaun tidak boleh ditukar kerana fail lama hanya boleh dibaca oleh akaun yang menyimpannya.'),
    st.disediakan ? h('p', { class: 'caption' }, 'Redirect URI untuk Google Cloud Console: ', h('code', { style: 'word-break: break-all' }, st.redirect_uri)) : null,
    st.disediakan ? h('div', { class: 'actions' }, sambung, st.tersambung ? uji : null, st.sumber === 'aplikasi' ? putus : null) : null);
}

// Emel: status penyedia, sambungan Gmail, liputan emel guru, emel ujian. Kunci API dan token tidak pernah dipaparkan.
async function renderEmel(box, params) {
  const alert = alertBox();
  const hasil = params ? params.get('gmail') : null;
  if (hasil) {
    if (hasil === 'ok') alert.show('Gmail berjaya disambung. Hantar emel ujian untuk pastikan ia berfungsi.', 'success');
    else alert.show(params.get('sebab') || 'Sambungan Gmail gagal. Cuba lagi.');
    history.replaceState(null, '', '#/tetapan');
  }
  let st;
  try { st = await api('/admin/emel'); } catch (e) { mount(box, h('h2', {}, 'Emel'), h('p', { class: 'caption' }, e.message)); return; }
  const g = st.gmail || {};
  const kepada = h('input', { class: 'input', type: 'email', placeholder: 'Emel untuk ujian', 'aria-label': 'Emel untuk ujian', maxlength: 250 });
  const uji = h('button', { class: 'btn btn-secondary btn-sm' }, 'Hantar emel ujian');
  uji.onclick = () => busy(uji, async () => {
    try { await api('/admin/emel-uji', { method: 'POST', body: { kepada: kepada.value } }); alert.show('Emel ujian dihantar. Semak peti masuk dan folder spam.', 'success'); }
    catch (e) { alert.show(e.message); }
  });
  const sambung = h('button', { class: 'btn btn-primary btn-sm' }, g.tersambung ? 'Sambung semula Gmail' : 'Sambung Gmail');
  sambung.onclick = () => busy(sambung, async () => {
    try { const r = await api('/gmail/sambung', { method: 'POST', body: {} }); location.href = r.url; }
    catch (e) { alert.show(e.message); }
  });
  const putus = h('button', { class: 'btn btn-secondary btn-sm' }, 'Putuskan Gmail');
  putus.onclick = () => {
    if (!confirm('Putuskan Gmail? Emel jemputan dan lupa kata laluan akan berhenti sehingga disambung semula.')) return;
    busy(putus, async () => {
      try { await api('/gmail/putus', { method: 'POST', body: { sahkan: true } }); toast('Gmail diputuskan.'); box.replaceChildren(); renderEmel(box); }
      catch (e) { alert.show(e.message); }
    });
  };
  const lain = st.sedia && st.penyedia !== 'gmail';
  mount(box,
    h('div', { class: 'page-head' }, h('h2', {}, 'Emel (jemputan dan lupa kata laluan)'), st.sedia ? badge(`Aktif (${st.penyedia})`, 'success') : badge('Belum disambung', 'warning')),
    alert,
    st.sedia && st.akaun ? h('p', {}, 'Dihantar dari akaun: ', h('strong', {}, st.akaun)) : null,
    st.sedia
      ? h('p', { class: 'caption' }, `Guru aktif yang ada emel dalam rekod: ${st.ada_emel} daripada ${st.jumlah}. Sudah dijemput: ${st.dijemput}. Guru tanpa emel masih boleh diaktifkan dengan kod WhatsApp.`)
      : h('p', { class: 'caption' }, 'Sambung akaun Gmail persatuan untuk menghantar emel jemputan dan lupa kata laluan. Selagi belum, guru diaktifkan dengan kod aktivasi WhatsApp dan pautan "Lupa kata laluan" disembunyikan.'),
    !g.disediakan ? h('p', { class: 'caption' }, 'Secret DRIVE_CLIENT_SECRET dan GOOGLE_CLIENT_ID belum ditetapkan di Cloudflare (DEPLOY.md, Bahagian D).')
      : lain ? h('p', { class: 'caption' }, `Penyedia ${st.penyedia} ditetapkan melalui secret EMAIL_PROVIDER, jadi Gmail tidak digunakan. Buang secret itu untuk guna Gmail.`)
      : h('div', {},
        h('p', { class: 'caption' }, 'Guna akaun Gmail/Google RASMI persatuan. Pastikan alamat ini didaftarkan di Google Cloud Console (Authorized redirect URI): ', h('code', { style: 'word-break: break-all' }, st.redirect_uri)),
        h('div', { class: 'actions' }, sambung, g.tersambung ? putus : null)),
    st.sedia ? h('div', { class: 'toolbar mt' }, kepada, uji) : null);
}
