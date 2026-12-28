// Buku Bank: baki awal, terimaan (yuran, dividen, lain-lain) dan pindahan bank/tunai. Belanja direkod di skrin Perbelanjaan.
import { h, mount, alertBox, busy, toast, badge, fmtDate, modal, field } from '../ui.js';
import { api } from '../api.js';
import { loadXlsx } from '../files.js';
import { bacaPenyata } from '../penyata-excel.js';
import { rmText } from './kadar-yuran.js';

/** Ganti isi elemen (mount hanya menambah). */
const ganti = (el, ...isi) => { el.replaceChildren(); mount(el, ...isi); };
const hariIni = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
export const keSen = (v) => { const s = String(v).replace(/rm|[,\s]/gi, ''); return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null; };
const JENIS = [['Yuran', 'Yuran ahli masuk'], ['Dividen', 'Dividen'], ['Terimaan lain', 'Terimaan lain'], ['Pindahan', 'Pindahan bank dan tunai (petty cash)']];
export const pilihAkaun = (id, label = 'Akaun') => { const sel = h('select', { class: 'input', id }, h('option', { value: 'Bank' }, 'Bank'), h('option', { value: 'Tunai' }, 'Tunai di tangan (petty cash)')); const w = h('div', { class: 'field' }, h('label', { for: id }, label), sel); w.input = sel; return w; };

export async function renderBuku(main, ctx) {
  const Y = Number(hariIni().slice(0, 4)); let tahun = Y; let tapis = '';
  const alert = alertBox(); const badan = h('div');
  async function muat() {
    try { lukis(await api('/buku?tahun=' + tahun)); alert.show(''); } catch (e) { alert.show(e.message); }
  }
  function lukis(d) {
    if (!d.mula) {
      badan.replaceChildren(h('section', { class: 'card' }, h('h2', {}, 'Buku Bank belum dimulakan'),
        d.boleh_urus ? [h('p', {}, 'Cara paling cepat: import fail Excel penyata yang Bendahari sudah ada. Baki awal, terimaan dan perbelanjaan diisi sekali gus, dan anda boleh semak sebelum disimpan.'),
          h('div', { class: 'actions' }, h('button', { class: 'btn btn-primary', onclick: () => borangImport(muat) }, 'Import fail Excel'), h('button', { class: 'btn btn-secondary', onclick: () => borangAwal(d, muat) }, 'Isi baki awal sendiri'))]
          : h('p', { class: 'muted' }, 'Bendahari perlu mengisi baki awal dahulu.')));
      return;
    }
    const items = d.items.filter((x) => !tapis || x.jenis === tapis);
    const thn = h('select', { class: 'input', 'aria-label': 'Tahun', onchange: (e) => { tahun = Number(e.target.value); muat(); } }, Array.from({ length: Y - Number(d.mula.slice(0, 4)) + 1 }, (_, i) => h('option', { value: Y - i, selected: Y - i === tahun }, Y - i)));
    const jns = h('select', { class: 'input', 'aria-label': 'Jenis', onchange: (e) => { tapis = e.target.value; lukis(d); } }, h('option', { value: '' }, 'Semua jenis'), ['Baki awal', ...JENIS.map(([v]) => v)].map((v) => h('option', { value: v, selected: v === tapis }, v)));
    ganti(badan,
      h('div', { class: 'cards' }, kad('Baki di bank sekarang', d.baki.Bank), kad('Tunai di tangan', d.baki.Tunai)),
      h('p', { class: 'caption mt' }, `Dikira dari ${fmtDate(d.mula)}: baki awal campur terimaan, tolak Perbelanjaan dan tuntutan yang dibayar. Banding dengan penyata bank sebenar.`),
      d.nota.map((n) => h('div', { class: `alert alert-${n.jenis}` }, n.mesej)),
      h('div', { class: 'toolbar' }, thn, jns, d.boleh_urus ? [h('button', { class: 'btn btn-primary', onclick: () => borangBuku(muat) }, '+ Rekod terimaan'), h('button', { class: 'btn btn-secondary', onclick: () => borangImport(muat) }, 'Import Excel')] : null,
        d.boleh_urus && d.ada_awal.length < 2 ? h('button', { class: 'btn btn-ghost', onclick: () => borangAwal(d, muat) }, '+ Baki awal ' + (d.ada_awal[0] === 'Bank' ? 'tunai' : 'bank')) : null),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Tarikh', 'Perkara', 'Akaun', 'Jumlah', 'Status', 'Tindakan'].map((x) => h('th', {}, x)))),
        h('tbody', {}, items.length ? items.map((x) => h('tr', {}, h('td', { 'data-label': 'Tarikh' }, fmtDate(x.tarikh)),
          h('td', { 'data-label': 'Perkara' }, h('div', {}, x.perkara || x.jenis, h('div', { class: 'caption' }, x.sebab_batal ? `Dibatalkan: ${x.sebab_batal}` : x.jenis))),
          h('td', { 'data-label': 'Akaun' }, x.jenis === 'Pindahan' ? (x.akaun === 'Bank' ? 'Bank ke tunai' : 'Tunai ke bank') : x.akaun), h('td', { 'data-label': 'Jumlah', class: 'num' }, rmText(x.jumlah_sen)),
          h('td', { 'data-label': 'Status' }, x.status === 'Sah' ? badge('Sah', 'success') : badge('Dibatalkan', 'muted')),
          h('td', d.boleh_urus && x.status === 'Sah' ? { 'data-label': 'Tindakan' } : { class: 'sel-kosong' }, d.boleh_urus && x.status === 'Sah' ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => batal(x, muat) }, 'Batalkan') : null))) : h('tr', {}, h('td', { colspan: 6, class: 'muted' }, 'Tiada rekod.'))))),
      h('p', { class: 'mt' }, h('a', { href: '#/belanja' }, 'Rekod perbelanjaan'), ' · ', h('a', { href: '#/penyata' }, 'Lihat penyata kewangan')));
  }
  const kad = (l, v) => h('div', { class: 'card stat' }, h('div', { class: 'stat-label' }, l), h('div', { class: 'stat-value num' }, v < 0 ? '-' + rmText(-v) : rmText(v)));
  mount(main, h('h1', {}, 'Buku Bank'), h('p', { class: 'muted' }, 'Wang yang masuk ke akaun persatuan, ikut penyata bank. Ini berasingan daripada rekod bayaran setiap ahli, jadi tiada resit dijana di sini.'), alert, badan);
  await muat();
}

function borangAwal(d, selesai) {
  const id = crypto.randomUUID(); const alert = alertBox();
  const akaun = pilihAkaun('ba-akaun'); if (d.ada_awal.length) { akaun.input.value = d.ada_awal[0] === 'Bank' ? 'Tunai' : 'Bank'; akaun.input.disabled = true; }
  const tarikh = field({ label: 'Mulai tarikh', name: 'tarikh', type: 'date', required: true, attrs: { value: d.mula || `${hariIni().slice(0, 4)}-01-01`, max: hariIni(), readonly: !!d.mula }, hint: 'Mesti 1 hari bulan.' });
  const jumlah = field({ label: 'Baki pada tarikh itu (RM)', name: 'jumlah', required: true, attrs: { inputmode: 'decimal' } });
  modal({ title: 'Baki awal', body: h('div', {}, alert, akaun, tarikh, jumlah), actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Simpan', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
    const sen = keSen(jumlah.input.value); if (sen === null) return alert.show('Masukkan jumlah dalam RM, cth 27015.08');
    try { await api('/buku', { method: 'POST', body: { id, jenis: 'Baki awal', akaun: akaun.input.value, tarikh: tarikh.input.value, jumlah_sen: sen } }); c(); toast('Baki awal disimpan.'); selesai(); } catch (e) { alert.show(e.message); }
  }) }] });
}

function borangBuku(selesai) {
  let id = crypto.randomUUID(); const alert = alertBox();
  const jenis = h('select', { class: 'input', id: 'bk-jenis' }, JENIS.map(([v, t]) => h('option', { value: v }, t)));
  const arah = h('select', { class: 'input', id: 'bk-arah' }, h('option', { value: 'Bank' }, 'Keluar dari bank, jadi tunai di tangan'), h('option', { value: 'Tunai' }, 'Tunai di tangan dimasukkan ke bank'));
  const akaun = pilihAkaun('bk-akaun', 'Masuk ke'); const medanArah = h('div', { class: 'field', hidden: true }, h('label', { for: 'bk-arah' }, 'Arah'), arah);
  const tarikh = field({ label: 'Tarikh', name: 'tarikh', type: 'date', required: true, attrs: { value: hariIni(), max: hariIni() } });
  const perkara = field({ label: 'Perkara', name: 'perkara', attrs: { maxlength: 200, placeholder: 'Yuran Guru Takmir' }, hint: 'Ahli akan nampak perkara ini dalam penyata. Jangan tulis nama ahli.' });
  const jumlah = field({ label: 'Jumlah (RM)', name: 'jumlah', required: true, attrs: { inputmode: 'decimal' } });
  jenis.addEventListener('change', () => { const p = jenis.value === 'Pindahan'; medanArah.hidden = !p; akaun.hidden = p; perkara.input.placeholder = { Yuran: 'Yuran Guru Takmir', Dividen: 'Dividen', Pindahan: 'Petty cash' }[jenis.value] || 'Cth: Sumbangan jamuan'; });
  const simpan = (c, b, lagi) => busy(b, async () => {
    alert.show(''); const sen = keSen(jumlah.input.value); if (!sen) return alert.show('Masukkan jumlah dalam RM, cth 150 atau 150.50');
    try {
      await api('/buku', { method: 'POST', body: { id, jenis: jenis.value, akaun: jenis.value === 'Pindahan' ? arah.value : akaun.input.value, tarikh: tarikh.input.value, perkara: perkara.input.value, jumlah_sen: sen } });
      toast('Rekod disimpan.'); selesai(); if (!lagi) return c(); id = crypto.randomUUID(); jumlah.input.value = ''; jumlah.input.focus();
    } catch (e) { alert.show(e.message); }
  });
  modal({ title: 'Rekod terimaan', body: h('div', {}, alert, h('div', { class: 'field' }, h('label', { for: 'bk-jenis' }, 'Jenis'), jenis), medanArah, akaun, tarikh, perkara, jumlah), actions: [
    { label: 'Batal', onClick: (c) => c() }, { label: 'Simpan, tambah lagi', class: 'btn-secondary', onClick: (c, b) => simpan(c, b, true) }, { label: 'Simpan', class: 'btn-primary', onClick: (c, b) => simpan(c, b, false) }] });
}

function batal(x, selesai) {
  const ta = h('textarea', { class: 'input', id: 'bk-sebab', rows: 3, maxlength: 200 }); const alert = alertBox();
  modal({ title: 'Batalkan rekod?', body: h('div', {}, alert, h('p', {}, `${fmtDate(x.tarikh)}, ${x.perkara || x.jenis}, ${rmText(x.jumlah_sen)}. Rekod kekal dalam senarai tetapi tidak dikira.`), h('div', { class: 'field' }, h('label', { for: 'bk-sebab' }, 'Sebab'), ta)), actions: [
    { label: 'Kembali', onClick: (c) => c() }, { label: 'Batalkan rekod', class: 'btn-danger', onClick: (c, b) => busy(b, async () => { try { await api(`/buku/${x.id}/batal`, { method: 'POST', body: { sebab: ta.value } }); c(); toast('Rekod dibatalkan.'); selesai(); } catch (e) { alert.show(e.message); } }) }] });
}

/** Import fail penyata Excel: dibaca dalam pelayar, dipratonton, kemudian disimpan. */
function borangImport(selesai) {
  const alert = alertBox(); const isi = h('div'); let d = null; let kat = []; const pilihKat = [];
  const fail = field({ label: 'Fail penyata (.xlsx)', name: 'fail-penyata', type: 'file', attrs: { accept: '.xlsx,.xls' }, hint: 'Format bulanan Bendahari: Penerimaan di kiri, Perbelanjaan di kanan. Rekod yang sudah ada dilangkau.' });
  const badan = (dry) => ({ dry_run: dry, entri: d.entri, belanja: d.belanja.map((x, i) => ({ ...x, kategori_id: Number(pilihKat[i].value) })) });
  let bSimpan;
  fail.input.addEventListener('change', async () => {
    alert.show(''); isi.replaceChildren(h('p', { class: 'muted' }, 'Membaca fail...')); if (bSimpan) bSimpan.disabled = true;
    try {
      const f = fail.input.files[0]; if (!f) return isi.replaceChildren();
      if (f.size > 5 * 1024 * 1024) throw new Error('Fail terlalu besar (maks 5 MB).');
      await loadXlsx(); const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' });
      d = bacaPenyata(wb.SheetNames.map((n) => ({ nama: n, baris: window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) })));
      if (!d.dibaca) throw new Error('Tiada helaian dalam format penyata dijumpai.');
      kat = (await api('/senarai')).kategori.filter((k) => k.aktif);
      pilihKat.length = 0; for (const x of d.belanja) pilihKat.push(h('select', { class: 'input input-sm pilih-kat', 'aria-label': `Kategori ${x.perihal}` }, h('option', { value: '' }, 'Pilih kategori'), kat.map((k) => h('option', { value: k.id, selected: k.nama === x.kategori }, k.nama))));
      const r = await api('/buku/import', { method: 'POST', body: badan(true) });
      const tanda = (s) => (s === 'ada' ? badge('Sudah ada', 'muted') : s === 'baru' ? badge('Baharu', 'success') : badge('Ralat', 'danger'));
      const umum = r.ralat.filter((x) => x.jenis === 'umum');
      const jadual = (tajuk, kepala, baris) => (baris.length ? [h('h3', {}, tajuk), h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, kepala.map((t) => h('th', {}, t)))), h('tbody', {}, baris)))] : null);
      const sel = (l, v, c) => h('td', { 'data-label': l, class: c || null }, v);
      ganti(isi, h('div', { class: `alert alert-${umum.length ? 'error' : 'info'}` }, umum.length ? umum.map((x) => h('div', {}, x.mesej)) : `${d.dibaca} bulan dibaca. ${r.baru} rekod baharu. Baki akhir dalam fail: bank ${rmText(d.akhir.Bank)}, tunai di tangan ${rmText(d.akhir.Tunai)}.`),
        d.amaran.length ? h('div', { class: 'alert alert-warning' }, h('ul', { class: 'senarai-amaran' }, d.amaran.map((t) => h('li', {}, t)))) : null,
        jadual(`Perbelanjaan (${d.belanja.length})`, ['Tarikh', 'Perkara', 'Kategori', 'Jumlah', ''], d.belanja.map((x, i) => h('tr', {}, sel('Tarikh', fmtDate(x.tarikh)), sel('Perkara', x.perihal), sel('Kategori', pilihKat[i]), sel('Jumlah', rmText(x.jumlah_sen), 'num'), sel('', tanda(r.hasil.belanja[i]))))),
        jadual(`Buku Bank (${d.entri.length})`, ['Tarikh', 'Jenis', 'Perkara', 'Jumlah', ''], d.entri.map((x, i) => h('tr', {}, sel('Tarikh', fmtDate(x.tarikh)), sel('Jenis', x.jenis), sel('Perkara', x.perkara), sel('Jumlah', rmText(x.jumlah_sen), 'num'), sel('', tanda(r.hasil.entri[i]))))));
      if (bSimpan) bSimpan.disabled = umum.length > 0 || !r.baru;
    } catch (e) { d = null; isi.replaceChildren(); alert.show(e.message); }
  });
  modal({ title: 'Import penyata Excel', wide: true, body: h('div', {}, fail, alert, isi), actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Simpan semua', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
    if (!d) return alert.show('Pilih fail dahulu.');
    try { const r = await api('/buku/import', { method: 'POST', body: badan(false) }); c(); toast(`${r.entri} rekod Buku Bank dan ${r.belanja} perbelanjaan disimpan.`); selesai(); } catch (e) { alert.show(e.message); }
  }) }] });
  bSimpan = [...document.querySelectorAll('.modal-actions .btn-primary')].at(-1); bSimpan.disabled = true;
}
