// Perbelanjaan persatuan: Bendahari merekod dan membatalkan; pengurusan lain melihat.
import { h, mount, alertBox, busy, toast, badge, fmtDate, modal, field } from '../ui.js';
import { api } from '../api.js';
import { fileToPayload } from '../files.js';
import { rmText } from './kadar-yuran.js';
import { pilihAkaun } from './buku.js';

const hariIni = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

export async function renderBelanja(main) {
  const Y = Number(hariIni().slice(0, 4)); const st = { tahun: Y, page: 1 };
  const alert = alertBox(); const tbody = h('tbody'); const jum = h('p', { class: 'muted' }); const pager = h('div', { class: 'pager' });
  const thn = h('select', { class: 'input', 'aria-label': 'Tahun' }, Array.from({ length: Y - 2019 }, (_, i) => h('option', { value: Y - i }, Y - i)));
  thn.addEventListener('change', () => { st.tahun = thn.value; st.page = 1; load(); });
  const baharu = h('button', { class: 'btn btn-primary', hidden: true }, '+ Rekod belanja');
  baharu.addEventListener('click', () => borang(load));

  async function load() {
    try {
      const d = await api(`/belanja?tahun=${st.tahun}&page=${st.page}`);
      baharu.hidden = !d.boleh_urus;
      jum.textContent = `${d.total} rekod · jumlah ${rmText(d.jumlah_sen)} (tidak termasuk yang dibatalkan dan tuntutan ahli)`;
      tbody.replaceChildren(...(d.items.length ? d.items.map((x) => h('tr', {},
        h('td', { 'data-label': 'Tarikh' }, fmtDate(x.tarikh), h('div', { class: 'caption' }, x.no_belanja)),
        h('td', { 'data-label': 'Perihal' }, x.perihal, x.penerima ? h('div', { class: 'caption' }, x.penerima) : null, x.sebab_batal ? h('div', { class: 'caption' }, `Dibatalkan: ${x.sebab_batal}`) : null),
        h('td', { 'data-label': 'Kategori' }, x.kategori, x.akaun === 'Tunai' ? h('div', { class: 'caption' }, 'Dari tunai di tangan') : null),
        h('td', { 'data-label': 'Jumlah', class: 'num' }, rmText(x.jumlah_sen)),
        h('td', { 'data-label': 'Status' }, x.status === 'Sah' ? badge('Sah', 'success') : badge('Dibatalkan', 'muted')),
        h('td', { 'data-label': 'Tindakan' }, x.fail_nama ? h('a', { class: 'btn btn-ghost btn-sm', href: `/api/belanja/${x.id}/fail`, target: '_blank', rel: 'noopener' }, 'Resit') : null,
          d.boleh_urus && x.status === 'Sah' ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => batal(x, load) }, 'Batalkan') : null)))
        : [h('tr', {}, h('td', { colspan: 6, class: 'muted' }, 'Tiada rekod belanja bagi tahun ini.'))]));
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      pager.replaceChildren(h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, '‹ Sebelum'), h('span', { class: 'caption' }, `Halaman ${st.page} / ${pages}`),
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Seterus ›'));
    } catch (e) { alert.show(e.message); }
  }
  mount(main, h('h1', {}, 'Perbelanjaan'), alert, h('div', { class: 'toolbar' }, thn, baharu), jum,
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Tarikh', 'Perihal', 'Kategori', 'Jumlah', 'Status', 'Tindakan'].map((x) => h('th', {}, x)))), tbody)), pager);
  await load();
}

async function borang(selesai) {
  const kat = (await api('/senarai')).kategori.filter((k) => k.aktif);
  const id = crypto.randomUUID(); const alert = alertBox();
  const tarikh = field({ label: 'Tarikh', name: 'tarikh', type: 'date', required: true, attrs: { max: hariIni(), value: hariIni() } });
  const kategori = h('select', { class: 'input', id: 'b-kat' }, h('option', { value: '' }, 'Pilih kategori'), kat.map((k) => h('option', { value: k.id }, k.nama)));
  const perihal = field({ label: 'Perihal', name: 'perihal', required: true, attrs: { maxlength: 200 }, hint: 'Ahli akan nampak perihal ini dalam Penyata Kewangan. Jangan tulis nama orang di sini.' });
  const penerima = field({ label: 'Dibayar kepada', name: 'penerima', attrs: { maxlength: 120 }, hint: 'Tidak dipapar kepada ahli.' });
  const jumlah = field({ label: 'Jumlah (RM)', name: 'jumlah', required: true, attrs: { inputmode: 'decimal' } });
  const rujukan = field({ label: 'No. rujukan / resit', name: 'rujukan', attrs: { maxlength: 60 } });
  const fail = field({ label: 'Gambar atau PDF resit', name: 'fail', type: 'file', attrs: { accept: 'image/jpeg,image/png,application/pdf' }, hint: 'Pilihan, maks 2 MB. Disimpan dalam Google Drive persatuan.' });
  const akaun = pilihAkaun('b-akaun', 'Dibayar dari');
  modal({ title: 'Rekod belanja', body: h('div', {}, alert, tarikh, h('div', { class: 'field' }, h('label', { for: 'b-kat' }, 'Kategori *'), kategori), perihal, penerima, jumlah, akaun, rujukan, fail), actions: [
    { label: 'Batal', onClick: (c) => c() },
    { label: 'Simpan', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
      alert.show(''); const v = jumlah.input.value.replace(/rm|[,\s]/gi, '');
      if (!/^\d+(\.\d{1,2})?$/.test(v)) return alert.show('Masukkan jumlah dalam RM, cth 150 atau 150.50');
      try {
        const f = fail.input.files[0];
        const r = await api('/belanja', { method: 'POST', body: { id, tarikh: tarikh.input.value, kategori_id: Number(kategori.value), perihal: perihal.input.value, penerima: penerima.input.value, jumlah_sen: Math.round(Number(v) * 100), rujukan: rujukan.input.value, akaun: akaun.input.value, fail: f ? await fileToPayload(f) : undefined } });
        c(); toast(`Belanja ${r.no_belanja} direkod.`); selesai();
      } catch (e) { alert.show(e.message); }
    }) }] });
}

function batal(x, selesai) {
  const ta = h('textarea', { class: 'input', id: 'b-sebab', rows: 3, maxlength: 200 }); const alert = alertBox();
  modal({ title: `Batalkan ${x.no_belanja}?`, body: h('div', {}, alert, h('p', {}, `${x.perihal}, ${rmText(x.jumlah_sen)}. Rekod kekal dalam senarai tetapi tidak dikira.`), h('div', { class: 'field' }, h('label', { for: 'b-sebab' }, 'Sebab'), ta)), actions: [
    { label: 'Kembali', onClick: (c) => c() },
    { label: 'Batalkan rekod', class: 'btn-danger', onClick: (c, b) => busy(b, async () => { try { await api(`/belanja/${x.id}/batal`, { method: 'POST', body: { sebab: ta.value } }); c(); toast('Rekod dibatalkan.'); selesai(); } catch (e) { alert.show(e.message); } }) }] });
}
