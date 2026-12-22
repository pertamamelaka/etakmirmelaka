// S-15 Senarai Bayaran & Resit, butiran bayaran; S-14 Giliran Kelulusan (bendahari).
import { h, mount, alertBox, busy, toast, badge, fmtDate, modal } from '../ui.js';
import { api } from '../api.js';
import { rmText } from './kadar-yuran.js';
import { BULAN } from './yuran.js';

export const PAY_KIND = { 'Menunggu Bayaran': 'info', 'Menunggu Kelulusan': 'warning', Diluluskan: 'success', Ditolak: 'danger', Gagal: 'danger', Dibatalkan: 'muted' };
export const payBadge = (s) => badge(s, PAY_KIND[s] || 'muted');
const STATUSES = Object.keys(PAY_KIND);

export function monthsText(items) {
  const by = {};
  for (const i of items) (by[i.tahun] ||= []).push(i.bulan);
  return Object.entries(by).map(([y, ms]) => (ms.length === 12 ? `${y} (setahun)` : `${y}: ${ms.map((m) => BULAN[m - 1]).join(', ')}`)).join(' · ');
}

/** Butiran bayaran sebahagian: jumlah ikut tahun. */
export function pecahanText(items) {
  const by = {}; for (const i of items) by[i.tahun] = (by[i.tahun] || 0) + i.jumlah_sen;
  return Object.entries(by).map(([y, s]) => `${y}: ${rmText(s)}`).join(' · ');
}
export const tempohText = (p, items) => (p.separa ? `Bayaran sebahagian (${pecahanText(items)})` : monthsText(items));
export const caraText = (p) => (p.kaedah === 'Bayarcash' ? 'Online (FPX)' : p.cara || (p.kaedah === 'Manual' ? 'Pindahan / bank-in' : p.kaedah));

export async function renderBayaran(main, ctx, params = []) {
  if (params[0]) return renderDetail(main, ctx, params[0], 'bayaran');
  return renderList(main, ctx, { title: 'Bayaran & Resit' });
}

export async function renderKelulusan(main, ctx, params = []) {
  if (params[0]) return renderDetail(main, ctx, params[0], 'kelulusan');
  return renderList(main, ctx, { title: 'Kelulusan Bayaran', fixedStatus: 'Menunggu Kelulusan' });
}

async function renderList(main, ctx, { title, fixedStatus }) {
  const u = ctx.state.user;
  const urus = u.role !== 'guru';
  const base = fixedStatus ? 'kelulusan' : 'bayaran';
  const st = { status: fixedStatus || '', kaedah: '', q: '', page: 1 };
  const alert = alertBox();
  const tbody = h('tbody');
  const pager = h('div', { class: 'pager' });
  const status = h('select', { class: 'input', 'aria-label': 'Status' }, h('option', { value: '' }, 'Semua status'), STATUSES.map((s) => h('option', { value: s }, s)));
  const kaedah = h('select', { class: 'input', 'aria-label': 'Kaedah' }, [['', 'Semua kaedah'], ['Bayarcash', 'Online'], ['Manual', 'Manual'], ['Import', 'Import (rekod lama)']].map(([v, t]) => h('option', { value: v }, t)));
  const q = h('input', { class: 'input', type: 'search', placeholder: 'Nama, rujukan atau no. resit', 'aria-label': 'Cari' });

  async function load() {
    alert.show('');
    const p = new URLSearchParams({ page: st.page });
    if (st.status) p.set('status', st.status);
    if (st.kaedah) p.set('kaedah', st.kaedah);
    if (st.q) p.set('q', st.q);
    try {
      const d = await api('/payments?' + p);
      const cols = urus ? 7 : 6;
      if (!d.items.length) tbody.replaceChildren(h('tr', {}, h('td', { colspan: cols, class: 'muted' }, fixedStatus ? 'Tiada bayaran menunggu kelulusan.' : urus ? 'Tiada rekod.' : 'Belum ada bayaran. ', !urus && !fixedStatus ? h('a', { href: '#/yuran-saya' }, 'Bayar yuran') : null)));
      else tbody.replaceChildren(...d.items.map((x) => h('tr', { class: 'clickable', onclick: () => ctx.go(`${base}/${x.id}`) },
        h('td', { 'data-label': 'Tarikh' }, fmtDate(x.created_at)),
        h('td', { 'data-label': 'Rujukan' }, h('a', { href: `#/${base}/${x.id}` }, x.rujukan), x.no_resit ? h('div', { class: 'caption' }, x.no_resit) : null),
        urus ? h('td', { 'data-label': 'Guru' }, x.nama, h('div', { class: 'caption' }, x.daerah)) : null,
        h('td', { 'data-label': 'Kaedah' }, x.kaedah === 'Bayarcash' ? 'Online' : x.cara || x.kaedah),
        h('td', { 'data-label': 'Skop' }, x.separa ? `Sebahagian${x.tahun ? ' ' + x.tahun : ''}` : x.skop === 'Tahunan' ? `Tahunan ${x.tahun}` : `${x.bil_bulan} bulan`),
        h('td', { 'data-label': 'Jumlah', class: 'num' }, rmText(x.jumlah_sen)),
        h('td', { 'data-label': 'Status' }, payBadge(x.status)))));
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      pager.replaceChildren(
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, '‹ Sebelum'),
        h('span', { class: 'caption' }, `Halaman ${st.page} / ${pages} · ${d.total} rekod`),
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Seterus ›'));
    } catch (e) { alert.show(e.message); }
  }
  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value.trim(); st.page = 1; load(); }, 300); });
  status.addEventListener('change', () => { st.status = status.value; st.page = 1; load(); });
  kaedah.addEventListener('change', () => { st.kaedah = kaedah.value; st.page = 1; load(); });
  mount(main, h('h1', {}, title), alert,
    fixedStatus ? h('p', { class: 'muted' }, 'Disusun ikut yang paling lama dahulu. Semak slip dengan penyata bank sebelum lulus.') : h('div', { class: 'toolbar' }, status, kaedah, urus ? q : null),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Tarikh', 'Rujukan', urus ? 'Guru' : null, 'Kaedah', 'Skop', 'Jumlah', 'Status'].filter(Boolean).map((x) => h('th', {}, x)))), tbody)),
    pager);
  load();
}

async function renderDetail(main, ctx, id, base) {
  const d = await api('/payments/' + id);
  const p = d.payment;
  const reload = () => { main.replaceChildren(); renderDetail(main, ctx, id, base); };
  const rows = [
    ['Rujukan', p.rujukan], ['Guru', `${p.nama} (${p.ic_no})`], ['Daerah', p.daerah], ['Kaedah', p.kaedah === 'Bayarcash' ? 'Online (Bayarcash)' : p.cara ? `${p.cara} (${p.kaedah})` : p.kaedah],
    ['Tempoh', tempohText(p, d.items)], ['Jumlah', h('strong', {}, rmText(p.jumlah_sen))], ['Tarikh bayar', fmtDate(p.tarikh_bayar)],
    ['Dihantar', fmtDate(p.created_at, true)], ['Status', payBadge(p.status)],
    p.catatan_guru ? ['Catatan', p.catatan_guru] : null,
    p.disemak_oleh_nama ? ['Diproses oleh', `${p.disemak_oleh_nama} · ${fmtDate(p.disemak_pada, true)}`] : null,
    p.sebab_tolak ? ['Sebab ditolak', h('span', { class: 'field-error' }, p.sebab_tolak)] : null,
    p.no_resit ? ['No. resit', p.no_resit] : null,
  ].filter(Boolean);

  const actions = h('div', { class: 'actions' });
  if (p.no_resit) actions.append(h('a', { class: 'btn btn-primary', href: `#/resit/${id}` }, 'Lihat / cetak resit'));
  if (p.status === 'Ditolak' && p.sendiri) actions.append(h('a', { class: 'btn btn-secondary', href: '#/yuran-saya' }, 'Hantar semula'));
  if (p.status === 'Menunggu Bayaran' && p.sendiri && p.kaedah === 'Bayarcash') actions.append(h('a', { class: 'btn btn-secondary', href: `#/status-bayaran/${id}` }, 'Semak status bayaran'));
  if (p.boleh_lulus) {
    const lulus = h('button', { class: 'btn btn-primary btn-main' }, 'Lulus & jana resit');
    const tolak = h('button', { class: 'btn btn-danger btn-main' }, 'Tolak');
    lulus.addEventListener('click', () => modal({ title: 'Lulus bayaran?', body: h('p', {}, `Sahkan ${rmText(p.jumlah_sen)} daripada ${p.nama} telah diterima dalam akaun persatuan. Resit akan dijana dan tidak boleh dibatalkan.`), actions: [
      { label: 'Batal', onClick: (c) => c() },
      { label: 'Lulus', class: 'btn-primary', onClick: (c, b) => busy(b, async () => { try { const r = await api(`/payments/${id}/lulus`, { method: 'POST', body: {} }); toast(`Diluluskan. Resit ${r.no_resit}.`); c(); reload(); } catch (e) { toast(e.message, 'error'); c(); reload(); } }) }] }));
    tolak.addEventListener('click', () => {
      const ta = h('textarea', { class: 'input', rows: 3, maxlength: 300, id: 'sebab' });
      modal({ title: 'Tolak bayaran', body: h('div', { class: 'field' }, h('label', { for: 'sebab' }, 'Sebab (guru akan nampak)'), ta), actions: [
        { label: 'Batal', onClick: (c) => c() },
        { label: 'Tolak', class: 'btn-danger', onClick: (c, b) => busy(b, async () => { try { await api(`/payments/${id}/tolak`, { method: 'POST', body: { sebab: ta.value } }); toast('Bayaran ditolak. Bulan berkaitan kembali Belum Bayar.'); c(); ctx.go(base === 'kelulusan' ? 'kelulusan' : 'bayaran/' + id); } catch (e) { toast(e.message, 'error'); } }) }] });
    });
    actions.append(lulus, tolak);
  } else if (ctx.state.user.role === 'bendahari' && p.status === 'Menunggu Kelulusan' && p.sendiri) {
    actions.append(h('div', { class: 'alert alert-info' }, 'Ini bayaran anda sendiri. Bendahari lain perlu meluluskannya (pengasingan tugas).'));
  }

  let slip = null;
  if (p.slip_file_id) {
    slip = h('section', { class: 'card mt' }, h('h2', {}, 'Slip bayaran'), h('p', { class: 'muted' }, 'Memuatkan slip...'));
    fetch('/api/files/' + p.slip_file_id, { credentials: 'same-origin' }).then(async (res) => {
      if (!res.ok) throw new Error('Slip tidak dapat dimuatkan.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      slip.replaceChildren(h('h2', {}, 'Slip bayaran'), blob.type === 'application/pdf'
        ? h('a', { class: 'btn btn-secondary', href: url, target: '_blank', rel: 'noopener' }, 'Buka slip (PDF)')
        : h('a', { href: url, target: '_blank', rel: 'noopener' }, h('img', { src: url, alt: 'Slip bayaran', class: 'slip-img' })));
    }).catch((e) => slip.replaceChildren(h('h2', {}, 'Slip bayaran'), h('p', { class: 'field-error' }, e.message)));
  }
  mount(main, h('a', { href: '#/' + base, class: 'back' }, base === 'kelulusan' ? '‹ Kelulusan Bayaran' : '‹ Bayaran & Resit'),
    h('h1', {}, `Bayaran ${p.rujukan}`),
    h('section', { class: 'card' }, h('dl', { class: 'dl' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])), actions),
    slip);
}
