// Kewangan Persatuan: semua ahli nampak laporan agregat yang diterbitkan; Bendahari semak draf dan terbit.
import { h, mount, alertBox, busy, toast, fmtDate, modal } from '../ui.js';
import { api } from '../api.js';
import { cartaLajur, barMendatar, jadualAngka } from '../carta.js';
import { rmText } from './kadar-yuran.js';

const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const tanda = (sen) => (sen < 0 ? '-' + rmText(-sen) : rmText(sen));
const stat = (l, v) => h('div', { class: 'card stat' }, h('div', { class: 'stat-label' }, l), h('div', { class: 'stat-value num' }, v));
const kutipanCarta = (d) => cartaLajur({ label: BULAN, nilai: d.kutipan_bulanan, teks: rmText, tajuk: `Kutipan yuran bulanan ${d.tahun}` });

function laporan(d) {
  const s = d.status_ahli;
  return [
    h('div', { class: 'cards' }, stat('Kutipan yuran', rmText(d.jumlah_kutipan)), stat('Perbelanjaan', rmText(d.jumlah_belanja)), stat('Beza (kutipan tolak belanja)', tanda(d.beza))),
    h('p', { class: 'caption mt' }, `Angka bagi ${d.tahun} sehingga ${fmtDate(d.sehingga)}. Beza bukan baki bank: ia tidak termasuk baki tahun sebelumnya atau pendapatan lain.`),
    h('div', { class: 'dua-lajur' },
      h('section', { class: 'card' }, h('h2', {}, 'Kutipan yuran ikut bulan'), d.jumlah_kutipan ? kutipanCarta(d) : h('p', { class: 'muted' }, 'Tiada kutipan bertarikh pada tahun ini.'),
        d.pembukaan_sen ? h('p', { class: 'caption' }, `Tidak termasuk ${rmText(d.pembukaan_sen)} rekod lama bagi yuran ${d.tahun} yang tiada tarikh bayar.`) : null,
        d.jumlah_kutipan ? jadualAngka(['Bulan', 'Kutipan'], d.kutipan_bulanan.map((v, i) => [BULAN[i], rmText(v)])) : null),
      h('section', { class: 'card' }, h('h2', {}, 'Ke mana duit digunakan'), d.belanja.length ? barMendatar(d.belanja, rmText) : h('p', { class: 'muted' }, 'Tiada perbelanjaan direkod.'))),
    s ? h('section', { class: 'card mt' }, h('h2', {}, `Status yuran ahli ${d.tahun}`), barStatus(s)) : null,
  ];
}
function barStatus(s) {
  const k = [['jelas', '✓ Jelas'], ['sebahagian', '½ Bayar sebahagian'], ['belum', '✗ Belum bayar']];
  return [h('div', { class: 'bar-status', 'aria-hidden': 'true' }, k.filter(([x]) => s[x] > 0).map(([x, l]) => { const i = h('i', { class: 'st-' + x, title: `${l}: ${s[x]}%` }); i.style.width = s[x] + '%'; return i; })),
    h('div', { class: 'kunci' }, k.map(([x, l]) => h('span', {}, h('i', { class: 'st-' + x }), `${l}: ${s[x]}%`)))];
}

/** Kad ringkas untuk dashboard semua ahli. Senyap jika belum ada laporan. */
export async function ringkasKewangan(box) {
  try {
    const d = (await api('/kewangan')).items[0];
    if (!d) return;
    box.replaceChildren(h('section', { class: 'card mt' }, h('div', { class: 'page-head' }, h('h2', {}, `Kewangan persatuan ${d.tahun}`), h('a', { href: '#/kewangan' }, 'Lihat penuh')),
      h('p', { class: 'caption' }, `Kutipan ${rmText(d.jumlah_kutipan)} · Perbelanjaan ${rmText(d.jumlah_belanja)} · sehingga ${fmtDate(d.sehingga)}`), d.jumlah_kutipan ? kutipanCarta(d) : null));
  } catch { /* dashboard tetap dipapar */ }
}

export async function renderKewangan(main) {
  const d = await api('/kewangan');
  const Y = new Date(Date.now() + 8 * 3600e3).getUTCFullYear();
  const alert = alertBox(); const isi = h('div');
  const pilih = h('select', { class: 'input', 'aria-label': 'Tahun' });
  const tarik = h('button', { class: 'btn btn-ghost' }, 'Tarik balik');
  const paparan = (i) => { const x = d.items[i]; isi.replaceChildren(); mount(isi, x.catatan ? h('div', { class: 'alert alert-info' }, x.catatan) : null, laporan(x), h('p', { class: 'caption mt' }, `Diterbitkan oleh Bendahari pada ${fmtDate(x.diterbit_pada, true)}.`)); };
  pilih.append(...d.items.map((x, i) => h('option', { value: i }, x.tahun)));
  pilih.addEventListener('change', () => paparan(Number(pilih.value)));
  tarik.addEventListener('click', () => { const x = d.items[Number(pilih.value)]; modal({ title: `Tarik balik laporan ${x.tahun}?`, body: h('p', {}, 'Ahli tidak akan nampak laporan tahun ini sehingga anda menerbitkannya semula.'), actions: [{ label: 'Batal', onClick: (c) => c() },
    { label: 'Tarik balik', class: 'btn-danger', onClick: (c, b) => busy(b, async () => { try { await api('/kewangan/' + x.tahun, { method: 'DELETE', body: {} }); c(); toast('Laporan ditarik balik.'); main.replaceChildren(); renderKewangan(main); } catch (e) { toast(e.message, 'error'); } }) }] }); });

  async function draf(tahun) {
    alert.show('');
    try {
      const r = await api(`/kewangan/${tahun}/draf`);
      const cat = h('textarea', { class: 'input', id: 'cat-kew', rows: 2, maxlength: 400 });
      const terbit = h('button', { class: 'btn btn-primary btn-main' }, `Terbitkan ${tahun} kepada ahli`);
      terbit.addEventListener('click', () => busy(terbit, async () => { try { await api('/kewangan/' + tahun, { method: 'POST', body: { catatan: cat.value, jumlah_kutipan: r.data.jumlah_kutipan, jumlah_belanja: r.data.jumlah_belanja } }); toast(`Laporan ${tahun} diterbitkan.`); main.replaceChildren(); renderKewangan(main); } catch (e) { alert.show(e.message); } }));
      isi.replaceChildren(); mount(isi, h('div', { class: 'alert alert-info' }, `Draf ${tahun}. Ahli belum nampak angka ini.`), r.nota.map((n) => h('p', { class: 'caption' }, n)), laporan(r.data),
        d.boleh_terbit ? h('section', { class: 'card mt' }, h('div', { class: 'field' }, h('label', { for: 'cat-kew' }, 'Catatan kepada ahli (pilihan)'), cat), terbit) : null);
    } catch (e) { alert.show(e.message); }
  }
  const thn = h('select', { class: 'input', 'aria-label': 'Tahun draf' }, Array.from({ length: Y - 2019 }, (_, i) => h('option', { value: Y - i }, Y - i)));
  const bDraf = h('button', { class: 'btn btn-secondary' }, 'Semak draf'); bDraf.addEventListener('click', () => busy(bDraf, () => draf(thn.value)));
  mount(main, h('h1', {}, 'Kewangan Persatuan'), h('p', { class: 'muted' }, 'Ringkasan kutipan yuran dan perbelanjaan. Tiada nama ahli dipaparkan.'), alert,
    d.items.length ? h('div', { class: 'toolbar' }, pilih, d.boleh_terbit ? tarik : null) : null,
    d.boleh_draf ? h('section', { class: 'card', style: 'margin-bottom:16px' }, h('h2', {}, 'Draf laporan'), h('p', { class: 'caption' }, d.boleh_terbit ? 'Semak angka terkini, kemudian terbitkan. Angka yang ahli nampak tidak berubah sehingga anda terbit semula.' : 'Semakan sahaja. Bendahari yang menerbitkan.'), h('div', { class: 'toolbar', style: 'margin:0' }, thn, bDraf)) : null,
    isi);
  if (d.items.length) paparan(0); else isi.append(h('p', { class: 'muted' }, 'Belum ada laporan diterbitkan.'));
}
