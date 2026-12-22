// S-13 Status Bayaran Online (semak terus dengan Bayarcash) dan S-31 Callback Bayarcash (admin/bendahari).
import { h, mount, alertBox, busy, toast, badge, fmtDate } from '../ui.js';
import { api } from '../api.js';
import { rmText } from './kadar-yuran.js';
import { payBadge } from './bayaran.js';

export async function renderStatusBayaran(main, ctx, params = []) {
  const id = params[0];
  const box = h('section', { class: 'card status-box', 'aria-live': 'polite' });
  const d = await api('/payments/' + id);
  const p = d.payment;
  let timer = null; let tries = 0;
  const stop = () => { if (timer) clearTimeout(timer); timer = null; };
  window.addEventListener('hashchange', stop, { once: true });

  const clearBox = () => { box.replaceChildren(); return box; };
  function show(status, ralat) {
    const head = [h('div', { class: 'caption' }, p.rujukan), h('div', { class: 'pay-total' }, rmText(p.jumlah_sen))];
    if (status === 'Diluluskan') {
      box.replaceChildren(...head, h('h2', { class: 'ok-text' }, 'Bayaran berjaya'), h('p', {}, 'Terima kasih. Resit telah dijana.'),
        h('div', { class: 'actions' }, h('a', { class: 'btn btn-primary', href: `#/resit/${id}` }, 'Lihat resit'), h('a', { class: 'btn btn-secondary', href: '#/yuran-saya' }, 'Yuran Saya')));
    } else if (status === 'Gagal' || status === 'Dibatalkan') {
      box.replaceChildren(...head, h('h2', { class: 'field-error' }, status === 'Gagal' ? 'Bayaran gagal' : 'Bayaran dibatalkan'),
        h('p', {}, 'Tiada caj dikenakan oleh sistem. Bulan berkaitan kembali Belum Bayar dan boleh dibayar semula.'),
        h('div', { class: 'actions' }, h('a', { class: 'btn btn-primary', href: '#/yuran-saya' }, 'Cuba lagi')));
    } else {
      const semak = h('button', { class: 'btn btn-secondary' }, 'Semak status sekarang');
      semak.addEventListener('click', () => busy(semak, () => check(true)));
      const batal = h('button', { class: 'btn btn-ghost' }, 'Batalkan bayaran ini');
      batal.addEventListener('click', () => busy(batal, async () => {
        try { const r = await api(`/payments/${id}/batal`, { method: 'POST', body: {} }); stop(); show(r.status); } catch (e) { toast(e.message, 'error'); }
      }));
      mount(clearBox(), ...head, h('h2', {}, 'Menunggu pengesahan bayaran'), h('div', { class: 'spinner', 'aria-hidden': 'true' }),
        h('p', { class: 'muted' }, 'Sistem sedang menyemak dengan Bayarcash. Jangan bayar sekali lagi untuk bulan yang sama.'),
        ralat ? h('p', { class: 'caption' }, ralat) : null,
        h('div', { class: 'actions' }, semak, p.sendiri ? batal : null));
    }
  }
  async function check(manual) {
    try {
      const r = await api(`/payments/${id}/semak`, { method: 'POST', body: {} });
      show(r.status, r.ralat);
      if (r.status === 'Menunggu Bayaran' && !manual && tries++ < 24) timer = setTimeout(() => check(false), 5000);
    } catch (e) { show('Menunggu Bayaran', e.message); }
  }
  mount(main, h('a', { href: '#/bayaran', class: 'back' }, '‹ Bayaran & Resit'), h('h1', {}, 'Status Bayaran Online'), box);
  show(p.status);
  if (p.status === 'Menunggu Bayaran') check(false);
}

const EV_KIND = { Berjaya: 'success', Gagal: 'danger', Dibatalkan: 'muted', 'Belum Disahkan': 'info', 'Tidak Sepadan': 'warning', 'Checksum Tidak Sah': 'danger' };

export async function renderCallback(main, ctx) {
  const admin = ctx.state.user.role === 'admin';
  const st = { status: '', q: '', page: 1 };
  const alert = alertBox();
  const tbody = h('tbody');
  const pager = h('div', { class: 'pager' });
  const status = h('select', { class: 'input', 'aria-label': 'Status' }, h('option', { value: '' }, 'Semua status'), Object.keys(EV_KIND).map((s) => h('option', { value: s }, s)));
  const q = h('input', { class: 'input', type: 'search', placeholder: 'No. order (PY-...)', 'aria-label': 'No. order' });
  const warn = h('div');
  async function load() {
    const p = new URLSearchParams({ page: st.page });
    if (st.status) p.set('status', st.status);
    if (st.q) p.set('q', st.q);
    try {
      const d = await api('/gateway/events?' + p);
      tbody.replaceChildren(...(d.items.length ? d.items.map((e) => {
        let act = null;
        if (admin && e.payment_id && e.status_sahih !== 'Berjaya') {
          act = h('button', { class: 'btn btn-secondary btn-sm' }, 'Semak & proses semula');
          act.addEventListener('click', (ev) => { ev.stopPropagation(); busy(act, async () => {
            try { const r = await api(`/gateway/events/${e.order_no}/proses`, { method: 'POST', body: {} }); toast(`Status: ${r.status || '-'}${r.ralat ? ' · ' + r.ralat : ''}`, r.ralat ? 'error' : 'success'); load(); }
            catch (x) { toast(x.message, 'error'); }
          }); });
        }
        return h('tr', {},
          h('td', { 'data-label': 'Order' }, e.payment_id ? h('a', { href: `#/bayaran/${e.payment_id}` }, e.order_no) : e.order_no, h('div', { class: 'caption' }, fmtDate(e.created_at, true))),
          h('td', { 'data-label': 'Guru' }, e.nama || '-', e.jumlah_sen ? h('div', { class: 'caption' }, rmText(e.jumlah_sen)) : null),
          h('td', { 'data-label': 'Sumber' }, e.sumber_terakhir || '-', h('div', { class: 'caption' }, fmtDate(e.diproses_pada, true))),
          h('td', { 'data-label': 'Pengesahan' }, badge(e.status_sahih, EV_KIND[e.status_sahih])),
          h('td', { 'data-label': 'Bayaran' }, e.status_bayaran ? payBadge(e.status_bayaran) : '-'),
          h('td', { 'data-label': 'Ralat' }, h('span', { class: 'caption' }, e.ralat || '-')),
          admin ? h('td', { 'data-label': 'Tindakan' }, act) : null);
      }) : [h('tr', {}, h('td', { colspan: 7, class: 'muted' }, 'Tiada rekod.'))]));
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      pager.replaceChildren(h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, '‹ Sebelum'),
        h('span', { class: 'caption' }, `Halaman ${st.page} / ${pages} · ${d.total} rekod`),
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Seterus ›'));
    } catch (e) { alert.show(e.message); }
  }
  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value.trim(); st.page = 1; load(); }, 300); });
  status.addEventListener('change', () => { st.status = status.value; st.page = 1; load(); });
  mount(main, h('h1', {}, 'Callback Bayarcash'),
    h('p', { class: 'muted' }, 'Setiap bayaran online direkod di sini. "Tidak Sepadan" dan "Checksum Tidak Sah" perlu disemak. Proses semula bertanya terus kepada Bayarcash; status tidak diubah tanpa pengesahan API.'),
    warn, alert, h('div', { class: 'toolbar' }, status, q),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Order', 'Guru', 'Sumber terakhir', 'Pengesahan', 'Bayaran', 'Ralat', admin ? 'Tindakan' : null].filter(Boolean).map((x) => h('th', {}, x)))), tbody)),
    pager);
  load();
}
