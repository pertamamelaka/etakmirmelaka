// Urus Laman Web (Admin, SU): senarai, tulis dan terbitkan pengumuman/artikel, gambar muka dan lampiran.
import { h, mount, alertBox, busy, toast, badge, fmtDate, modal } from '../ui.js';
import { api } from '../api.js';
import { fileToPayload, bytesToB64, compressImage } from '../files.js';
import { renderPos } from './laman.js';
import { saizText } from '../kandungan.js';

const LABEL = { pengumuman: 'Pengumuman', artikel: 'Artikel' };

function statusOf(p, sekarang) {
  if (p.status === 'draf') return ['Draf', 'muted'];
  if (p.terbit_pada && p.terbit_pada > sekarang) return ['Berjadual', 'info'];
  return ['Diterbitkan', 'success'];
}

/** ISO UTC -> nilai input datetime-local dalam waktu Malaysia (UTC+8). */
function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

export async function renderUrusLaman(main, ctx, params) {
  if (params[0] === 'baru' && LABEL[params[1]]) return renderEditor(main, ctx, null, params[1]);
  if (params[0]) return renderEditor(main, ctx, params[0]);
  const state = { jenis: '', status: '', page: 1 };
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const statusSel = h('select', { class: 'input input-sm', 'aria-label': 'Tapis status' },
    [['', 'Semua status'], ['draf', 'Draf'], ['berjadual', 'Berjadual'], ['terbit', 'Diterbitkan']].map(([v, t]) => h('option', { value: v }, t)));
  statusSel.addEventListener('change', () => { state.status = statusSel.value; state.page = 1; load(); });
  const box = h('div', {});
  const nav = h('div', { class: 'laman-pager' });
  mount(main,
    h('div', { class: 'page-head' }, h('h1', {}, 'Laman Web'),
      h('div', { class: 'actions' },
        h('a', { class: 'btn btn-secondary', href: '#/laman', target: '_blank', rel: 'noopener' }, 'Lihat laman'),
        h('a', { class: 'btn btn-primary', href: '#/urus-laman/baru/pengumuman' }, '+ Pengumuman'),
        h('a', { class: 'btn btn-primary', href: '#/urus-laman/baru/artikel' }, '+ Artikel'))),
    h('p', { class: 'muted' }, 'Pengumuman dan artikel yang diterbitkan dipapar di halaman hadapan, dan 3 pengumuman teratas di Dashboard ahli. Pos "Ahli sahaja" hanya dilihat selepas log masuk. Draf dan pos berjadual hanya dilihat oleh Admin dan SU. Maklumat hubungi diubah di Tetapan.'),
    h('div', { class: 'filter-row' }, tabs, statusSel), box, nav);

  function drawTabs() {
    tabs.replaceChildren(...[['', 'Semua'], ['pengumuman', 'Pengumuman'], ['artikel', 'Artikel']].map(([v, t]) =>
      h('button', { class: 'tab' + (state.jenis === v ? ' active' : ''), role: 'tab', 'aria-selected': String(state.jenis === v), onclick: () => { state.jenis = v; state.page = 1; drawTabs(); load(); } }, t)));
  }
  async function load() {
    box.replaceChildren(h('p', { class: 'muted' }, 'Memuatkan...'));
    const q = new URLSearchParams({ page: state.page });
    if (state.jenis) q.set('jenis', state.jenis);
    if (state.status) q.set('status', state.status);
    let d;
    try { d = await api('/posts?' + q); } catch (e) { box.replaceChildren(h('div', { class: 'alert alert-error' }, e.message)); return; }
    if (!d.items.length) { box.replaceChildren(h('div', { class: 'card empty' }, h('p', {}, 'Belum ada pos.'), h('p', { class: 'caption' }, 'Tekan "+ Pengumuman" atau "+ Artikel" untuk mula menulis.'))); nav.replaceChildren(); return; }
    box.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Tajuk', 'Jenis', 'Kategori', 'Status', 'Tarikh terbit', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, d.items.map((p) => {
        const [st, kind] = statusOf(p, d.sekarang);
        return h('tr', {},
          h('td', { 'data-label': 'Tajuk' }, h('a', { href: '#/urus-laman/' + p.id }, p.tajuk), p.disemat ? ' ' : null, p.disemat ? badge('Disemat', 'warning') : null, p.khalayak === 'ahli' ? ' ' : null, p.khalayak === 'ahli' ? badge('Ahli sahaja', 'info') : null),
          h('td', { 'data-label': 'Jenis' }, LABEL[p.jenis]),
          h('td', { 'data-label': 'Kategori' }, p.kategori || '-'),
          h('td', { 'data-label': 'Status' }, badge(st, kind)),
          h('td', { 'data-label': 'Tarikh terbit' }, p.terbit_pada ? fmtDate(p.terbit_pada, true) : '-'),
          h('td', {}, h('a', { class: 'btn btn-secondary btn-sm', href: '#/urus-laman/' + p.id }, 'Ubah')));
      })))));
    const pages = Math.max(1, Math.ceil(d.total / d.per_page));
    nav.replaceChildren(...(pages > 1 ? [
      h('button', { class: 'btn btn-secondary btn-sm', disabled: state.page <= 1, onclick: () => { state.page--; load(); } }, 'Sebelum'),
      h('span', { class: 'caption' }, `Halaman ${state.page} / ${pages}`),
      h('button', { class: 'btn btn-secondary btn-sm', disabled: state.page >= pages, onclick: () => { state.page++; load(); } }, 'Seterusnya'),
    ] : []));
  }
  drawTabs();
  await load();
}

async function renderEditor(main, ctx, id, jenisBaru) {
  let d = null;
  if (id) d = await api('/posts/' + id);
  else d = { post: null, fail: [], kategori: (await api('/posts?page=1')).kategori };
  const p = d.post;
  const jenis = p ? p.jenis : jenisBaru;
  const alert = alertBox();
  const fid = (n) => 'pe-' + n;
  const lbl = (n, t, req) => h('label', { for: fid(n) }, t, req ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null);
  const err = {};
  const fld = (n, t, input, hint, req) => { err[n] = h('div', { class: 'field-error hidden' }); return h('div', { class: 'field' }, lbl(n, t, req), input, hint ? h('div', { class: 'caption' }, hint) : null, err[n]); };

  const tajuk = h('input', { class: 'input', id: fid('tajuk'), maxlength: 150, value: p ? p.tajuk : '' });
  const kategori = h('select', { class: 'input', id: fid('kategori') }, d.kategori[jenis].map((k) => h('option', { value: k, selected: p && p.kategori === k }, k)));
  const ringkasan = h('textarea', { class: 'input', id: fid('ringkasan'), rows: 2, maxlength: 300 }, p ? p.ringkasan || '' : '');
  const kandungan = h('textarea', { class: 'input mono-ish', id: fid('kandungan'), rows: 14, maxlength: 20000 }, p ? p.kandungan : '');
  const terbit = h('input', { class: 'input', id: fid('terbit'), type: 'datetime-local', value: p ? toLocalInput(p.terbit_pada) : '' });
  const khalayak = h('select', { class: 'input', id: fid('khalayak') }, [['awam', 'Awam (semua orang)'], ['ahli', 'Ahli sahaja (perlu log masuk)']].map(([v, t]) => h('option', { value: v, selected: !!p && p.khalayak === v }, t)));
  const semat = h('input', { type: 'checkbox', id: fid('semat'), checked: !!(p && p.disemat) });

  const status = p ? statusOf(p, d.sekarang) : ['Belum disimpan', 'muted'];
  const head = h('div', { class: 'page-head' },
    h('div', {}, h('a', { href: '#/urus-laman', class: 'caption' }, '‹ Senarai'), h('h1', {}, p ? `Ubah ${LABEL[jenis].toLowerCase()}` : `${LABEL[jenis]} baharu`)),
    badge(status[0], status[1]));

  const form = h('form', { class: 'card', novalidate: true },
    alert,
    fld('tajuk', 'Tajuk', tajuk, null, true),
    fld('kategori', 'Kategori', kategori),
    fld('khalayak', 'Siapa boleh baca', khalayak, 'Ahli sahaja: tidak muncul kepada pelawat, termasuk gambar dan lampirannya.'),
    fld('ringkasan', 'Ringkasan', ringkasan, jenis === 'artikel' ? 'Satu dua ayat yang dipapar pada kad artikel.' : 'Pilihan. Dipapar dalam senarai pengumuman.'),
    fld('kandungan', 'Kandungan', kandungan, 'Baris kosong untuk perenggan baharu. "## Tajuk kecil" untuk subtajuk. "- item" untuk senarai. Pautan https:// jadi boleh klik.', true),
    fld('terbit', 'Tarikh dan masa terbit', terbit, 'Kosongkan untuk terbit serta-merta. Tarikh akan datang = pos berjadual (muncul sendiri pada masa itu).'),
    jenis === 'pengumuman' ? h('label', { class: 'check-row', for: fid('semat') }, semat, h('span', {}, h('strong', {}, 'Sematkan di atas'), h('br'), h('span', { class: 'caption' }, 'Pengumuman penting kekal di bahagian atas senarai.'))) : null);

  const body = () => ({ jenis, tajuk: tajuk.value.trim(), kategori: kategori.value, ringkasan: ringkasan.value.trim(), kandungan: kandungan.value, terbit_pada: terbit.value || null, disemat: semat.checked, khalayak: khalayak.value });

  async function simpan(btn, statusBaru) {
    Object.values(err).forEach((e) => { e.textContent = ''; e.classList.add('hidden'); });
    alert.show('');
    const b = { ...body(), status: statusBaru };
    await busy(btn, async () => {
      try {
        if (p) { await api('/posts/' + p.id, { method: 'PUT', body: b }); toast(statusBaru === 'terbit' ? 'Disimpan dan diterbitkan.' : 'Draf disimpan.'); renderAgain(p.id); }
        else { const r = await api('/posts', { method: 'POST', body: b }); toast(statusBaru === 'terbit' ? 'Diterbitkan.' : 'Draf disimpan.'); ctx.go('urus-laman/' + r.id); }
      } catch (e) {
        const ralat = e.data && e.data.ralat;
        if (ralat) for (const [k, m] of Object.entries(ralat)) if (err[k]) { err[k].textContent = m; err[k].classList.remove('hidden'); }
        alert.show(e.message);
      }
    });
  }
  function renderAgain(pid) { main.replaceChildren(); renderEditor(main, ctx, pid).catch((e) => main.append(h('div', { class: 'alert alert-error' }, e.message))); }

  const bDraf = h('button', { class: 'btn btn-secondary', type: 'button' }, p && p.status === 'terbit' ? 'Tarik balik ke draf' : 'Simpan draf');
  const bTerbit = h('button', { class: 'btn btn-primary', type: 'button' }, p && p.status === 'terbit' ? 'Simpan' : 'Terbitkan');
  bDraf.addEventListener('click', () => {
    if (p && p.status === 'terbit' && !confirm('Tarik balik pos ini? Ia tidak lagi dipapar kepada sesiapa.')) return;
    simpan(bDraf, 'draf');
  });
  bTerbit.addEventListener('click', () => simpan(bTerbit, 'terbit'));
  const bPratonton = h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => {
    const x = { ...body(), terbit_pada: body().terbit_pada ? new Date(body().terbit_pada + ':00+08:00').toISOString() : new Date().toISOString(),
      gambar_file_id: p ? p.gambar_file_id : null, disemat: semat.checked ? 1 : 0 };
    const lamp = (d.fail || []).filter((f) => f.peranan === 'lampiran');
    modal({ title: 'Pratonton', wide: true, body: renderPos(x, lamp, (fidx) => `/api/posts/${p ? p.id : ''}/fail/${fidx}`) });
  } }, 'Pratonton');
  form.append(h('div', { class: 'actions' }, bTerbit, bDraf, bPratonton));

  const sections = [head, form];
  if (p) sections.push(fileSection(p, d.fail, () => renderAgain(p.id)));
  else sections.push(h('p', { class: 'caption mt' }, 'Gambar muka dan lampiran boleh ditambah selepas pos disimpan (sebagai draf pun boleh).'));
  if (p) {
    const live = p.status === 'terbit' && p.terbit_pada <= d.sekarang;
    sections.push(h('section', { class: 'card mt' },
      h('h2', {}, 'Lain-lain'),
      h('p', { class: 'caption' }, `Ditulis oleh ${p.penulis || '-'} · Dikemas kini ${fmtDate(p.updated_at, true)}${p.dikemaskini_oleh ? ' oleh ' + p.dikemaskini_oleh : ''}`),
      live ? h('p', {}, p.khalayak === 'ahli' ? 'Pautan (ahli perlu log masuk): ' : 'Pautan awam: ', h('a', { href: `#/${p.jenis}/${encodeURIComponent(p.slug)}`, target: '_blank', rel: 'noopener' }, `/#/${p.jenis}/${p.slug}`)) : null,
      h('button', { class: 'btn btn-danger', type: 'button', onclick: async (e) => {
        if (!confirm('Padam pos ini? Gambar dan lampiran juga dibuang (dipindah ke folder arkib Drive).')) return;
        await busy(e.currentTarget, async () => {
          try { await api('/posts/' + p.id, { method: 'DELETE' }); toast('Pos dipadam.'); ctx.go('urus-laman'); } catch (x) { toast(x.message, 'error'); }
        });
      } }, 'Padam pos')));
  }
  mount(main, ...sections);
  tajuk.focus();
}

function fileSection(p, fail, refresh) {
  const gambar = fail.find((f) => f.id === p.gambar_file_id);
  const lampiran = fail.filter((f) => f.peranan === 'lampiran');
  const alert = alertBox();
  const url = (fid) => `/api/posts/${p.id}/fail/${fid}`;
  async function upload(input, peranan, btn) {
    const file = input.files && input.files[0];
    if (!file) return;
    alert.show('');
    await busy(btn, async () => {
      try {
        let fail;
        if (peranan === 'gambar') {
          if (!/^image\/(jpeg|png)$/.test(file.type) && !file.type.startsWith('image/')) throw new Error('Gambar muka mesti JPEG atau PNG.');
          const blob = await compressImage(file, 1600, 0.82);
          if (blob.size > 1024 * 1024) throw new Error('Gambar terlalu besar selepas dimampat (maks 1 MB).');
          fail = { nama_asal: file.name, data_base64: bytesToB64(await blob.arrayBuffer()) };
        } else fail = await fileToPayload(file);
        await api(`/posts/${p.id}/fail`, { method: 'POST', body: { peranan, fail } });
        toast(peranan === 'gambar' ? 'Gambar muka dikemas kini.' : 'Lampiran ditambah.');
        refresh();
      } catch (e) { alert.show(e.message); input.value = ''; }
    });
  }
  async function buang(f, btn) {
    if (!confirm(`Buang ${f.peranan === 'gambar' ? 'gambar muka' : '"' + (f.nama_asal || 'lampiran') + '"'}?`)) return;
    await busy(btn, async () => { try { await api(`/posts/${p.id}/fail/${f.id}`, { method: 'DELETE' }); toast('Fail dibuang.'); refresh(); } catch (e) { alert.show(e.message); } });
  }
  const inG = h('input', { type: 'file', accept: 'image/jpeg,image/png', class: 'visually-hidden', id: 'pe-gambar' });
  const bG = h('label', { class: 'btn btn-secondary btn-sm', for: 'pe-gambar' }, gambar ? 'Tukar gambar' : 'Pilih gambar');
  inG.addEventListener('change', () => upload(inG, 'gambar', bG));
  const inL = h('input', { type: 'file', accept: 'image/jpeg,image/png,application/pdf', class: 'visually-hidden', id: 'pe-lampiran' });
  const bL = h('label', { class: 'btn btn-secondary btn-sm', for: 'pe-lampiran' }, '+ Tambah lampiran');
  inL.addEventListener('change', () => upload(inL, 'lampiran', bL));
  return h('section', { class: 'card mt' },
    h('h2', {}, 'Gambar dan lampiran'), alert,
    h('h3', {}, 'Gambar muka'),
    h('p', { class: 'caption' }, 'JPEG atau PNG. Dimampat automatik (maks 1 MB). Dipapar di atas kandungan dan pada kad artikel.'),
    gambar ? h('div', { class: 'pe-gambar' }, h('img', { src: url(gambar.id), alt: 'Gambar muka' }),
      h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: (e) => buang(gambar, e.currentTarget) }, 'Buang')) : null,
    h('div', { class: 'actions' }, inG, bG),
    h('h3', { class: 'mt' }, `Lampiran (${lampiran.length}/5)`),
    h('p', { class: 'caption' }, 'PDF, JPEG atau PNG, maks 2 MB setiap satu. Lampiran pos awam boleh dimuat turun oleh sesiapa: jangan muat naik dokumen yang mengandungi No. IC atau maklumat peribadi ahli.'),
    lampiran.length ? h('ul', { class: 'pe-lampiran' }, lampiran.map((f) => h('li', {},
      h('a', { href: url(f.id), target: '_blank', rel: 'noopener' }, f.nama_asal || 'Lampiran'), h('span', { class: 'caption' }, ` ${saizText(f.saiz)} `),
      h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: (e) => buang(f, e.currentTarget) }, 'Buang')))) : null,
    lampiran.length < 5 ? h('div', { class: 'actions' }, inL, bL) : null);
}
