// S-09 Jadual Yuran (matriks + butiran guru) dan S-10 Yuran Saya.
import { h, mount, alertBox, busy, toast, badge, fmtDate, modal, field } from '../ui.js';
import { api } from '../api.js';
import { getDaerah, statusBadge } from './guru.js';
import { rmText } from './kadar-yuran.js';

export const BULAN = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
const CELL = { Dibayar: ['cell-paid', '✓', 'Dibayar'], 'Menunggu Pengesahan': ['cell-pending', '…', 'Menunggu pengesahan'], Separa: ['cell-partial', '½', 'Sebahagian'], 'Belum Bayar': ['cell-unpaid', '✗', 'Belum bayar'], Dikecualikan: ['cell-exempt', '–', 'Dikecualikan'] };
const TAHUN_KIND = { Jelas: 'success', Sebahagian: 'warning', Menunggu: 'warning', Belum: 'danger', Tiada: 'muted' };
const tahunBadge = (s) => badge(s === 'Belum' ? 'Belum bayar' : s === 'Tiada' ? 'Dikecualikan' : s, TAHUN_KIND[s] || 'muted');

export function legend() {
  return h('div', { class: 'legend', 'aria-label': 'Petunjuk' }, Object.entries(CELL).map(([, [c, sym, t]]) => h('span', {}, h('i', { class: c }), `${sym} ${t}`)),
    h('span', {}, h('i', {}), '· tiada (luar tempoh)'));
}

export async function renderJadualYuran(main, ctx, params = []) {
  if (params[0] === 'guru' && params[1]) return renderDuesDetail(main, ctx, params[1], false);
  const Y = new Date(Date.now() + 8 * 3600e3).getUTCFullYear();
  const st = { tahun: Y, daerah_id: '', tapis: '', q: '', page: 1 };
  const alert = alertBox();
  const rates = (await api('/fee-rates')).items.filter((r) => r.aktif);
  const tahun = h('select', { class: 'input', 'aria-label': 'Tahun' }, (rates.length ? rates : [{ tahun: Y }]).map((r) => h('option', { value: r.tahun, selected: r.tahun === Y }, r.tahun)));
  if (rates.length && !rates.some((r) => r.tahun === Y)) st.tahun = rates[rates.length - 1].tahun, tahun.value = st.tahun;
  const daerah = h('select', { class: 'input', 'aria-label': 'Daerah' }, h('option', { value: '' }, 'Semua daerah'), (await getDaerah()).map((d) => h('option', { value: d.id }, d.nama)));
  const tapis = h('select', { class: 'input', 'aria-label': 'Tapis status' }, [['', 'Semua guru'], ['tunggakan', 'Ada tunggakan'], ['separa', 'Bayar sebahagian'], ['menunggu', 'Ada menunggu pengesahan'], ['lunas', 'Lunas tahun ini']].map(([v, t]) => h('option', { value: v }, t)));
  const q = h('input', { class: 'input', type: 'search', placeholder: 'Cari nama atau IC', 'aria-label': 'Cari nama atau IC' });
  const stats = h('div', { class: 'stat-row' });
  const body = h('div');
  const pager = h('div', { class: 'pager' });
  const mobile = matchMedia('(max-width: 639px)').matches;

  async function load() {
    alert.show('');
    body.replaceChildren(h('p', { class: 'muted' }, 'Memuatkan...'));
    const p = new URLSearchParams({ tahun: st.tahun, page: st.page });
    if (st.daerah_id) p.set('daerah_id', st.daerah_id);
    if (st.tapis) p.set('tapis', st.tapis);
    if (st.q) p.set('q', st.q);
    try {
      const t0 = performance.now();
      const d = await api('/dues/matrix?' + p);
      const by = Object.fromEntries(d.ringkasan.map((r) => [r.status, r]));
      const tertunggak = d.ringkasan.reduce((a, r) => a + (r.tertunggak_sen || 0), 0);
      stats.replaceChildren(
        stat('Guru', d.total), stat('Dibayar', rmText(d.ringkasan.reduce((a, r) => a + (r.dibayar_sen || 0), 0))),
        stat('Menunggu pengesahan', rmText((by['Menunggu Pengesahan'] || {}).sen || 0)), stat('Tertunggak hingga bulan ini', rmText(tertunggak)));
      if (!d.items.length) { body.replaceChildren(h('p', { class: 'muted' }, rates.length ? 'Tiada guru sepadan.' : 'Jadual belum dijana. Admin perlu tetapkan kadar dan jana jadual di Kadar Yuran.')); pager.replaceChildren(); return; }
      body.replaceChildren(mobile ? cards(d) : matrix(d));
      const pages = Math.max(1, Math.ceil(d.total / d.per_page));
      pager.replaceChildren(
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, '‹ Sebelum'),
        h('span', { class: 'caption' }, `Halaman ${st.page} / ${pages} · ${Math.round(performance.now() - t0)} ms`),
        h('button', { class: 'btn btn-secondary btn-sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Seterus ›'));
    } catch (e) { alert.show(e.message); body.replaceChildren(); }
  }
  const stat = (l, v) => h('div', { class: 'stat' }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, l));
  const cell = (s) => { const c = CELL[s]; return c ? h('td', { class: c[0], title: c[2] }, c[1]) : h('td', { class: 'cell-none', title: 'Di luar tempoh' }, '·'); };
  function matrix(d) {
    return h('div', { class: 'table-wrap' }, h('table', { class: 'table matrix' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Guru'), h('th', {}, 'Tahun ini'), BULAN.map((b) => h('th', {}, b)))),
      h('tbody', {}, d.items.map((m) => h('tr', { class: 'clickable', onclick: () => ctx.go(`jadual-yuran/guru/${m.id}`) },
        h('td', {}, h('a', { href: `#/jadual-yuran/guru/${m.id}` }, m.nama), h('div', { class: 'caption' }, `${m.daerah} · ${m.ic_no}`)),
        h('td', { class: 'cell-status' }, tahunBadge(m.status_tahun), m.baki_sen ? h('div', { class: 'caption' }, `baki ${rmText(m.baki_sen)}`) : null),
        m.bulan.map(cell))))));
  }
  function cards(d) {
    return h('div', {}, d.items.map((m) => h('a', { class: 'card mini-card', href: `#/jadual-yuran/guru/${m.id}` },
      h('div', {}, h('strong', {}, m.nama), h('div', { class: 'caption' }, m.daerah, ' · ', tahunBadge(m.status_tahun), m.baki_sen ? ` baki ${rmText(m.baki_sen)}` : '')),
      h('div', { class: 'mini-months' }, m.bulan.map((s, i) => { const c = CELL[s]; return h('span', { class: c ? c[0] : 'cell-none', title: `${BULAN[i]}: ${c ? c[2] : 'tiada'}` }, BULAN[i].slice(0, 1)); })))));
  }
  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value.trim(); st.page = 1; load(); }, 300); });
  for (const [el, k] of [[tahun, 'tahun'], [daerah, 'daerah_id'], [tapis, 'tapis']]) el.addEventListener('change', () => { st[k] = el.value; st.page = 1; load(); });
  mount(main, h('h1', {}, 'Jadual Yuran'), alert, h('div', { class: 'toolbar' }, tahun, daerah, tapis, q), stats, legend(), body, pager);
  load();
}

export async function renderYuranSaya(main, ctx) {
  return renderDuesDetail(main, ctx, null, true);
}

/** Butiran yuran seorang guru, semua tahun. self=true: mod Yuran Saya dengan pilihan bayar. */
export async function renderDuesDetail(main, ctx, memberId, self) {
  const d = await api(self ? '/dues/saya' : `/dues/member/${memberId}`);
  const alert = alertBox();
  const Y = new Date(Date.now() + 8 * 3600e3).getUTCFullYear();
  const sel = new Set();
  const bar = h('div', { class: 'pay-bar hidden' });
  const reload = () => { main.replaceChildren(); renderDuesDetail(main, ctx, memberId, self); };

  async function updateBar() {
    if (!self) { bar.classList.toggle('hidden', sel.size === 0); bar.replaceChildren(...exemptActions()); return; }
    if (!sel.size) { bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    bar.replaceChildren(h('span', {}, `${sel.size} bulan dipilih · mengira...`));
    try {
      const q = await api('/dues/quote', { method: 'POST', body: { skop: 'Bulanan', due_ids: [...sel] } });
      bar.replaceChildren(h('div', {}, h('div', { class: 'caption' }, `${q.bil_bulan} bulan dipilih`), h('strong', { class: 'pay-total' }, rmText(q.jumlah_sen))),
        h('button', { class: 'btn btn-primary btn-main', onclick: () => startPay({ skop: 'Bulanan', due_ids: [...sel] }) }, 'Bayar'));
    } catch (e) { bar.replaceChildren(h('span', { class: 'field-error' }, e.message)); }
  }
  function startPay(pilihan) {
    sessionStorage.setItem('bayar', JSON.stringify(pilihan));
    ctx.go('bayar');
  }
  function kadAnsuran() {
    const a = d.ansuran;
    if (!self || !a || !a.baki_sen) return null;
    if (a.menunggu) return h('section', { class: 'card' }, h('h2', {}, 'Bayar sebahagian'), h('p', { class: 'caption' }, `Bayaran sebahagian ${a.menunggu} sedang menunggu pengesahan. Anda boleh membuat bayaran sebahagian lain selepas ia selesai.`));
    const min = Math.min(a.min_sen, a.baki_sen);
    const jum = field({ label: 'Jumlah hendak dibayar (RM)', name: 'separa', attrs: { inputmode: 'decimal', placeholder: (min / 100).toFixed(2), autocomplete: 'off' }, hint: `Minimum ${rmText(min)}. Jumlah baki semua tahun ${rmText(a.baki_sen)}.` });
    const go = h('button', { class: 'btn btn-primary btn-main', type: 'submit' }, 'Teruskan');
    const f = h('form', { class: 'card', novalidate: true }, h('h2', {}, 'Bayar sebahagian'),
      h('p', { class: 'caption' }, 'Tak perlu bayar penuh sekali gus. Wang anda menyelesaikan tahun paling lama dahulu.'), h('div', { class: 'baris-ansuran' }, jum, go));
    f.addEventListener('submit', (e) => { e.preventDefault(); busy(go, async () => {
      jum.setError(''); const v = jum.input.value.replace(/rm|[,\s]/gi, '');
      if (!/^\d+(\.\d{1,2})?$/.test(v)) return jum.setError('Masukkan jumlah dalam RM, cth 30 atau 30.50');
      const pilihan = { skop: 'Separa', jumlah_sen: Math.round(Number(v) * 100) };
      try { await api('/dues/quote', { method: 'POST', body: pilihan }); startPay(pilihan); } catch (err) { jum.setError(err.message); }
    }); });
    return f;
  }
  function exemptActions() {
    if (!d.boleh_kecuali) return [h('span', { class: 'caption' }, `${sel.size} dipilih`)];
    const b1 = h('button', { class: 'btn btn-secondary' }, `Kecualikan (${sel.size})`);
    const b2 = h('button', { class: 'btn btn-ghost' }, 'Batal pengecualian');
    b1.addEventListener('click', () => {
      const ta = h('textarea', { class: 'input', rows: 3, maxlength: 300, 'aria-label': 'Sebab' });
      modal({ title: `Kecualikan ${sel.size} bulan`, body: h('div', {}, h('label', {}, 'Sebab pengecualian (wajib)'), ta), actions: [
        { label: 'Batal', onClick: (c) => c() },
        { label: 'Kecualikan', class: 'btn-primary', onClick: (c, btn) => busy(btn, async () => {
          try { const r = await api('/dues/kecuali', { method: 'POST', body: { due_ids: [...sel], catatan: ta.value, kecuali: true } }); toast(`${r.berubah} bulan dikecualikan.`); c(); reload(); }
          catch (e) { toast(e.message, 'error'); }
        }) }] });
    });
    b2.addEventListener('click', () => busy(b2, async () => {
      try { const r = await api('/dues/kecuali', { method: 'POST', body: { due_ids: [...sel], kecuali: false } }); toast(`${r.berubah} bulan dipulihkan.`); reload(); }
      catch (e) { toast(e.message, 'error'); }
    }));
    return [h('span', { class: 'caption' }, `${sel.size} dipilih`), b1, b2];
  }

  const adaBulanan = !self || d.tahun.some((y) => y.kadar_bulanan_sen > 0);
  const years = d.tahun.slice().reverse().map((y) => {
    const months = Array(12).fill(null);
    for (const m of y.bulan) months[m.bulan - 1] = m;
    const bulanan = y.kadar_bulanan_sen > 0; // tiada kadar bulanan: ahli bayar setahun, bukan pilih bulan
    const selectable = (m) => m && (self ? bulanan && m.status === 'Belum Bayar' : m.status === 'Dikecualikan' || (m.status === 'Belum Bayar' && !m.dibayar_sen));
    const paid = y.bulan.filter((m) => m.status === 'Dibayar').length;
    const grid = h('div', { class: 'months' }, months.map((m, i) => {
      if (!m) return h('div', { class: 'month cell-none', title: 'Di luar tempoh keahlian' }, h('div', {}, BULAN[i]), h('div', { class: 'caption' }, '-'));
      const separa = m.status === 'Belum Bayar' && m.dibayar_sen > 0;
      const c = CELL[separa ? 'Separa' : m.status];
      const info = [h('strong', {}, BULAN[i]), h('span', { class: 'caption' }, separa ? `baki ${rmText(m.jumlah_sen - m.dibayar_sen)}` : rmText(m.jumlah_sen)), h('span', { class: 'caption' }, c[2])];
      if (m.status === 'Dibayar' && m.rujukan) info.push(h('span', { class: 'caption' }, m.cara_bayar === 'Import' ? 'Rekod lama' : m.rujukan));
      if (m.status === 'Dikecualikan' && m.catatan) info.push(h('span', { class: 'caption', title: m.catatan }, m.catatan.startsWith('AUTO:') ? 'Luar tempoh' : 'Dikecualikan admin'));
      if (!selectable(m)) return h('div', { class: `month ${c[0]}` }, ...info);
      const cb = h('input', { type: 'checkbox', 'aria-label': `Pilih ${BULAN[i]} ${y.tahun}` });
      cb.addEventListener('change', () => { cb.checked ? sel.add(m.id) : sel.delete(m.id); updateBar(); });
      return h('div', { class: `month ${c[0]}` }, h('label', {}, cb, ...info));
    }));
    const annual = self && y.boleh_tahunan
      ? h('button', { class: 'btn btn-primary btn-sm', onclick: () => startPay({ skop: 'Tahunan', tahun: y.tahun }) }, `Bayar tahunan ${rmText(y.kadar_tahunan_sen)}`)
      : self && !bulanan && y.baki_sen > 0
        ? h('button', { class: 'btn btn-primary btn-sm', onclick: () => startPay({ skop: 'Bulanan', due_ids: y.bulan.filter((m) => m.status === 'Belum Bayar').map((m) => m.id) }) }, `Bayar baki ${y.tahun} ${rmText(y.baki_sen)}`)
        : null;
    return h('details', { class: 'card year', open: y.tahun === Y },
      h('summary', {}, h('strong', {}, String(y.tahun)), ' ', tahunBadge(y.status),
        h('span', { class: 'caption' }, self && !bulanan ? '' : ` ${paid}/${y.bulan.length} bulan`, y.dibayar_sen ? ` · dibayar ${rmText(y.dibayar_sen)}` : '', y.baki_ansuran_sen ? ` · baki ${rmText(y.baki_ansuran_sen)}` : '')),
      h('div', { class: 'caption mt' }, `Kadar: tahunan ${rmText(y.kadar_tahunan_sen)}${bulanan ? `, bulanan ${rmText(y.kadar_bulanan_sen)}` : ''}`),
      annual ? h('div', { class: 'actions', style: 'margin-top:8px' }, annual, bulanan ? h('span', { class: 'caption' }, 'atau tandakan bulan di bawah') : null) : null,
      self && !bulanan ? null : h('div', { class: 'mt' }, grid));
  });

  const m = d.member;
  mount(main,
    self ? null : h('a', { href: '#/jadual-yuran', class: 'back' }, '‹ Jadual Yuran'),
    h('h1', {}, self ? 'Yuran Saya' : m.nama),
    self ? null : h('p', { class: 'muted' }, `${m.daerah} · `, statusBadge(m.status), m.tarikh_status ? ` sejak ${fmtDate(m.tarikh_status)}` : ''),
    alert,
    h('div', { class: 'stat-row' },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, rmText(d.tunggakan_sen)), h('div', { class: 'l' }, adaBulanan ? `Tertunggak hingga bulan ini (${d.bil_bulan_tertunggak} bulan)` : 'Tertunggak hingga bulan ini'))),
    d.tunggakan_sen === 0 && self ? h('div', { class: 'alert alert-info' }, 'Semua yuran sehingga bulan ini sudah dijelaskan. Anda masih boleh bayar bulan akan datang.') : null,
    !d.tahun.length ? h('p', { class: 'muted' }, 'Jadual yuran belum dijana. Sila hubungi Bendahari atau Admin.') : null,
    kadAnsuran(),
    adaBulanan ? legend() : h('div', { class: 'mt' }),
    years,
    bar);
}
