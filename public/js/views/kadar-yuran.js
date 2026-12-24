// S-17 Tetapan Kadar Yuran (admin ubah; bendahari/YDP/SU baca).
import { h, mount, alertBox, busy, toast, badge, fmtDate, modal } from '../ui.js';
import { api } from '../api.js';

export const rmText = (sen) => (sen === null || sen === undefined ? '-' : 'RM' + (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const toSen = (v) => { const s = String(v).trim(); if (s === '') return null; if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN; return Math.round(Number(s) * 100); };

export async function renderKadarYuran(main, ctx) {
  const admin = ctx.state.user.role === 'admin';
  const alert = alertBox();
  const tbody = h('tbody');
  const nextYear = h('input', { class: 'input', type: 'number', min: 2020, max: 2100, placeholder: 'Tahun', 'aria-label': 'Tahun baharu', style: 'max-width:140px' });

  async function load() {
    const d = await api('/fee-rates');
    tbody.replaceChildren(...d.items.map((r) => {
      const t = h('input', { class: 'input input-sm', inputmode: 'decimal', value: r.kadar_tahunan_sen === null ? '' : (r.kadar_tahunan_sen / 100).toFixed(2), 'aria-label': `Kadar tahunan ${r.tahun}`, disabled: !admin });
      const b = h('input', { class: 'input input-sm', inputmode: 'decimal', value: r.kadar_bulanan_sen === null ? '' : (r.kadar_bulanan_sen / 100).toFixed(2), placeholder: 'Tiada', 'aria-label': `Kadar bulanan ${r.tahun} (pilihan)`, disabled: !admin });
      const save = h('button', { class: 'btn btn-secondary btn-sm' }, 'Simpan');
      const jana = h('button', { class: 'btn btn-primary btn-sm' }, r.aktif ? 'Jana semula' : 'Jana jadual');
      save.addEventListener('click', () => busy(save, async () => {
        const ts = toSen(t.value), bs = toSen(b.value);
        if (Number.isNaN(ts) || Number.isNaN(bs)) return toast('Masukkan jumlah dalam RM, cth 60 atau 5.00', 'error');
        if (r.aktif && !r.dikunci && (bs !== r.kadar_bulanan_sen || (!bs && ts !== r.kadar_tahunan_sen))) {
          const ok = await confirmBox(`Jadual ${r.tahun} sudah dijana. Kadar baharu akan dikenakan pada semua bulan yang belum dibayar. Bulan yang sudah dibayar atau menunggu pengesahan tidak berubah.`);
          if (!ok) return;
        }
        let sebab;
        if (r.dikunci && (ts !== r.kadar_tahunan_sen || bs !== r.kadar_bulanan_sen)) { sebab = await mintaSebab(r.tahun); if (!sebab) return; }
        try { await api(`/fee-rates/${r.tahun}`, { method: 'PUT', body: { kadar_tahunan_sen: ts, kadar_bulanan_sen: bs, sebab } }); toast(`Kadar ${r.tahun} disimpan.`); load(); }
        catch (e) { toast(e.message, 'error'); }
      }));
      jana.addEventListener('click', () => busy(jana, async () => {
        try { const x = await api(`/fee-rates/${r.tahun}/jana`, { method: 'POST', body: {} }); toast(`Jadual ${r.tahun}: ${x.baris_baharu} baris baharu (${x.bil_guru} guru).`); load(); }
        catch (e) { toast(e.message, 'error'); }
      }));
      return h('tr', {},
        h('td', { 'data-label': 'Tahun' }, h('strong', {}, r.tahun)),
        h('td', { 'data-label': 'Tahunan (RM)' }, admin ? t : rmText(r.kadar_tahunan_sen)),
        h('td', { 'data-label': 'Bulanan (RM)' }, admin ? b : rmText(r.kadar_bulanan_sen)),
        h('td', { 'data-label': 'Jadual' }, r.aktif ? badge(`Dijana · ${r.bil_guru} guru`, 'success') : badge('Belum dijana', 'warning'), r.dikunci ? [' ', badge('Dikunci', 'info')] : null),
        h('td', { 'data-label': 'Kemas kini' }, h('span', { class: 'caption' }, fmtDate(r.updated_at, true))),
        admin ? h('td', { 'data-label': 'Tindakan' }, h('div', { class: 'toolbar', style: 'margin:0' }, save, jana)) : null);
    }));
  }
  function mintaSebab(tahun) {
    return new Promise((res) => {
      const ta = h('textarea', { class: 'input', rows: 3, maxlength: 200, id: 'sebab-kadar' });
      const al = alertBox();
      modal({ title: `Ubah kadar ${tahun}`, onClose: () => res(null), body: h('div', {}, al,
        h('p', {}, `Sudah ada bayaran bagi ${tahun}, jadi kadarnya dikunci. Kadar baharu dikenakan pada bulan yang belum dibayar. Bulan yang sudah dibayar dan ahli yang sedang membayar secara ansuran tidak berubah.`),
        h('div', { class: 'field' }, h('label', { for: 'sebab-kadar' }, 'Sebab perubahan (direkod dalam audit)'), ta)), actions: [
        { label: 'Batal', onClick: (c) => c() },
        { label: 'Ubah kadar', class: 'btn-primary', onClick: (c) => { const v = ta.value.trim(); if (v.length < 5) return al.show('Tulis sebab sekurang-kurangnya 5 aksara.'); res(v); c(); } }] });
    });
  }
  function confirmBox(msg) {
    return new Promise((res) => modal({ title: 'Sahkan', body: h('p', {}, msg), onClose: () => res(false), actions: [
      { label: 'Batal', onClick: (c) => { c(); res(false); } },
      { label: 'Teruskan', class: 'btn-primary', onClick: (c) => { res(true); c(); } }] }));
  }
  const addBtn = h('button', { class: 'btn btn-secondary' }, 'Tambah tahun');
  addBtn.addEventListener('click', () => busy(addBtn, async () => {
    try { await api(`/fee-rates/${Number(nextYear.value)}`, { method: 'PUT', body: { kadar_tahunan_sen: null, kadar_bulanan_sen: null } }); nextYear.value = ''; load(); }
    catch (e) { toast(e.message, 'error'); }
  }));
  mount(main,
    h('h1', {}, 'Kadar Yuran'),
    h('p', { class: 'muted' }, admin ? 'Isi kadar tahunan, tekan Simpan, kemudian Jana jadual. Kadar bulanan pilihan: biarkan kosong jika yuran dikutip setahun sekali. Jana boleh diulang dengan selamat: rekod bayaran sedia ada tidak ditimpa.' : 'Paparan sahaja. Hanya Admin boleh mengubah kadar.'),
    alert,
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Tahun', 'Kadar tahunan (RM)', 'Kadar bulanan (RM, pilihan)', 'Jadual', 'Kemas kini', admin ? 'Tindakan' : null].filter(Boolean).map((x) => h('th', {}, x)))), tbody)),
    admin ? h('div', { class: 'toolbar mt' }, nextYear, addBtn) : null);
  await load();
}
