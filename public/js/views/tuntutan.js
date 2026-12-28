// S-19 Senarai Tuntutan, S-20 Borang Tuntutan, S-21 Butiran & Kelulusan.
import { h, mount, alertBox, busy, toast, badge, fmtDate, field, modal, ROLE_LABEL } from '../ui.js';
import { api } from '../api.js';
import { fileToPayload } from '../files.js';
import { rmText } from './kadar-yuran.js';
import { fileLinks } from './aduan.js';
import { pilihAkaun } from './buku.js';

const KIND = { Draf: 'muted', Dihantar: 'info', Disemak: 'info', Disahkan: 'warning', Diluluskan: 'success', Ditolak: 'danger', Dibayar: 'success' };
const STAFF = ['admin', 'ydp', 'su', 'bendahari'];
const TINDAKAN_LABEL = { Hantar: 'Dihantar', Semak: 'Disemak', Pulang: 'Dipulangkan', Sahkan: 'Disahkan', Lulus: 'Diluluskan', Tolak: 'Ditolak', Bayar: 'Bayaran direkod' };
const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

export async function renderTuntutan(main, ctx, params = []) {
  if (params[0] === 'baru') return renderForm(main, ctx, null);
  if (params[0] && params[1] === 'ubah') return renderForm(main, ctx, params[0]);
  if (params[0]) return renderDetail(main, ctx, params[0]);
  const u = ctx.state.user;
  const staff = STAFF.includes(u.role);
  const hq = new URLSearchParams(location.hash.split('?')[1] || '');
  const st = { skop: staff && hq.get('skop') !== 'saya' ? 'semua' : 'saya', status: staff && u.role !== 'admin' && hq.get('skop') !== 'saya' ? 'menunggu' : '', page: 1 };
  const tbody = h('tbody'); const pager = h('div', { class: 'pager' }); const alert = alertBox();
  const thead = h('thead');
  const status = h('select', { class: 'input', 'aria-label': 'Status' },
    staff ? h('option', { value: 'menunggu', selected: st.status === 'menunggu' }, 'Menunggu tindakan saya') : null,
    h('option', { value: '', selected: st.status === '' }, 'Semua status'), Object.keys(KIND).map((s) => h('option', { value: s }, s)));
  const tabs = staff && u.member_id ? h('div', { class: 'tabs', role: 'tablist' },
    ['semua', 'saya'].map((k) => h('button', { class: 'tab' + (st.skop === k ? ' active' : ''), role: 'tab', 'aria-selected': String(st.skop === k), onclick: (e) => {
      st.skop = k; st.page = 1; st.status = ''; status.value = '';
      tabs.querySelectorAll('.tab').forEach((t) => { t.classList.toggle('active', t === e.currentTarget); t.setAttribute('aria-selected', String(t === e.currentTarget)); });
      status.querySelector('option[value="menunggu"]')?.toggleAttribute('hidden', k === 'saya');
      load();
    } }, k === 'semua' ? 'Semua tuntutan' : 'Tuntutan saya'))) : null;
  async function load() {
    const p = new URLSearchParams({ page: st.page }); if (st.status) p.set('status', st.status); if (st.skop === 'saya') p.set('skop', 'saya');
    try {
      const d = await api('/claims?' + p);
      const cols = ['No. / Tarikh', 'Jenis', d.staff ? 'Pemohon' : null, 'Jumlah', 'Status'].filter(Boolean);
      thead.replaceChildren(h('tr', {}, cols.map((x) => h('th', {}, x))));
      tbody.replaceChildren(...(d.items.length ? d.items.map((c) => h('tr', { class: 'clickable', onclick: () => ctx.go('tuntutan/' + c.id) },
        h('td', { 'data-label': 'No.' }, h('a', { href: '#/tuntutan/' + c.id }, c.no_tuntutan), h('div', { class: 'caption' }, fmtDate(c.updated_at))),
        h('td', { 'data-label': 'Jenis' }, c.jenis),
        d.staff ? h('td', { 'data-label': 'Pemohon' }, c.pemohon, h('div', { class: 'caption' }, c.daerah || '')) : null,
        h('td', { 'data-label': 'Jumlah' }, c.jumlah_diluluskan_sen != null ? rmText(c.jumlah_diluluskan_sen) : rmText(c.jumlah_dituntut_sen)),
        h('td', { 'data-label': 'Status' }, badge(c.status, KIND[c.status]))))
        : [h('tr', {}, h('td', { colspan: cols.length, class: 'muted' }, st.status === 'menunggu' ? 'Tiada tuntutan menunggu tindakan anda.' : 'Tiada tuntutan.'))]));
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      pager.replaceChildren(h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, '‹ Sebelum'),
        h('span', { class: 'caption' }, `Halaman ${st.page} / ${pages} · ${d.total} tuntutan`),
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Seterus ›'));
    } catch (e) { alert.show(e.message); }
  }
  status.addEventListener('change', () => { st.status = status.value; st.page = 1; load(); });
  mount(main, h('div', { class: 'page-head' }, h('h1', {}, 'Tuntutan'), u.member_id ? h('a', { class: 'btn btn-primary', href: '#/tuntutan/baru' }, '+ Tuntutan baharu') : null),
    tabs, alert, h('div', { class: 'toolbar' }, status),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, thead, tbody)), pager);
  load();
}

async function renderForm(main, ctx, id) {
  if (!ctx.state.user.member_id) { mount(main, h('h1', {}, 'Tuntutan'), h('p', { class: 'muted' }, 'Akaun anda tidak dipautkan kepada rekod guru.')); return; }
  const [jt, sedia] = await Promise.all([api('/claim-types'), id ? api('/claims/' + id) : null]);
  const c = sedia && sedia.tuntutan;
  if (c && c.status !== 'Draf') return renderDetail(main, ctx, id);
  const types = jt.items;
  const alert = alertBox();
  const jenis = h('select', { class: 'input', id: 'jenis', required: true }, h('option', { value: '' }, 'Pilih jenis tuntutan'),
    types.map((t) => h('option', { value: t.id, selected: c && c.claim_type_id === t.id }, t.nama)));
  const info = h('div', { class: 'note hidden' });
  const tarikh = field({ label: 'Tarikh kejadian', name: 'tarikh', type: 'date', required: true, attrs: { max: today(), value: c ? c.tarikh_kejadian : '' } });
  const ta = h('textarea', { class: 'input', id: 'butiran', rows: 5, maxlength: 3000, required: true }, c ? c.butiran : '');
  const butErr = h('div', { class: 'field-error hidden' });
  const jumlah = field({ label: 'Jumlah dituntut (RM)', name: 'jumlah', type: 'number', attrs: { min: 0, step: '0.01', inputmode: 'decimal', value: c && c.jumlah_dituntut_sen != null ? (c.jumlah_dituntut_sen / 100).toFixed(2) : '' }, hint: 'Biarkan kosong jika tidak pasti. Kadar tetap (jika ada) akan digunakan.' });
  const lamp = field({ label: 'Dokumen sokongan', name: 'lampiran', type: 'file', attrs: { accept: 'image/jpeg,image/png,application/pdf', multiple: true }, hint: 'Gambar atau PDF, maks 2 MB setiap fail, sehingga 5 fail.' });
  const sedia_lamp = h('div');
  const setuju = h('input', { type: 'checkbox', id: 'setuju-k' });
  const setujuBox = h('div', { class: 'consent hidden' }, h('label', { for: 'setuju-k', class: 'check-row' }, setuju,
    h('span', {}, 'Saya bersetuju dokumen berkaitan kesihatan (cth surat hospital, sijil kematian) diproses oleh Setiausaha, Bendahari dan YDP hanya untuk menilai tuntutan ini.')));
  const cur = () => types.find((t) => String(t.id) === jenis.value);
  function onJenis() {
    const t = cur();
    info.classList.toggle('hidden', !t);
    if (t) info.replaceChildren(
      t.kadar_tetap_sen != null ? h('div', {}, h('strong', {}, 'Kadar: '), rmText(t.kadar_tetap_sen)) : null,
      t.had_maksimum_sen != null ? h('div', {}, h('strong', {}, 'Had maksimum: '), rmText(t.had_maksimum_sen)) : null,
      h('div', {}, h('strong', {}, 'Syarat: '), t.syarat || 'Akan dimaklumkan oleh persatuan.'),
      h('div', {}, h('strong', {}, 'Dokumen diperlukan: '), t.dokumen_diperlukan || 'Sebarang dokumen sokongan.'));
    jumlah.classList.toggle('hidden', !!(t && t.kadar_tetap_sen != null));
    setujuBox.classList.toggle('hidden', !(t && t.perlu_persetujuan_kesihatan));
  }
  jenis.addEventListener('change', onJenis); onJenis();
  function showExisting() {
    if (!sedia || !sedia.lampiran.length) return sedia_lamp.replaceChildren();
    sedia_lamp.replaceChildren(h('div', { class: 'caption' }, 'Lampiran sedia ada:'), h('ul', { class: 'file-list' }, sedia.lampiran.map((f) => h('li', {},
      h('a', { href: '/api/files/' + f.id, target: '_blank', rel: 'noopener' }, f.nama_asal || 'lampiran'), ' ',
      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': 'Buang ' + (f.nama_asal || 'lampiran'), onclick: async (e) => {
        await busy(e.currentTarget, async () => { try { await api(`/claims/${id}/lampiran/${f.id}`, { method: 'DELETE', body: {} }); sedia.lampiran = sedia.lampiran.filter((x) => x.id !== f.id); showExisting(); } catch (err) { toast(err.message, 'error'); } });
      } }, 'Buang')))));
  }
  showExisting();
  const simpan = h('button', { class: 'btn btn-secondary', type: 'button' }, 'Simpan draf');
  const hantar = h('button', { class: 'btn btn-primary btn-main', type: 'submit' }, 'Hantar tuntutan');
  const form = h('form', { class: 'card', novalidate: true }, alert,
    h('div', { class: 'field' }, h('label', { for: 'jenis' }, 'Jenis tuntutan ', h('span', { class: 'req' }, '*')), jenis), info,
    tarikh, h('div', { class: 'field' }, h('label', { for: 'butiran' }, 'Butiran ', h('span', { class: 'req' }, '*')), ta, butErr),
    jumlah, sedia_lamp, lamp, setujuBox,
    h('div', { class: 'actions' }, hantar, simpan, h('a', { class: 'btn btn-ghost', href: id ? '#/tuntutan/' + id : '#/tuntutan' }, 'Batal')));

  async function save(send) {
    alert.show(''); tarikh.setError(''); jumlah.setError(''); butErr.classList.add('hidden');
    const t = cur();
    if (!t) return alert.show('Sila pilih jenis tuntutan.');
    if (t.perlu_persetujuan_kesihatan && !setuju.checked) return alert.show('Sila tandakan persetujuan data kesihatan.');
    const files = [...lamp.input.files];
    const sediaN = sedia ? sedia.lampiran.length : 0;
    if (files.length + sediaN > 5) return alert.show('Maksimum 5 lampiran.');
    if (send && files.length + sediaN === 0) return alert.show('Sila lampirkan sekurang-kurangnya satu dokumen sokongan.');
    const body = { claim_type_id: t.id, tarikh_kejadian: tarikh.input.value, butiran: ta.value, jumlah_dituntut: jumlah.input.value, persetujuan_kesihatan: setuju.checked };
    let cid = id; let saved = false;
    try {
      const payloads = [];
      for (const f of files) payloads.push(await fileToPayload(f));
      if (!cid) {
        const r = await api('/claims', { method: 'POST', body: { ...body, lampiran: payloads.shift() } });
        cid = r.id; id = cid; saved = true; history.replaceState(null, '', '#/tuntutan/' + cid + '/ubah');
      } else {
        await api('/claims/' + cid, { method: 'PUT', body });
      }
      saved = true;
      for (const p of payloads) await api(`/claims/${cid}/lampiran`, { method: 'POST', body: { lampiran: p, persetujuan_kesihatan: setuju.checked } });
      lamp.input.value = '';
      if (send) { await api(`/claims/${cid}/tindakan`, { method: 'POST', body: { tindakan: 'Hantar' } }); toast('Tuntutan dihantar.'); }
      else toast('Draf disimpan.');
      ctx.go('tuntutan/' + cid);
    } catch (err) {
      const r = err.data && err.data.ralat;
      if (r) { tarikh.setError(r.tarikh_kejadian); jumlah.setError(r.jumlah_dituntut); if (r.butiran) { butErr.textContent = r.butiran; butErr.classList.remove('hidden'); } }
      alert.show(err.message + (saved ? ' Draf telah disimpan; anda boleh cuba lagi.' : ''));
    }
  }
  simpan.addEventListener('click', () => busy(simpan, () => save(false)));
  form.addEventListener('submit', (e) => { e.preventDefault(); busy(hantar, () => save(true)); });
  mount(main, h('a', { href: '#/tuntutan', class: 'back' }, '‹ Tuntutan'), h('h1', {}, c ? `Ubah ${c.no_tuntutan}` : 'Tuntutan Baharu'),
    c && sedia.sejarah.length && sedia.sejarah[sedia.sejarah.length - 1].tindakan === 'Pulang' ? h('div', { class: 'alert alert-warning' }, 'Dipulangkan oleh Setiausaha: ', sedia.sejarah[sedia.sejarah.length - 1].catatan || '') : null,
    form);
}

function actionModal(ctx, id, c, tindakan, reload) {
  const alert = alertBox();
  const cat = h('textarea', { class: 'input', id: 'cat-t', rows: 3, maxlength: 1000 });
  const parts = [alert];
  let jumlah, tarikh, ruj, akaun;
  if (tindakan === 'Lulus') {
    const def = c.jumlah_dituntut_sen != null ? (c.jumlah_dituntut_sen / 100).toFixed(2) : '';
    jumlah = field({ label: 'Jumlah diluluskan (RM)', name: 'jl', type: 'number', required: true, attrs: { min: 0.01, step: '0.01', value: def, inputmode: 'decimal' },
      hint: c.had_maksimum_sen != null ? `Had maksimum ${rmText(c.had_maksimum_sen)}` : null });
    parts.push(jumlah);
  }
  if (tindakan === 'Bayar') {
    tarikh = field({ label: 'Tarikh bayaran', name: 'bt', type: 'date', required: true, attrs: { max: today(), value: today() } });
    ruj = field({ label: 'Rujukan bayaran', name: 'br', required: true, attrs: { maxlength: 100 }, hint: 'Cth no. transaksi IBG/DuitNow atau no. cek.' });
    akaun = pilihAkaun('b-akaun-t', 'Dibayar dari');
    parts.push(h('p', {}, `Jumlah diluluskan: ${rmText(c.jumlah_diluluskan_sen)}`), tarikh, akaun, ruj);
  }
  const wajib = tindakan === 'Pulang' || tindakan === 'Tolak';
  parts.push(h('div', { class: 'field' }, h('label', { for: 'cat-t' }, wajib ? 'Sebab ' : 'Catatan (pilihan)', wajib ? h('span', { class: 'req' }, '*') : null), cat));
  const label = { Semak: 'Tandakan disemak', Pulang: 'Pulangkan kepada guru', Sahkan: 'Sahkan', Lulus: 'Luluskan', Tolak: 'Tolak tuntutan', Bayar: 'Rekod bayaran' }[tindakan];
  modal({ title: `${label}: ${c.no_tuntutan}`, body: h('div', {}, parts), actions: [
    { label: 'Batal', onClick: (close) => close() },
    { label, class: tindakan === 'Tolak' ? 'btn-danger' : 'btn-primary', onClick: (close, btn) => busy(btn, async () => {
      try {
        await api(`/claims/${id}/tindakan`, { method: 'POST', body: { tindakan, catatan: cat.value, jumlah_diluluskan: jumlah && jumlah.input.value, bayar_tarikh: tarikh && tarikh.input.value, bayar_rujukan: ruj && ruj.input.value, bayar_akaun: akaun && akaun.input.value } });
        close(); toast(`${c.no_tuntutan}: ${TINDAKAN_LABEL[tindakan]}.`); reload();
      } catch (e) { alert.show(e.message); }
    }) },
  ] });
}

async function renderDetail(main, ctx, id) {
  const d = await api('/claims/' + id);
  const c = d.tuntutan;
  const reload = () => { main.replaceChildren(); renderDetail(main, ctx, id); };
  const rows = [['No. tuntutan', c.no_tuntutan], ['Jenis', c.jenis], ['Status', badge(c.status, KIND[c.status])], ['Tarikh kejadian', fmtDate(c.tarikh_kejadian)],
    ['Jumlah dituntut', rmText(c.jumlah_dituntut_sen)]];
  if (c.jumlah_diluluskan_sen != null) rows.push(['Jumlah diluluskan', rmText(c.jumlah_diluluskan_sen)]);
  if (c.bayar_tarikh) rows.push(['Dibayar', `${fmtDate(c.bayar_tarikh)} · ${c.bayar_rujukan}`]);
  let pemohon = null;
  if (d.staff && !d.sendiri) {
    pemohon = h('section', { class: 'card' }, h('h2', {}, 'Pemohon'), h('dl', { class: 'dl' },
      [['Nama', c.pemohon], ['No. IC', c.ic], ['Daerah', c.daerah || '-'], ['Telefon', c.telefon || '-']].flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
      d.yuran ? h('div', { class: 'mt' }, h('h3', {}, 'Status yuran'), d.yuran.bulan_tertunggak > 0
        ? h('div', { class: 'alert alert-warning' }, `Tunggakan ${d.yuran.bulan_tertunggak} bulan (${rmText(d.yuran.tunggakan_sen)}) sehingga bulan ini.`)
        : h('div', { class: 'alert alert-success' }, 'Tiada tunggakan yuran sehingga bulan ini.'),
      d.yuran.bulan_menunggu > 0 ? h('p', { class: 'caption' }, `${d.yuran.bulan_menunggu} bulan sedang menunggu pengesahan bayaran.`) : null) : null);
  }
  const btnCls = { Tolak: 'btn-danger', Pulang: 'btn-secondary' };
  const acts = d.boleh.filter((t) => t !== 'Hantar').map((t) => h('button', { class: `btn ${btnCls[t] || 'btn-primary'}`, onclick: () => actionModal(ctx, id, c, t, reload) },
    { Semak: 'Semak (lengkap)', Pulang: 'Pulang kepada guru', Sahkan: 'Sahkan', Lulus: 'Lulus', Tolak: 'Tolak', Bayar: 'Rekod bayaran' }[t]));
  if (d.sendiri && c.status === 'Draf') {
    acts.unshift(h('a', { class: 'btn btn-primary', href: `#/tuntutan/${id}/ubah` }, 'Ubah / Hantar'));
  }
  const peringkat = { Dihantar: 'Menunggu semakan Setiausaha', Disemak: 'Menunggu pengesahan Bendahari', Disahkan: 'Menunggu kelulusan YDP', Diluluskan: 'Menunggu bayaran oleh Bendahari' }[c.status];
  mount(main, h('a', { href: '#/tuntutan', class: 'back' }, '‹ Tuntutan'), h('h1', {}, `${c.jenis} · ${c.no_tuntutan}`),
    peringkat ? h('p', { class: 'caption' }, peringkat) : null,
    acts.length ? h('div', { class: 'actions' }, acts) : null,
    h('div', { class: 'grid-2' },
      h('section', { class: 'card' }, h('dl', { class: 'dl' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
        h('h3', { class: 'mt' }, 'Butiran'), h('p', { class: 'pre' }, c.butiran || '-'), h('h3', {}, 'Lampiran'), fileLinks(d.lampiran)),
      h('div', {}, pemohon,
        h('section', { class: 'card' + (pemohon ? ' mt' : '') }, h('h2', {}, 'Sejarah'), d.sejarah.length ? h('ol', { class: 'timeline' }, d.sejarah.map((e) => h('li', {},
          h('strong', {}, TINDAKAN_LABEL[e.tindakan] || e.tindakan), h('div', { class: 'caption' }, `${e.oleh || '-'} (${ROLE_LABEL[e.role] || e.role || ''}) · ${fmtDate(e.masa, true)}`),
          e.catatan ? h('div', { class: 'pre' }, e.catatan) : null))) : h('p', { class: 'muted' }, 'Belum dihantar.')))));
}
