// S-22 Senarai Aduan, S-23 Borang Aduan, S-24 Butiran Aduan.
import { h, mount, alertBox, busy, toast, badge, fmtDate, field } from '../ui.js';
import { api } from '../api.js';
import { fileToPayload } from '../files.js';

const STAFF = ['admin', 'ydp', 'su'];
const KIND = { Baharu: 'info', 'Dalam Semakan': 'warning', Selesai: 'success' };

export async function renderAduan(main, ctx, params = []) {
  if (params[0] === 'baru') return renderForm(main, ctx);
  if (params[0]) return renderDetail(main, ctx, params[0]);
  const staff = STAFF.includes(ctx.state.user.role);
  const st = { status: '', page: 1 };
  const tbody = h('tbody'); const pager = h('div', { class: 'pager' }); const alert = alertBox();
  const status = h('select', { class: 'input', 'aria-label': 'Status' }, h('option', { value: '' }, 'Semua status'), Object.keys(KIND).map((s) => h('option', { value: s }, s)));
  async function load() {
    const p = new URLSearchParams({ page: st.page }); if (st.status) p.set('status', st.status);
    try {
      const d = await api('/complaints?' + p);
      tbody.replaceChildren(...(d.items.length ? d.items.map((c) => h('tr', { class: 'clickable', onclick: () => ctx.go('aduan/' + c.id) },
        h('td', { 'data-label': 'No.' }, h('a', { href: '#/aduan/' + c.id }, c.no_aduan), h('div', { class: 'caption' }, fmtDate(c.created_at))),
        h('td', { 'data-label': 'Tajuk' }, c.tajuk),
        staff ? h('td', { 'data-label': 'Pengadu' }, c.pengadu || '-', c.terhadap ? h('div', { class: 'caption' }, `Berkaitan: ${c.terhadap}`) : null) : null,
        h('td', { 'data-label': 'Status' }, badge(c.status, KIND[c.status])))) : [h('tr', {}, h('td', { colspan: 4, class: 'muted' }, 'Tiada aduan.'))]));
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      pager.replaceChildren(h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, '‹ Sebelum'),
        h('span', { class: 'caption' }, `Halaman ${st.page} / ${pages} · ${d.total} aduan`),
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Seterus ›'));
    } catch (e) { alert.show(e.message); }
  }
  status.addEventListener('change', () => { st.status = status.value; st.page = 1; load(); });
  mount(main, h('div', { class: 'page-head' }, h('h1', {}, 'Aduan'), h('a', { class: 'btn btn-primary', href: '#/aduan/baru' }, '+ Hantar aduan')),
    staff ? h('p', { class: 'caption' }, 'Maklumat aduan adalah sulit. Setiap kali aduan dibuka direkod dalam audit log.') : h('p', { class: 'caption' }, 'Aduan anda hanya dilihat oleh YDP, Setiausaha dan Admin.'),
    alert, h('div', { class: 'toolbar' }, status),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['No. aduan', 'Tajuk', staff ? 'Pengadu' : null, 'Status'].filter(Boolean).map((x) => h('th', {}, x)))), tbody)), pager);
  load();
}

async function renderForm(main, ctx) {
  const staff = STAFF.includes(ctx.state.user.role);
  const alert = alertBox();
  const tajuk = field({ label: 'Tajuk', name: 'tajuk', required: true, attrs: { maxlength: 150 } });
  const ta = h('textarea', { class: 'input', id: 'butiran', rows: 6, maxlength: 5000, required: true });
  const butErr = h('div', { class: 'field-error hidden' });
  const lamp = field({ label: 'Lampiran (pilihan)', name: 'lampiran', type: 'file', attrs: { accept: 'image/jpeg,image/png,application/pdf' }, hint: 'Gambar atau PDF, maks 2 MB.' });
  let terhadap = null; let picker = null;
  if (staff) {
    const q = h('input', { class: 'input', type: 'search', placeholder: 'Cari nama atau IC guru berkaitan (pilihan)', 'aria-label': 'Guru berkaitan' });
    const list = h('div', { class: 'pick-list' }); const chosen = h('div', { class: 'caption' });
    let t;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => {
      if (q.value.trim().length < 3) return list.replaceChildren();
      const d = await api('/members?q=' + encodeURIComponent(q.value.trim()));
      list.replaceChildren(...d.items.slice(0, 8).map((m) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => { terhadap = m.id; chosen.textContent = `Dipilih: ${m.nama} (${m.daerah})`; list.replaceChildren(); q.value = ''; } }, `${m.nama} · ${m.daerah}`)));
    }, 300); });
    picker = h('div', { class: 'field' }, h('label', {}, 'Guru berkaitan (pilihan)'), q, list, chosen);
  }
  const send = h('button', { class: 'btn btn-primary btn-main', type: 'submit' }, 'Hantar aduan');
  const form = h('form', { class: 'card', novalidate: true }, alert, tajuk,
    h('div', { class: 'field' }, h('label', { for: 'butiran' }, 'Butiran ', h('span', { class: 'req' }, '*')), ta, butErr), picker, lamp,
    h('div', { class: 'actions' }, send, h('a', { class: 'btn btn-secondary', href: '#/aduan' }, 'Batal')));
  form.addEventListener('submit', (e) => { e.preventDefault(); busy(send, async () => {
    alert.show(''); tajuk.setError(''); butErr.classList.add('hidden');
    try {
      const body = { tajuk: tajuk.input.value, butiran: ta.value, terhadap_member_id: terhadap };
      const f = lamp.input.files[0]; if (f) body.lampiran = await fileToPayload(f);
      const r = await api('/complaints', { method: 'POST', body });
      toast(`Aduan ${r.no_aduan} dihantar.`); ctx.go('aduan/' + r.id);
    } catch (err) {
      const r = err.data && err.data.ralat;
      if (r) { tajuk.setError(r.tajuk); if (r.butiran) { butErr.textContent = r.butiran; butErr.classList.remove('hidden'); } }
      alert.show(err.message);
    }
  }); });
  mount(main, h('a', { href: '#/aduan', class: 'back' }, '‹ Aduan'), h('h1', {}, 'Hantar Aduan'), form);
}

export function fileLinks(files) {
  return files.length ? h('ul', { class: 'file-list' }, files.map((f) => h('li', {}, h('a', { href: '/api/files/' + f.id, target: '_blank', rel: 'noopener' }, f.nama_asal || 'lampiran'), h('span', { class: 'caption' }, ` (${Math.round(f.saiz / 1024)} KB)`)))) : h('p', { class: 'muted' }, 'Tiada lampiran.');
}

async function renderDetail(main, ctx, id) {
  const d = await api('/complaints/' + id);
  const c = d.aduan;
  const rows = [['No. aduan', c.no_aduan], ['Tarikh', fmtDate(c.created_at, true)], ['Status', badge(c.status, KIND[c.status])]];
  if (d.staff) rows.push(['Pengadu', c.pengadu || '-'], ['Guru berkaitan', c.terhadap ? `${c.terhadap} (${c.terhadap_ic})` : '-'], ['Kemas kini', c.dikemaskini_oleh ? `${c.dikemaskini_oleh} · ${fmtDate(c.updated_at, true)}` : '-']);
  let manage = null;
  if (d.staff) {
    const sel = h('select', { class: 'input', id: 'st' }, Object.keys(KIND).map((s) => h('option', { value: s, selected: s === c.status }, s)));
    const cat = h('textarea', { class: 'input', id: 'cat', rows: 4, maxlength: 3000 }, c.catatan_dalaman || '');
    const save = h('button', { class: 'btn btn-primary' }, 'Simpan');
    save.addEventListener('click', () => busy(save, async () => {
      try { await api('/complaints/' + id, { method: 'PUT', body: { status: sel.value, catatan_dalaman: cat.value } }); toast('Disimpan.'); main.replaceChildren(); renderDetail(main, ctx, id); }
      catch (e) { toast(e.message, 'error'); }
    }));
    manage = h('section', { class: 'card mt' }, h('h2', {}, 'Tindakan'), h('div', { class: 'field' }, h('label', { for: 'st' }, 'Status'), sel),
      h('div', { class: 'field' }, h('label', { for: 'cat' }, 'Catatan dalaman (tidak dilihat pengadu)'), cat), save);
  }
  mount(main, h('a', { href: '#/aduan', class: 'back' }, '‹ Aduan'), h('h1', {}, c.tajuk),
    h('section', { class: 'card' }, h('dl', { class: 'dl' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
      h('h3', { class: 'mt' }, 'Butiran'), h('p', { class: 'pre' }, c.butiran), h('h3', {}, 'Lampiran'), fileLinks(d.lampiran)),
    manage);
}
