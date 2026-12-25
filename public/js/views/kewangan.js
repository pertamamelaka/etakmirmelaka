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
const STATUS = [['jelas', '✓ Jelas'], ['sebahagian', '½ Bayar sebahagian'], ['belum', '✗ Belum bayar']];
const jalur = (s) => h('div', { class: 'bar-status', 'aria-hidden': 'true' }, STATUS.filter(([x]) => s[x] > 0).map(([x, l]) => { const i = h('i', { class: 'st-' + x, title: `${l}: ${s[x]}%` }); i.style.width = s[x] + '%'; return i; }));
const kunci = (s) => h('div', { class: 'kunci' }, STATUS.map(([x, l]) => h('span', {}, h('i', { class: 'st-' + x }), s ? `${l}: ${s[x]}%` : l)));
const barStatus = (s) => [jalur(s), kunci(s)];

/** [2020, 2021, 2022, 2025] -> "2020 hingga 2022, 2025" */
export function namaTahun(tahun) {
  const kump = [];
  for (const y of tahun) { const k = kump.at(-1); if (k && k[1] === y - 1) k[1] = y; else kump.push([y, y]); }
  return kump.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a} hingga ${b}`)).join(', ');
}

/** Carta gabungan beberapa tahun. items: [{ tahun, yuran_tahun_sen, jumlah_belanja, status_ahli }] ikut turutan tahun. */
function gabungan(items) {
  // Laporan yang diterbitkan sebelum carta gabungan wujud tiada angka ikut tahun yuran.
  const lama = items.filter((x) => x.yuran_tahun_sen === undefined).map((x) => x.tahun);
  const d = items.filter((x) => x.yuran_tahun_sen !== undefined);
  const nota = lama.length ? h('div', { class: 'alert alert-info' }, `Laporan ${namaTahun(lama)} perlu diterbitkan semula oleh Bendahari sebelum masuk ke carta gabungan.`) : null;
  if (!d.length) return [nota];
  const label = d.map((x) => String(x.tahun)); const nama = namaTahun(d.map((x) => x.tahun));
  const yuran = d.map((x) => x.yuran_tahun_sen); const belanja = d.map((x) => x.jumlah_belanja);
  const jum = (a) => a.reduce((x, v) => x + v, 0);
  const carta = (tajuk, nilai, kosong) => h('section', { class: 'card' }, h('h2', {}, tajuk), jum(nilai) ? cartaLajur({ label, nilai, teks: rmText, tajuk: `${tajuk}, ${nama}`, labelPenuh: true }) : h('p', { class: 'muted' }, kosong));
  const st = d.filter((x) => x.status_ahli);
  return [
    nota,
    h('div', { class: 'cards' }, stat(`Kutipan yuran ${nama}`, rmText(jum(yuran))), stat(`Perbelanjaan ${nama}`, rmText(jum(belanja)))),
    h('p', { class: 'caption mt' }, 'Kutipan di sini dikira ikut tahun yuran, tidak kira bila dibayar. Laporan setahun pula dikira ikut tarikh bayar, jadi angkanya boleh berbeza.'),
    h('div', { class: 'dua-lajur' }, carta('Kutipan ikut tahun yuran', yuran, 'Tiada kutipan bagi tahun yang dipilih.'), carta('Perbelanjaan ikut tahun', belanja, 'Tiada perbelanjaan direkod bagi tahun yang dipilih.')),
    st.length ? h('section', { class: 'card mt' }, h('h2', {}, 'Status yuran ahli ikut tahun'), h('div', { class: 'status-tahun' }, st.map((x) => h('div', {}, h('span', {}, x.tahun), jalur(x.status_ahli), h('span', { class: 'num' }, `${x.status_ahli.jelas}% jelas`)))), kunci()) : null,
    h('section', { class: 'mt' }, jadualAngka(['Tahun', 'Kutipan yuran', 'Perbelanjaan', 'Jelas', 'Sebahagian', 'Belum bayar'], d.map((x) => [x.tahun, rmText(x.yuran_tahun_sen), rmText(x.jumlah_belanja), ...['jelas', 'sebahagian', 'belum'].map((k) => (x.status_ahli ? x.status_ahli[k] + '%' : '-'))]))),
  ];
}

/** Butang pilih tahun: "Semua tahun" atau mana-mana gabungan tahun. padaPilih(tahun terpilih, ikut turutan). */
function pilihTahun(tahun, mula, padaPilih) {
  let set = new Set(mula);
  const kotak = h('div', { class: 'chip-row', role: 'group', 'aria-label': 'Pilih tahun' });
  const semua = () => set.size === tahun.length;
  const butang = tahun.map((y) => h('button', { type: 'button', class: 'chip-btn', onclick: () => {
    // Daripada "Semua tahun", klik pertama memilih tahun itu sahaja; klik seterusnya menambah atau membuang.
    if (semua()) set = new Set([y]); else if (set.has(y)) set.delete(y); else set.add(y);
    if (!set.size) set = new Set(tahun);
    lukis();
  } }, y));
  const bSemua = h('button', { type: 'button', class: 'chip-btn', onclick: () => { set = new Set(tahun); lukis(); } }, 'Semua tahun');
  const tanda = (b, on) => { b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); };
  function lukis() { tanda(bSemua, semua()); butang.forEach((b, i) => tanda(b, !semua() && set.has(tahun[i]))); padaPilih(tahun.filter((y) => set.has(y))); }
  if (tahun.length > 1) kotak.append(bSemua, ...butang);
  lukis();
  return kotak;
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
  const muatSemula = () => { main.replaceChildren(); return renderKewangan(main); };
  const terbit = d.items.slice().sort((a, b) => a.tahun - b.tahun);

  const bTarik = (x) => h('button', { class: 'btn btn-ghost', onclick: () => modal({ title: `Tarik balik laporan ${x.tahun}?`, body: h('p', {}, 'Ahli tidak akan nampak laporan tahun ini sehingga anda menerbitkannya semula.'), actions: [{ label: 'Batal', onClick: (c) => c() },
    { label: 'Tarik balik', class: 'btn-danger', onClick: (c, b) => busy(b, async () => { try { await api('/kewangan/' + x.tahun, { method: 'DELETE', body: {} }); c(); toast('Laporan ditarik balik.'); muatSemula(); } catch (e) { toast(e.message, 'error'); } }) }] }) }, `Tarik balik ${x.tahun}`);

  /** Laporan yang diterbitkan: satu tahun = laporan penuh, lebih daripada satu = carta gabungan. */
  function paparTerbit() {
    if (!terbit.length) { isi.replaceChildren(h('p', { class: 'muted' }, 'Belum ada laporan diterbitkan.')); return; }
    const kandungan = h('div');
    const pilih = pilihTahun(terbit.map((x) => x.tahun), terbit.map((x) => x.tahun), (thn) => {
      const x = terbit.filter((i) => thn.includes(i.tahun));
      kandungan.replaceChildren();
      if (x.length > 1) mount(kandungan, gabungan(x));
      else mount(kandungan, x[0].catatan ? h('div', { class: 'alert alert-info' }, x[0].catatan) : null, laporan(x[0]), h('p', { class: 'caption mt' }, `Diterbitkan oleh Bendahari pada ${fmtDate(x[0].diterbit_pada, true)}.`), d.boleh_terbit ? h('div', { class: 'actions mt' }, bTarik(x[0])) : null);
    });
    isi.replaceChildren(pilih, kandungan);
  }

  async function drafSetahun(tahun, kandungan, masih) {
    const r = await api(`/kewangan/${tahun}/draf`);
    if (!masih()) return; // pilihan sudah berubah semasa menunggu
    const cat = h('textarea', { class: 'input', id: 'cat-kew', rows: 2, maxlength: 400 });
    const bTerbit = h('button', { class: 'btn btn-primary btn-main' }, `Terbitkan ${tahun} kepada ahli`);
    bTerbit.addEventListener('click', () => busy(bTerbit, async () => { try { await api('/kewangan/' + tahun, { method: 'POST', body: { catatan: cat.value, jumlah_kutipan: r.data.jumlah_kutipan, jumlah_belanja: r.data.jumlah_belanja, yuran_tahun_sen: r.data.yuran_tahun_sen } }); toast(`Laporan ${tahun} diterbitkan.`); muatSemula(); } catch (e) { alert.show(e.message); } }));
    kandungan.replaceChildren();
    mount(kandungan, r.nota.map((n) => h('p', { class: 'caption' }, n)), laporan(r.data),
      d.boleh_terbit ? h('section', { class: 'card mt' }, h('div', { class: 'field' }, h('label', { for: 'cat-kew' }, 'Catatan kepada ahli (pilihan)'), cat), bTerbit) : null);
  }

  /** Draf (angka terkini). mula: tahun yang dipilih dahulu; kosong = semua tahun. */
  async function paparDraf(mula) {
    alert.show('');
    try {
      const { items } = await api('/kewangan/draf');
      const semua = items.map((x) => x.tahun); const kandungan = h('div'); const info = h('div', { class: 'alert alert-info' });
      let giliran = 0;
      const pilih = pilihTahun(semua, mula ? [mula] : semua, (thn) => {
        const g = ++giliran; alert.show('');
        info.textContent = `Draf ${namaTahun(thn)}. Ini angka terkini. Ahli hanya nampak angka yang sudah diterbitkan.${thn.length > 1 && d.boleh_terbit ? ' Untuk terbit, pilih satu tahun sahaja.' : ''}`;
        if (thn.length > 1) { kandungan.replaceChildren(); mount(kandungan, gabungan(items.filter((x) => thn.includes(x.tahun)))); return; }
        kandungan.replaceChildren(h('p', { class: 'muted' }, 'Memuatkan...'));
        drafSetahun(thn[0], kandungan, () => g === giliran).catch((e) => { if (g === giliran) { kandungan.replaceChildren(); alert.show(e.message); } });
      });
      isi.replaceChildren(info, pilih, kandungan);
    } catch (e) { alert.show(e.message); }
  }

  const thn = h('select', { class: 'input', 'aria-label': 'Tahun draf' }, h('option', { value: '' }, 'Semua tahun'), Array.from({ length: Y - 2019 }, (_, i) => h('option', { value: Y - i }, Y - i)));
  const bDraf = h('button', { class: 'btn btn-secondary' }, 'Semak draf'); bDraf.addEventListener('click', () => busy(bDraf, () => paparDraf(Number(thn.value) || null)));
  const bTerbitan = terbit.length ? h('button', { class: 'btn btn-ghost', onclick: () => { alert.show(''); paparTerbit(); } }, 'Lihat yang diterbitkan') : null;
  mount(main, h('h1', {}, 'Kewangan Persatuan'), h('p', { class: 'muted' }, 'Ringkasan kutipan yuran dan perbelanjaan. Tiada nama ahli dipaparkan.'), alert,
    d.boleh_draf ? h('section', { class: 'card', style: 'margin-bottom:16px' }, h('h2', {}, 'Draf laporan'), h('p', { class: 'caption' }, d.boleh_terbit ? 'Semak angka terkini, kemudian terbitkan satu tahun demi satu tahun. Angka yang ahli nampak tidak berubah sehingga anda terbit semula.' : 'Semakan sahaja. Bendahari yang menerbitkan.'), h('div', { class: 'toolbar', style: 'margin:0' }, thn, bDraf, bTerbitan)) : null,
    isi);
  paparTerbit();
}
