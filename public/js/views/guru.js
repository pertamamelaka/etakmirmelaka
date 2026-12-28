// S-05 Senarai Guru, S-06 Profil Guru, S-07 Tambah/Edit Guru. Profil Saya (guru) guna S-06 yang sama.
import { h, mount, alertBox, busy, toast, modal, badge, fmtDate, field, ROLE_LABEL } from '../ui.js';
import { api } from '../api.js';
import { uploadFile } from '../files.js';
import { medanAlamat, kotakTiadaEmel } from './borang-ahli.js';

const STATUS = ['Aktif', 'Berhenti', 'Pencen', 'Meninggal Dunia'];
const STATUS_KIND = { Aktif: 'success', Berhenti: 'muted', Pencen: 'info', 'Meninggal Dunia': 'muted' };
const EDIT = ['admin', 'su'];
let daerahCache = null;

export async function getDaerah() {
  if (!daerahCache) daerahCache = (await api('/daerah')).items;
  return daerahCache;
}

export function statusBadge(s) { return badge(s, STATUS_KIND[s] || 'muted'); }

export async function renderGuru(main, ctx, params = []) {
  const [id, act] = params;
  if (!id) return renderList(main, ctx);
  if (id === 'baru') return renderForm(main, ctx, null);
  if (act === 'edit') return renderForm(main, ctx, id);
  return renderProfile(main, ctx, id);
}

export async function renderProfil(main, ctx) {
  return renderProfile(main, ctx, ctx.state.user.member_id, true);
}

// ---------- S-05 ----------
async function renderList(main, ctx) {
  const u = ctx.state.user;
  const st = { q: '', daerah_id: '', status: '', page: 1 };
  const alert = alertBox();
  const q = h('input', { class: 'input', type: 'search', placeholder: 'Cari nama atau No. IC', 'aria-label': 'Cari nama atau No. IC' });
  const daerah = h('select', { class: 'input', 'aria-label': 'Daerah' }, h('option', { value: '' }, 'Semua daerah'));
  const status = h('select', { class: 'input', 'aria-label': 'Status' }, h('option', { value: '' }, 'Semua status'), STATUS.map((s) => h('option', { value: s }, s)));
  const tbody = h('tbody');
  const pager = h('div', { class: 'pager' });
  const add = EDIT.includes(u.role) ? h('a', { class: 'btn btn-primary', href: '#/guru/baru' }, '+ Tambah guru') : null;

  async function load() {
    alert.show('');
    tbody.replaceChildren(h('tr', {}, h('td', { colspan: '5', class: 'muted' }, 'Memuatkan...')));
    const p = new URLSearchParams({ page: st.page });
    if (st.q) p.set('q', st.q);
    if (st.daerah_id) p.set('daerah_id', st.daerah_id);
    if (st.status) p.set('status', st.status);
    try {
      const d = await api('/members?' + p);
      if (!d.items.length) {
        const kosong = !st.q && !st.daerah_id && !st.status;
        tbody.replaceChildren(h('tr', {}, h('td', { colspan: '5', class: 'muted' },
          kosong ? 'Belum ada rekod guru. ' : 'Tiada rekod sepadan.',
          kosong && EDIT.includes(u.role) ? h('a', { href: '#/import-guru' }, 'Import senarai guru') : null)));
      } else {
        tbody.replaceChildren(...d.items.map((m) => h('tr', { class: 'clickable', onclick: () => ctx.go('guru/' + m.id) },
          h('td', { 'data-label': 'Nama' }, h('a', { href: '#/guru/' + m.id }, m.nama)),
          h('td', { 'data-label': 'No. IC', class: 'num' }, m.ic_no),
          h('td', { 'data-label': 'Daerah' }, m.daerah),
          h('td', { 'data-label': 'Sekolah' }, m.sekolah || '-'),
          h('td', { 'data-label': 'Status' }, statusBadge(m.status), m.belum_lengkap && m.status === 'Aktif' ? [' ', badge('Belum lengkap', 'warning')] : null))));
      }
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      pager.replaceChildren(
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, '‹ Sebelum'),
        h('span', { class: 'caption' }, `Halaman ${st.page} / ${pages} · ${d.total} guru`),
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Seterus ›'));
    } catch (e) { alert.show(e.message); tbody.replaceChildren(); }
  }

  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value.trim(); st.page = 1; load(); }, 300); });
  daerah.addEventListener('change', () => { st.daerah_id = daerah.value; st.page = 1; load(); });
  status.addEventListener('change', () => { st.status = status.value; st.page = 1; load(); });

  mount(main,
    h('div', { class: 'page-head' }, h('h1', {}, 'Senarai Guru'), add),
    alert,
    h('div', { class: 'toolbar' }, q, daerah, status),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Nama', 'No. IC', 'Daerah', 'Sekolah', 'Status'].map((x) => h('th', {}, x)))), tbody)),
    pager);
  (await getDaerah()).forEach((d) => daerah.append(h('option', { value: d.id }, d.nama)));
  load();
}

// ---------- S-06 ----------
function photoBox(m, canUpload, onDone) {
  const img = m.gambar_file_id
    ? h('img', { class: 'avatar-lg', src: '/api/files/' + m.gambar_file_id, alt: 'Gambar ' + m.nama })
    : h('div', { class: 'avatar-lg avatar-empty', 'aria-hidden': 'true' }, (m.nama || '?').slice(0, 1));
  if (!canUpload) return h('div', { class: 'photo' }, img);
  const input = h('input', { type: 'file', accept: 'image/jpeg,image/png', class: 'hidden', 'aria-label': 'Pilih gambar' });
  const btn = h('button', { class: 'btn btn-secondary btn-sm' }, m.gambar_file_id ? 'Tukar gambar' : 'Muat naik gambar');
  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', () => busy(btn, async () => {
    const f = input.files[0];
    if (!f) return;
    try { await uploadFile(f, 'gambar', m.id); toast('Gambar dikemas kini.'); onDone(); }
    catch (e) { toast(e.message, 'error'); }
  }));
  return h('div', { class: 'photo' }, img, btn, input, h('div', { class: 'caption' }, 'JPEG/PNG, dimampat automatik.'));
}

const dash = (v) => (v === null || v === undefined || v === '' ? '-' : v);

async function renderProfile(main, ctx, id, self = false) {
  const u = ctx.state.user;
  const d = await api('/members/' + id);
  const m = d.member;
  const reload = () => { main.replaceChildren(); renderProfile(main, ctx, id, self); };
  const rows = [
    ['No. IC', m.ic_no], ['Daerah', m.daerah], ['Sekolah', dash(m.sekolah)], ['Jawatan', dash(m.jawatan)],
    ['Status', statusBadge(m.status)], m.tarikh_status ? ['Tarikh status', fmtDate(m.tarikh_status)] : null,
    ['Tarikh lantik', m.tarikh_lantik ? fmtDate(m.tarikh_lantik) : '-'], ['Mula yuran', fmtDate(m.tarikh_mula_yuran)],
  ];
  if ('no_telefon' in m) rows.push(['No. telefon', dash(m.no_telefon)], ['Email', dash(m.email)], ['Waris', dash(m.waris_nama)], ['Tel. waris', dash(m.waris_telefon)]);
  if ('alamat' in m) rows.push(['Alamat rumah', dash(m.alamat)]);
  if ('catatan' in m) rows.push(['Catatan', dash(m.catatan)]);
  if (d.akaun) rows.push(['Akaun', `${ROLE_LABEL[d.akaun.role]}${d.akaun.aktif ? '' : ' (dinyahaktif)'}${d.akaun.ada_gmail ? ' · Gmail dipautkan' : ''}`]);
  else if (!self && d.akaun === null && u.role !== 'guru') rows.push(['Akaun', 'Belum diaktifkan']);

  const actions = h('div', { class: 'actions' });
  if (d.boleh_edit) actions.append(h('a', { class: 'btn btn-primary', href: `#/guru/${id}/edit` }, 'Edit maklumat'));
  if (d.sendiri && !d.boleh_edit) {
    const b = h('button', { class: 'btn btn-primary' }, 'Kemas kini telefon, email dan alamat');
    b.addEventListener('click', () => selfEdit(m, reload));
    actions.append(b);
  }
  if (!self) actions.append(h('a', { class: 'btn btn-secondary', href: `#/jadual-yuran/guru/${id}` }, 'Lihat yuran'));

  mount(main,
    self ? null : h('a', { href: '#/guru', class: 'back' }, '‹ Senarai guru'),
    h('h1', {}, self ? 'Profil Saya' : m.nama),
    h('section', { class: 'card profile' },
      photoBox(m, d.boleh_edit || d.sendiri, reload),
      h('div', { class: 'profile-body' },
        self ? h('h2', {}, m.nama) : null,
        h('dl', { class: 'dl' }, rows.filter(Boolean).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
        actions)),
    self ? h('p', { class: 'caption' }, 'Nama, IC, daerah dan status hanya boleh dikemas kini oleh Setiausaha atau Admin. Hubungi mereka jika ada kesilapan.') : null);
}

function selfEdit(m, done) {
  const tel = field({ label: 'No. telefon', name: 'no_telefon', type: 'tel', attrs: { value: m.no_telefon || '', inputmode: 'numeric', autocomplete: 'tel' }, hint: 'Contoh: 0123456789' });
  const em = field({ label: 'Email', name: 'email', type: 'email', attrs: { value: m.email || '', autocomplete: 'email' } });
  const al = medanAlamat(m.alamat, { required: false });
  const alert = alertBox();
  modal({
    title: 'Kemas kini hubungan', body: h('div', {}, alert, tel, em, al),
    actions: [
      { label: 'Batal', class: 'btn-secondary', onClick: (close) => close() },
      { label: 'Simpan', class: 'btn-primary', onClick: (close, b) => busy(b, async () => {
        tel.setError(''); em.setError(''); al.setError('');
        try { await api('/members/' + m.id, { method: 'PUT', body: { no_telefon: tel.input.value, email: em.input.value, alamat: al.input.value } }); toast('Disimpan.'); close(); done(); }
        catch (e) { const r = e.data && e.data.ralat; if (r) { tel.setError(r.no_telefon); em.setError(r.email); al.setError(r.alamat); } else alert.show(e.message); }
      }) },
    ],
  });
}

// ---------- S-07 ----------
async function renderForm(main, ctx, id) {
  if (!EDIT.includes(ctx.state.user.role)) { main.append(h('h1', {}, 'Tiada kebenaran')); return; }
  const m = id ? (await api('/members/' + id)).member : { status: 'Aktif', tarikh_mula_yuran: '2020-01-01', ...(ctx.state.guruBaru || {}) }; // guruBaru: diisi dari Borang Maklumat Ahli
  ctx.state.guruBaru = null;
  const daerah = await getDaerah();
  const alert = alertBox();
  const F = {};
  const val = (k) => (m[k] === null || m[k] === undefined ? '' : String(m[k]));
  const add = (k, label, opts = {}) => (F[k] = field({ label, name: k, ...opts, attrs: { value: val(k), ...(opts.attrs || {}) } }));
  const selectField = (k, label, options, required) => {
    const sel = h('select', { class: 'input', id: 'f-' + k, name: k, required }, options.map(([v, t]) => h('option', { value: v, selected: String(v) === val(k) }, t)));
    const err = h('div', { class: 'field-error hidden' });
    const w = h('div', { class: 'field' }, h('label', { for: 'f-' + k }, label, required ? h('span', { class: 'req' }, ' *') : null), sel, err);
    w.input = sel; w.setError = (msg) => { err.textContent = msg || ''; err.classList.toggle('hidden', !msg); };
    return (F[k] = w);
  };
  add('nama', 'Nama penuh', { required: true, attrs: { maxlength: 150, autocomplete: 'off' } });
  add('ic_no', 'No. IC', { required: true, attrs: { inputmode: 'numeric', maxlength: 14 }, hint: '12 digit, tanpa sengkang.' });
  selectField('daerah_id', 'Daerah', [['', 'Pilih daerah'], ...daerah.map((d) => [d.id, d.nama])], true);
  add('sekolah', 'Sekolah'); add('jawatan', 'Jawatan');
  add('no_telefon', 'No. telefon', { type: 'tel', required: !id, attrs: { inputmode: 'numeric' } }); add('email', 'Email', { type: 'email', required: !id });
  const tiada = id ? null : kotakTiadaEmel(F.email, 'Tiada emel (akaun dibuka dengan kod WhatsApp)'); if (tiada) F.email.append(tiada);
  F.alamat = medanAlamat(val('alamat'), { required: !id });
  add('tarikh_lantik', 'Tarikh lantik', { type: 'date' });
  add('tarikh_mula_yuran', 'Tarikh mula yuran', { type: 'date', required: true, hint: 'Jadual yuran dijana mulai bulan ini.' });
  selectField('status', 'Status keahlian', STATUS.map((s) => [s, s]), true);
  add('tarikh_status', 'Tarikh status', { type: 'date', hint: 'Wajib jika bukan Aktif. Yuran selepas bulan ini dikecualikan automatik.' });
  add('waris_nama', 'Nama waris'); add('waris_telefon', 'Tel. waris', { type: 'tel', attrs: { inputmode: 'numeric' } });
  const cat = h('textarea', { class: 'input', id: 'f-catatan', rows: 3, maxlength: 1000 }, val('catatan'));
  F.catatan = h('div', { class: 'field' }, h('label', { for: 'f-catatan' }, 'Catatan dalaman'), cat); F.catatan.input = cat; F.catatan.setError = () => {};

  const toggleTarikh = () => F.tarikh_status.classList.toggle('hidden', F.status.input.value === 'Aktif');
  F.status.input.addEventListener('change', toggleTarikh); toggleTarikh();

  const save = h('button', { class: 'btn btn-primary btn-main', type: 'submit' }, id ? 'Simpan perubahan' : 'Tambah guru');
  const form = h('form', { class: 'card form-grid', novalidate: true },
    alert,
    h('div', { class: 'grid-2' }, Object.values(F)),
    h('div', { class: 'actions' }, save, h('a', { class: 'btn btn-secondary', href: id ? '#/guru/' + id : '#/guru' }, 'Batal')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(save, async () => {
      Object.values(F).forEach((f) => f.setError(''));
      alert.show('');
      const body = {};
      for (const [k, f] of Object.entries(F)) body[k] = f.input.value;
      if (tiada) body.tiada_emel = tiada.input.checked;
      try {
        const r = id ? await api('/members/' + id, { method: 'PUT', body }) : await api('/members', { method: 'POST', body });
        toast(id ? 'Maklumat guru dikemas kini.' : 'Guru ditambah.');
        ctx.go('guru/' + (id || r.id));
      } catch (err) {
        const r = err.data && err.data.ralat;
        if (r) { for (const [k, msg] of Object.entries(r)) F[k] && F[k].setError(msg); alert.show(err.message); }
        else alert.show(err.message);
      }
    });
  });
  mount(main, h('a', { href: id ? '#/guru/' + id : '#/guru', class: 'back' }, '‹ Kembali'), h('h1', {}, id ? 'Edit Guru' : 'Tambah Guru'), form);
}
