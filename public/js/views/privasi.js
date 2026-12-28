// S-03 Notis Privasi & Persetujuan (F-16). DRAF: teks perlu disemak dan diluluskan persatuan.
import { h, alertBox, busy } from '../ui.js';
import { api } from '../api.js';

const SEKSYEN = [
  ['Data yang dikumpul', 'Nama, No. Kad Pengenalan, daerah, gambar, nombor telefon, email, alamat rumah, sekolah, jawatan, maklumat waris (jika diisi), rekod yuran dan bayaran, slip bayaran, tuntutan beserta lampiran, dan aduan.'],
  ['Tujuan', 'Mengenal pasti ahli, mengurus keahlian dan kutipan yuran, menjana resit, memproses tuntutan kebajikan, merekod aduan, surat-menyurat rasmi, urusan kebajikan ahli, dan menyediakan laporan kepada jawatankuasa persatuan.'],
  ['Siapa boleh melihat', 'Data anda hanya dilihat oleh pegawai persatuan yang berkaitan mengikut tugas (Admin, YDP, Setiausaha, Bendahari). No. IC dipaparkan bertopeng kepada pihak lain. Alamat rumah hanya dilihat oleh anda, Admin dan Setiausaha. Slip bayaran hanya dilihat oleh anda dan Bendahari. Aduan hanya dilihat oleh YDP, Setiausaha dan Admin.'],
  ['Data kesihatan', 'Lampiran tuntutan seperti surat hospital ialah data sensitif. Persetujuan berasingan akan diminta semasa anda menghantar tuntutan berkaitan.'],
  ['Pemprosesan di luar Malaysia', 'Sistem ini menggunakan perkhidmatan Cloudflare (pelayan dan pangkalan data) dan Google (storan fail dan log masuk Google). Data mungkin diproses di pusat data di luar Malaysia.'],
  ['Tempoh simpanan', 'Rekod kewangan disimpan sekurang-kurangnya 10 tahun selepas keahlian tamat. Lampiran tuntutan dan aduan diarkib atau dipadam selepas kes selesai mengikut dasar persatuan.'],
  ['Hak anda', 'Anda boleh menyemak dan meminta pembetulan data anda melalui profil atau dengan menghubungi Setiausaha persatuan. Sebarang pertanyaan atau aduan berkaitan data peribadi boleh diajukan kepada pegawai yang dilantik oleh persatuan.'],
  ['Keselamatan', 'Akses dikawal mengikut peranan, kata laluan disimpan dalam bentuk hash, dan setiap tindakan penting direkod dalam log audit.'],
];

export function renderPrivasi(root, ctx) {
  const user = ctx.state.user;
  const chk = h('input', { type: 'checkbox', id: 'setuju' });
  const alert = alertBox();
  const btn = h('button', { class: 'btn btn-primary btn-main', type: 'button', disabled: true }, 'Terima dan Teruskan');
  chk.addEventListener('change', () => { btn.disabled = !chk.checked; });
  btn.addEventListener('click', () => busy(btn, async () => {
    try {
      const r = await api('/consent', { method: 'POST', body: { setuju: true, versi: user.versi_notis } });
      ctx.state.user = r.user;
      ctx.go('');
    } catch (err) { alert.show(err.message); }
  }));

  root.append(h('main', { class: 'center-page' }, h('div', { class: 'card wide-card' },
    h('h1', {}, 'Notis Privasi'),
    h('p', { class: 'caption' }, `Versi ${user.versi_notis} · Persatuan Guru Ta'amir Masjid & Madrasah Negeri Melaka (PERTAMA)`),
    h('p', {}, 'Sebelum menggunakan e-Takmir Melaka, sila baca bagaimana data peribadi anda dikendalikan mengikut Akta Perlindungan Data Peribadi 2010.'),
    h('div', { class: 'notice' }, SEKSYEN.map(([t, p]) => h('section', {}, h('h3', {}, t), h('p', {}, p)))),
    alert,
    h('label', { class: 'check-row', for: 'setuju' }, chk, h('span', {}, 'Saya telah membaca notis ini dan bersetuju data saya diproses untuk tujuan di atas.')),
    h('div', { class: 'row-actions' }, btn, h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.logout() }, 'Tidak setuju, log keluar')),
  )));
}
