// S-26 Urus Pengguna & Kod Aktivasi (admin).
import { h, alertBox, busy, toast, modal, badge, fmtDate, downloadCsv, ROLE_LABEL } from '../ui.js';
import { api } from '../api.js';

function statusAkaun(r) {
  if (r.user_id) return r.aktif ? badge('Aktif', 'success') : badge('Dinyahaktif', 'muted');
  if (r.dijemput_pada) return badge(`Dijemput ${fmtDate(r.dijemput_pada)}`, 'info');
  if (r.kod_sah_hingga) return badge(`Kod sah hingga ${fmtDate(r.kod_sah_hingga)}`, 'warning');
  return badge('Tiada akaun', 'danger');
}

export async function renderPengguna(main, ctx) {
  const state = { q: '', daerah_id: '', akaun: '', page: 1, selected: new Set() };
  const alert = alertBox();
  const q = h('input', { class: 'input', type: 'search', placeholder: 'Cari nama atau No. IC', 'aria-label': 'Cari nama atau No. IC' });
  const daerah = h('select', { class: 'input', 'aria-label': 'Daerah' }, h('option', { value: '' }, 'Semua daerah'));
  const akaun = h('select', { class: 'input', 'aria-label': 'Status akaun' },
    [['', 'Semua status akaun'], ['tiada', 'Tiada akaun'], ['tiada-emel', 'Tiada akaun & tiada emel'], ['kod', 'Kod belum digunakan'], ['aktif', 'Aktif'], ['nyahaktif', 'Dinyahaktif']].map(([v, t]) => h('option', { value: v }, t)));
  const genBtn = h('button', { class: 'btn btn-secondary', disabled: true }, 'Jana kod untuk dipilih (0)');
  const invBtn = h('button', { class: 'btn btn-primary', disabled: true }, 'Hantar jemputan emel (0)');
  const invAll = h('button', { class: 'btn btn-primary' }, 'Jemput semua yang belum dijemput');
  const emelNota = h('div');
  let emelSedia = false;
  const tbody = h('tbody');
  const pager = h('div', { class: 'pager' });
  const others = h('div');

  const updateGen = () => { const n = state.selected.size; genBtn.disabled = n === 0; genBtn.textContent = `Jana kod untuk dipilih (${n})`; invBtn.disabled = n === 0 || !emelSedia; invBtn.textContent = `Hantar jemputan emel (${n})`; };

  async function changeRole(r, sel) {
    try { await api(`/admin/users/${r.user_id}/role`, { method: 'POST', body: { role: sel.value } }); toast(`Role ${r.nama} ditukar kepada ${ROLE_LABEL[sel.value]}.`); r.role = sel.value; }
    catch (e) { toast(e.message, 'error'); sel.value = r.role; }
  }
  async function toggleActive(r, btn) {
    await busy(btn, async () => {
      try { await api(`/admin/users/${r.user_id}/aktif`, { method: 'POST', body: { aktif: !r.aktif } }); toast(r.aktif ? 'Akaun dinyahaktifkan.' : 'Akaun diaktifkan.'); load(); loadOthers(); }
      catch (e) { toast(e.message, 'error'); }
    });
  }
  const roleSelect = (r) => {
    const sel = h('select', { class: 'input input-sm', 'aria-label': `Role ${r.nama}` }, Object.entries(ROLE_LABEL).map(([v, t]) => h('option', { value: v, selected: v === r.role }, t)));
    sel.addEventListener('change', () => changeRole(r, sel));
    return sel;
  };
  const activeBtn = (r) => { const b = h('button', { class: `btn btn-sm ${r.aktif ? 'btn-secondary' : 'btn-primary'}` }, r.aktif ? 'Nyahaktif' : 'Aktifkan'); b.addEventListener('click', () => toggleActive(r, b)); return b; };

  async function load() {
    alert.show('');
    tbody.replaceChildren(h('tr', {}, h('td', { colspan: '7', class: 'muted' }, 'Memuatkan...')));
    const p = new URLSearchParams({ page: state.page });
    if (state.q) p.set('q', state.q);
    if (state.daerah_id) p.set('daerah_id', state.daerah_id);
    if (state.akaun) p.set('akaun', state.akaun);
    try {
      const d = await api('/admin/users?' + p);
      emelSedia = !!d.emel_sedia; invAll.disabled = !emelSedia; updateGen();
      emelNota.replaceChildren(emelSedia ? '' : h('div', { class: 'alert alert-info' }, 'Penghantaran emel belum dikonfigurasi (Tetapan > Emel). Buat masa ini guna kod aktivasi WhatsApp.'));
      if (!d.items.length) {
        tbody.replaceChildren(h('tr', {}, h('td', { colspan: '7', class: 'muted' }, d.total === 0 && !state.q && !state.daerah_id && !state.akaun ? 'Belum ada rekod guru. Import senarai guru dalam Fasa 2 (S-08).' : 'Tiada rekod sepadan.')));
      } else {
        tbody.replaceChildren(...d.items.map((r) => {
          const cb = h('input', { type: 'checkbox', 'aria-label': `Pilih ${r.nama}`, checked: state.selected.has(r.member_id) });
          cb.addEventListener('change', () => { cb.checked ? state.selected.add(r.member_id) : state.selected.delete(r.member_id); updateGen(); });
          return h('tr', {},
            h('td', { 'data-label': 'Pilih' }, cb),
            h('td', { 'data-label': 'Nama' }, h('strong', {}, r.nama), r.emel_ahli ? h('div', { class: 'caption' }, r.emel_ahli) : h('div', { class: 'caption' }, 'Tiada emel'), r.ada_gmail ? h('div', { class: 'caption' }, 'Gmail dipautkan') : null),
            h('td', { 'data-label': 'No. IC', class: 'num' }, r.ic_no),
            h('td', { 'data-label': 'Daerah' }, r.daerah),
            h('td', { 'data-label': 'Akaun' }, statusAkaun(r)),
            h('td', { 'data-label': 'Role' }, r.user_id ? roleSelect(r) : '-'),
            h('td', { 'data-label': 'Tindakan' }, r.user_id ? activeBtn(r) : null));
        }));
      }
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      const prev = h('button', { class: 'btn btn-secondary btn-sm', disabled: state.page <= 1, onclick: () => { state.page--; load(); } }, '‹ Sebelum');
      const next = h('button', { class: 'btn btn-secondary btn-sm', disabled: state.page >= pages, onclick: () => { state.page++; load(); } }, 'Seterus ›');
      pager.replaceChildren(prev, h('span', { class: 'caption' }, `Halaman ${state.page} / ${pages} · ${d.total} guru`), next);
    } catch (e) { alert.show(e.message); tbody.replaceChildren(); }
  }

  async function loadOthers() {
    try {
      const d = await api('/admin/users/lain');
      others.replaceChildren(h('h2', { class: 'mt' }, 'Akaun tanpa rekod guru'), h('p', { class: 'caption' }, 'Contoh: admin pertama. Akaun ini dipautkan secara automatik apabila guru dengan IC yang sama mengaktifkan akaun.'),
        h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Nama', 'No. IC', 'Role', 'Status', 'Tindakan'].map((t) => h('th', {}, t)))),
          h('tbody', {}, d.items.map((r) => h('tr', {},
            h('td', { 'data-label': 'Nama' }, r.nama), h('td', { 'data-label': 'No. IC', class: 'num' }, r.ic_no || '-'),
            h('td', { 'data-label': 'Role' }, roleSelect(r)), h('td', { 'data-label': 'Status' }, r.aktif ? badge('Aktif', 'success') : badge('Dinyahaktif', 'muted')),
            h('td', { 'data-label': 'Tindakan' }, r.user_id === ctx.state.user.id ? h('span', { class: 'caption' }, 'Akaun anda') : activeBtn(r))))))));
    } catch (e) { others.replaceChildren(); }
  }

  genBtn.addEventListener('click', () => busy(genBtn, async () => {
    try {
      const d = await api('/admin/activation-codes', { method: 'POST', body: { member_ids: [...state.selected] } });
      state.selected.clear(); updateGen(); load();
      showCodes(d);
    } catch (e) { toast(e.message, 'error'); }
  }));

  function laporJemputan(j) {
    const baris = [['Dihantar', j.dihantar], ['Gagal dihantar', j.gagal], ['Tiada emel dalam rekod', j.tiada_emel], ['Sudah aktif (dilangkau)', j.sudah_aktif], ['Akaun dinyahaktif (dilangkau)', j.nyahaktif]].filter(([, n]) => n > 0);
    modal({ title: 'Keputusan jemputan emel', body: h('div', {}, h('table', { class: 'table' }, h('tbody', {}, baris.map(([t, n]) => h('tr', {}, h('td', {}, t), h('td', { class: 'num' }, String(n)))))),
      j.gagal ? h('div', { class: 'alert alert-warning mt' }, 'Sebahagian emel gagal dihantar. Semak tetapan penyedia emel (Tetapan > Emel) dan cuba lagi.') : null),
      actions: [{ label: 'Tutup', class: 'btn-secondary', onClick: (close) => close() }] });
  }
  const jum = () => ({ dihantar: 0, gagal: 0, tiada_emel: 0, sudah_aktif: 0, nyahaktif: 0 });
  const tambah = (a, b) => { for (const k of Object.keys(a)) a[k] += b[k] || 0; };
  invBtn.addEventListener('click', () => busy(invBtn, async () => {
    const ids = [...state.selected]; const j = jum();
    try {
      for (let i = 0; i < ids.length; i += 20) tambah(j, await api('/admin/jemputan', { method: 'POST', body: { member_ids: ids.slice(i, i + 20) } }));
      state.selected.clear(); load(); laporJemputan(j);
    } catch (e) { toast(e.message, 'error'); if (j.dihantar) load(); }
  }));
  invAll.addEventListener('click', () => { if (!confirm('Hantar jemputan emel kepada SEMUA guru yang ada emel dan belum dijemput?')) return; busy(invAll, async () => {
    const j = jum(); let kursor = '';
    try {
      do {
        const d = await api('/admin/jemputan', { method: 'POST', body: { belum_dijemput: true, kursor } });
        tambah(j, d); kursor = d.kursor; invAll.textContent = `Menghantar... (${j.dihantar})`;
        if (d.dihantar === 0 && d.gagal > 0) break; // penyedia bermasalah: berhenti
      } while (kursor);
      load(); laporJemputan(j);
    } catch (e) { toast(e.message, 'error'); load(); }
  }); });

  function showCodes(d) {
    const rows = d.kod.map((k) => [k.nama, k.ic_no, k.daerah, k.kod, fmtDate(k.sah_hingga, true)]);
    const csvBtn = h('button', { class: 'btn btn-primary' }, 'Muat turun senarai (CSV)');
    csvBtn.addEventListener('click', () => downloadCsv(`kod-aktivasi-${new Date().toISOString().slice(0, 10)}.csv`, [['Nama', 'No. IC', 'Daerah', 'Kod Aktivasi', 'Sah Hingga'], ...rows]));
    modal({
      title: `${d.kod.length} kod aktivasi dijana`, wide: true,
      body: h('div', {},
        h('div', { class: 'alert alert-warning' }, 'Kod hanya dipaparkan SEKALI. Muat turun atau salin sekarang dan hantar kepada guru melalui WhatsApp. Kod lama (jika ada) telah dibatalkan.'),
        d.dilangkau.length ? h('div', { class: 'alert alert-info' }, `${d.dilangkau.length} dilangkau: akaun dinyahaktifkan.`) : null,
        csvBtn,
        h('div', { class: 'table-wrap mt' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Nama', 'No. IC', 'Kod', 'Sah hingga'].map((t) => h('th', {}, t)))),
          h('tbody', {}, d.kod.map((k) => h('tr', {}, h('td', { 'data-label': 'Nama' }, k.nama), h('td', { 'data-label': 'No. IC', class: 'num' }, k.ic_no),
            h('td', { 'data-label': 'Kod' }, h('code', { class: 'code' }, k.kod)), h('td', { 'data-label': 'Sah hingga' }, fmtDate(k.sah_hingga, true)))))))),
      actions: [{ label: 'Tutup', class: 'btn-secondary', onClick: (close) => close() }],
    });
  }

  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = q.value.trim(); state.page = 1; load(); }, 300); });
  daerah.addEventListener('change', () => { state.daerah_id = daerah.value; state.page = 1; load(); });
  akaun.addEventListener('change', () => { state.akaun = akaun.value; state.page = 1; load(); });

  main.append(
    h('h1', {}, 'Urus Pengguna'),
    h('p', { class: 'muted' }, 'Guru yang ada emel dalam rekod dijemput melalui emel (pautan sah 7 hari) dan boleh set semula kata laluan sendiri di skrin log masuk. Guru tanpa emel: jana kod aktivasi (8 aksara, sah 7 hari) dan hantar melalui WhatsApp.'),
    alert,
    emelNota, h('div', { class: 'toolbar' }, q, daerah, akaun, invBtn, genBtn, invAll),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['', 'Nama', 'No. IC', 'Daerah', 'Akaun', 'Role', 'Tindakan'].map((x) => h('th', {}, x)))), tbody)),
    pager, others);

  try { (await api('/daerah')).items.forEach((d) => daerah.append(h('option', { value: d.id }, d.nama))); } catch { /* abaikan */ }
  load(); loadOthers();
}
