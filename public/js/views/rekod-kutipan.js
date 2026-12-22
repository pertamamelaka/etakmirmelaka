// Rekod Kutipan (Bendahari): rekod tunai, potongan elaun atau pindahan untuk ramai ahli sekaligus. Resit dijana terus.
import { h, mount, alertBox, busy, toast, badge, modal, field } from '../ui.js';
import { api } from '../api.js';
import { getDaerah } from './guru.js';
import { rmText } from './kadar-yuran.js';

const hariIni = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const keSen = (v) => { const s = String(v).replace(/rm|[,\s]/gi, ''); return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN; };

export async function renderRekodKutipan(main, ctx) {
  const Y = Number(hariIni().slice(0, 4));
  const [senarai, rates, daerah] = await Promise.all([api('/senarai'), api('/fee-rates'), getDaerah()]);
  const tahunAda = rates.items.filter((r) => r.aktif).map((r) => r.tahun).reverse();
  if (!tahunAda.length) { mount(main, h('h1', {}, 'Rekod Kutipan'), h('p', {}, 'Jadual yuran belum dijana. Minta Admin menjananya di Kadar Yuran dahulu.')); return; }
  const st = { tahun: tahunAda.includes(Y) ? Y : tahunAda[0], daerah_id: '', q: '', page: 1 };
  let pilih = new Map(); // member_id -> { id, nama, baki, teks }
  const alert = alertBox(); const tbody = h('tbody'); const pager = h('div', { class: 'pager' }); const bar = h('div', { class: 'pay-bar hidden' }); const hasil = h('div');
  const sel = (id, opts) => h('select', { class: 'input', id }, opts.map(([v, t]) => h('option', { value: v }, t)));
  const wrap = (label, el) => h('div', { class: 'field' }, h('label', { for: el.id }, label), el);
  const cara = sel('rk-cara', [['', 'Pilih cara'], ...senarai.cara.filter((c) => c.aktif).map((c) => [c.nama, c.nama])]);
  const tahun = sel('rk-tahun', tahunAda.map((y) => [y, y])); tahun.value = st.tahun;
  const dae = sel('rk-daerah', [['', 'Semua daerah'], ...daerah.map((d) => [d.id, d.nama])]);
  const tarikh = field({ label: 'Tarikh terima', name: 'tarikh', type: 'date', attrs: { max: hariIni(), value: hariIni() } });
  const ruj = field({ label: 'Rujukan (pilihan)', name: 'rujukan', attrs: { maxlength: 100, placeholder: 'Cth: slip bank kumpulan' } });
  const q = h('input', { class: 'input', type: 'search', placeholder: 'Cari nama atau IC', 'aria-label': 'Cari nama atau IC' });

  function kemasBar() {
    const v = [...pilih.values()]; const jum = v.reduce((a, x) => a + (keSen(x.teks) || 0), 0);
    bar.classList.toggle('hidden', !v.length);
    bar.replaceChildren(h('div', {}, h('div', { class: 'caption' }, `${v.length} ahli dipilih`), h('strong', { class: 'pay-total' }, rmText(jum))), h('button', { class: 'btn btn-primary btn-main', onclick: semak }, 'Semak dan rekod'));
  }
  async function load() {
    alert.show('');
    try {
      const p = new URLSearchParams({ tahun: st.tahun, tapis: 'belum', page: st.page }); if (st.daerah_id) p.set('daerah_id', st.daerah_id); if (st.q) p.set('q', st.q);
      const d = await api('/dues/matrix?' + p);
      tbody.replaceChildren(...(d.items.length ? d.items.map((m) => {
        const diri = m.id === ctx.state.user.member_id; const ada = pilih.get(m.id);
        const cb = h('input', { type: 'checkbox', 'aria-label': `Pilih ${m.nama}`, checked: !!ada, disabled: diri });
        const amt = h('input', { class: 'input input-sm jumlah-kutipan', inputmode: 'decimal', 'aria-label': `Jumlah ${m.nama}`, value: ada ? ada.teks : (m.baki_sen / 100).toFixed(2), disabled: diri });
        const tr = h('tr', { class: ada ? 'dipilih' : null }, h('td', { 'data-label': 'Pilih' }, cb),
          h('td', { 'data-label': 'Ahli' }, m.nama, h('div', { class: 'caption' }, `${m.daerah} · ${m.ic_no}`, diri ? ' · bayaran sendiri direkod Bendahari lain' : '')),
          h('td', { 'data-label': 'Baki' }, rmText(m.baki_sen), m.status_tahun === 'Sebahagian' ? [' ', badge('Sebahagian', 'warning')] : null), h('td', { 'data-label': 'Terima (RM)' }, amt));
        const set = () => { if (cb.checked) pilih.set(m.id, { id: crypto.randomUUID(), nama: m.nama, baki: m.baki_sen, teks: amt.value }); else pilih.delete(m.id); tr.classList.toggle('dipilih', cb.checked); kemasBar(); };
        cb.addEventListener('change', set); amt.addEventListener('input', () => { cb.checked = true; set(); });
        return tr;
      }) : [h('tr', {}, h('td', { colspan: 4, class: 'muted' }, `Tiada ahli dengan baki yuran ${st.tahun}.`))]));
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      pager.replaceChildren(h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, '‹ Sebelum'), h('span', { class: 'caption' }, `Halaman ${st.page} / ${pages} · ${d.total} ahli`),
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Seterus ›'));
    } catch (e) { alert.show(e.message); }
  }
  function semak() {
    alert.show(''); const v = [...pilih].map(([mid, x]) => ({ ...x, mid, sen: keSen(x.teks) }));
    const salah = v.find((x) => !(x.sen > 0) || x.sen > x.baki);
    const mesej = !cara.value ? 'Pilih cara bayaran.' : !tarikh.input.value ? 'Pilih tarikh terima.' : salah ? `Jumlah untuk ${salah.nama} mesti antara RM0.01 dan ${rmText(salah.baki)}.` : '';
    if (mesej) { alert.show(mesej); window.scrollTo({ top: 0 }); return; }
    const jum = v.reduce((a, x) => a + x.sen, 0);
    const body = { cara: cara.value, tarikh: tarikh.input.value, rujukan: ruj.input.value, tahun: Number(st.tahun) };
    modal({ title: `Rekod ${rmText(jum)}?`, body: h('div', {}, h('p', {}, `${v.length} ahli, yuran ${st.tahun}, ${cara.value}. Pastikan jumlah ini sama dengan wang yang diterima. Resit dijana terus dan rekod tidak boleh dibatalkan.`),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('tbody', {}, v.map((x) => h('tr', {}, h('td', { 'data-label': 'Ahli' }, x.nama), h('td', { 'data-label': 'Jumlah', class: 'num' }, rmText(x.sen)))))))), actions: [
      { label: 'Kembali', onClick: (c) => c() },
      { label: 'Rekod sekarang', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
        const out = []; let putus = null;
        for (let i = 0; i < v.length; i += 2) {
          try { out.push(...(await api('/payments/rekod', { method: 'POST', body: { ...body, items: v.slice(i, i + 2).map((x) => ({ id: x.id, member_id: x.mid, jumlah_sen: x.sen })) } })).hasil); } catch (e) { putus = e.message; break; }
        }
        for (const r of out) if (r.ok) pilih.delete(r.member_id);
        c(); papar(out, v, putus); kemasBar(); load();
      }) }] });
  }
  function papar(out, v, putus) {
    const nama = Object.fromEntries(v.map((x) => [x.mid, x])); const okay = out.filter((r) => r.ok); const gagal = out.length - okay.length;
    if (okay.length) toast(`${okay.length} bayaran direkod.`);
    hasil.replaceChildren(h('section', { class: 'card', style: 'margin-bottom:16px' }, h('h2', {}, 'Keputusan'), h('p', {}, `${okay.length} berjaya (${rmText(okay.reduce((a, r) => a + nama[r.member_id].sen, 0))})${gagal ? `, ${gagal} gagal` : ''}${v.length - out.length ? `, ${v.length - out.length} belum dihantar` : ''}.`),
      putus ? h('div', { class: 'alert alert-error' }, `Terhenti: ${putus} Ahli yang belum direkod masih dipilih. Tekan Semak dan rekod sekali lagi; rekod yang sudah masuk tidak akan berganda.`) : null,
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('tbody', {}, out.map((r) => h('tr', {}, h('td', { 'data-label': 'Ahli' }, nama[r.member_id].nama), h('td', { 'data-label': 'Keputusan' }, r.ok ? h('a', { href: `#/resit/${r.id}` }, r.no_resit) : h('span', { class: 'field-error' }, r.mesej)))))))));
    window.scrollTo({ top: 0 });
  }
  let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value.trim(); st.page = 1; load(); }, 300); });
  tahun.addEventListener('change', () => { if (pilih.size) toast('Pilihan dikosongkan kerana tahun ditukar.', 'info'); pilih = new Map(); kemasBar(); st.tahun = tahun.value; st.page = 1; load(); });
  dae.addEventListener('change', () => { st.daerah_id = dae.value; st.page = 1; load(); });
  mount(main, h('h1', {}, 'Rekod Kutipan'), h('p', { class: 'muted' }, 'Untuk wang yang sudah diterima di luar sistem, contohnya tunai atau potongan elaun. Boleh rekod bayaran sebahagian.'), alert, hasil,
    h('section', { class: 'card' }, h('div', { class: 'filter-grid' }, wrap('Cara bayaran', cara), tarikh, wrap('Yuran tahun', tahun), ruj)),
    h('div', { class: 'toolbar mt' }, dae, q),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Pilih', 'Ahli', 'Baki', 'Terima (RM)'].map((x) => h('th', {}, x)))), tbody)), pager, bar);
  await load();
}
