// S-28 Audit Log (Admin, YDP): tapis ikut pengguna, tindakan, tarikh.
import { h, mount, alertBox, fmtDate, ROLE_LABEL } from '../ui.js';
import { api } from '../api.js';

export async function renderAudit(main) {
  const st = { page: 1 };
  const alert = alertBox();
  const tindakan = h('select', { class: 'input', id: 'a-t' }, h('option', { value: '' }, 'Semua tindakan'));
  const pengguna = h('input', { class: 'input', id: 'a-u', type: 'search', placeholder: 'Nama pengguna' });
  const dari = h('input', { class: 'input', id: 'a-d', type: 'date' });
  const hingga = h('input', { class: 'input', id: 'a-h', type: 'date' });
  const tbody = h('tbody'); const pager = h('div', { class: 'pager' });
  let jenisLoaded = false;
  async function load() {
    const p = new URLSearchParams({ page: st.page });
    if (tindakan.value) p.set('tindakan', tindakan.value);
    if (pengguna.value.trim()) p.set('pengguna', pengguna.value.trim());
    if (dari.value) p.set('dari', dari.value);
    if (hingga.value) p.set('hingga', hingga.value);
    try {
      const d = await api('/audit?' + p);
      if (!jenisLoaded) { tindakan.append(...d.jenis_tindakan.map((t) => h('option', { value: t }, t))); jenisLoaded = true; }
      tbody.replaceChildren(...(d.items.length ? d.items.map((x) => h('tr', {},
        h('td', { 'data-label': 'Masa' }, fmtDate(x.masa, true)),
        h('td', { 'data-label': 'Pengguna' }, x.pengguna || 'Sistem', x.role ? h('div', { class: 'caption' }, ROLE_LABEL[x.role] || x.role) : null),
        h('td', { 'data-label': 'Tindakan' }, h('code', {}, x.tindakan)),
        h('td', { 'data-label': 'Butiran' }, [x.entiti, x.ringkasan].filter(Boolean).join(' · ')),
        h('td', { 'data-label': 'IP', class: 'caption' }, x.ip || '-'))) : [h('tr', {}, h('td', { colspan: 5, class: 'muted' }, 'Tiada rekod.'))]));
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      pager.replaceChildren(h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, '‹ Sebelum'),
        h('span', { class: 'caption' }, `Halaman ${st.page} / ${pages} · ${d.total} rekod`),
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Seterus ›'));
    } catch (e) { alert.show(e.message); }
  }
  const reset = () => { st.page = 1; load(); };
  let t; pengguna.addEventListener('input', () => { clearTimeout(t); t = setTimeout(reset, 400); });
  [tindakan, dari, hingga].forEach((x) => x.addEventListener('change', reset));
  const f = (l, id, el) => h('div', { class: 'field' }, h('label', { for: id }, l), el);
  mount(main, h('h1', {}, 'Audit Log'), h('p', { class: 'caption' }, 'Rekod hanya tambah. Tiada kata laluan, token atau IC penuh disimpan.'), alert,
    h('div', { class: 'filter-grid card' }, f('Tindakan', 'a-t', tindakan), f('Pengguna', 'a-u', pengguna), f('Dari', 'a-d', dari), f('Hingga', 'a-h', hingga)),
    h('div', { class: 'table-wrap mt' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Masa', 'Pengguna', 'Tindakan', 'Butiran', 'IP'].map((x) => h('th', {}, x)))), tbody)), pager);
  load();
}
