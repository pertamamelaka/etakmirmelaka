// Borang Maklumat Ahli (Admin/SU): buka/tutup pautan, semak dan luluskan, pantau siapa belum isi.
import { h, mount, alertBox, busy, toast, modal, badge, fmtDate, downloadCsv, field } from '../ui.js';
import { api } from '../api.js';

const SEKALI = 3; // sama dengan MAX_LULUS di server
const WARNA = { 'Belum isi': 'danger', 'Menunggu semakan': 'warning', Selesai: 'success', Ditolak: 'muted' };

export async function renderUrusBorang(main, ctx) {
  const alert = alertBox(); const badan = h('div');
  mount(main, h('h1', {}, 'Borang Maklumat Ahli'), h('p', { class: 'muted' }, 'Kongsi satu pautan kepada ahli. Mereka mengisi sendiri, anda semak dan luluskan, kemudian jemputan akaun dihantar ke emel mereka. Tiada data berubah sebelum diluluskan.'), alert, badan);
  let d; let tapis = 'Belum isi';

  async function muat() {
    try { d = await api('/borang-ahli'); lukis(); } catch (e) { alert.show(e.message); }
  }

  // ---- Pautan dan suis ----
  function kadPautan() {
    const t = d.tetapan; const url = `${location.origin}/#/kemas-kini/${t.kod}`;
    const tamat = h('input', { class: 'input', type: 'date', id: 'tamat', value: t.tamat || '' });
    const simpan = (btn, buka, lain = {}) => busy(btn, async () => {
      try { await api('/borang-ahli/tetapan', { method: 'PUT', body: { buka, tamat: tamat.value || null, ...lain } }); toast(buka ? 'Borang dibuka.' : 'Borang ditutup.'); await muat(); } catch (e) { alert.show(e.message); }
    });
    const mesej = `Assalamualaikum. Mohon semua ahli kemas kini maklumat (emel, no. telefon dan alamat) melalui pautan rasmi ini${t.tamat ? ` sebelum ${fmtDate(t.tamat)}` : ''}:\n${url}`;
    const B = (cls, teks, fn) => { const b = h('button', { class: `btn ${cls}`, type: 'button' }, teks); b.addEventListener('click', () => fn(b)); return b; };
    return h('section', { class: 'card' }, h('div', { class: 'page-head' }, h('h2', {}, 'Pautan borang'), t.buka ? badge('Dibuka', 'success') : badge(t.suis ? 'Tamat tempoh' : 'Ditutup', 'muted')),
      t.buka ? [h('input', { class: 'input', readonly: true, value: url, 'aria-label': 'Pautan borang', onclick: (e) => e.target.select() }),
        h('div', { class: 'actions' }, B('btn-primary', 'Salin pautan', async () => { try { await navigator.clipboard.writeText(url); toast('Pautan disalin.'); } catch { toast('Tekan pautan dan salin sendiri.', 'error'); } }),
          h('a', { class: 'btn btn-secondary', href: 'https://wa.me/?text=' + encodeURIComponent(mesej), target: '_blank', rel: 'noopener noreferrer' }, 'Kongsi di WhatsApp')),
        h('p', { class: 'caption' }, 'Kongsi dalam kumpulan rasmi persatuan sahaja.')] : h('p', {}, 'Ahli tidak boleh mengisi borang sekarang.'),
      h('div', { class: 'field mt' }, h('label', { for: 'tamat' }, 'Tarikh tutup (pilihan)'), tamat),
      h('div', { class: 'actions' }, t.buka ? [B('btn-secondary', 'Simpan tarikh', (b) => simpan(b, true)), B('btn-danger', 'Tutup borang', (b) => simpan(b, false)),
        B('btn-ghost', 'Tukar pautan', () => tukarPautan())] : B('btn-primary', 'Buka borang', (b) => simpan(b, true))),
      d.emel_sedia ? null : h('div', { class: 'alert alert-warning mt' }, 'Penghantaran emel belum disambung (Tetapan > Emel). Ahli yang diluluskan perlu kod WhatsApp.'));
  }

  function tukarPautan() {
    const al = alertBox(); const nama = field({ label: 'Nama pautan', name: 'nama-pautan', attrs: { maxlength: 30, placeholder: 'gurutakmir', autocapitalize: 'none', autocomplete: 'off' }, hint: '6 hingga 30 aksara: huruf, nombor atau sengkang.' });
    const hantar = (c, b, body) => busy(b, async () => { al.show(''); try { await api('/borang-ahli/tetapan', { method: 'PUT', body: { buka: true, tamat: d.tetapan.tamat || null, ...body } }); c(); toast('Pautan ditukar.'); await muat(); } catch (e) { al.show(e.message); } });
    modal({ title: 'Tukar pautan', body: h('div', {}, al, h('p', {}, 'Pautan lama terus tidak boleh digunakan. Kongsi semula pautan baharu kepada ahli.'), nama, h('p', { class: 'caption' }, 'Nama yang mudah diingat juga mudah diteka orang luar. Kelulusan anda tetap menjadi penapis. Pilih kod rawak jika menerima borang yang meragukan.')), actions: [
      { label: 'Guna kod rawak', class: 'btn-secondary', onClick: (c, b) => hantar(c, b, { pautan_baharu: true }) }, { label: 'Guna nama ini', class: 'btn-primary', onClick: (c, b) => hantar(c, b, { nama_pautan: nama.input.value }) }] });
  }

  // ---- Semakan ----
  async function luluskan(ids, sahkan, btn) {
    const j = { diluluskan: 0, dijemput: 0, emel_gagal: 0, perlu_kod: 0, dilangkau: [] };
    try {
      for (let i = 0; i < ids.length; i += SEKALI) {
        const r = await api('/borang-ahli/lulus', { method: 'POST', body: { ids: ids.slice(i, i + SEKALI), sahkan } });
        for (const k of ['diluluskan', 'dijemput', 'emel_gagal', 'perlu_kod']) j[k] += r[k]; j.dilangkau.push(...r.dilangkau);
        if (btn) btn.textContent = `Memproses... (${j.diluluskan}/${ids.length})`;
      }
    } catch (e) { toast(e.message, 'error'); }
    await muat();
    const baris = [['Diluluskan', j.diluluskan], ['Jemputan emel dihantar', j.dijemput], ['Emel gagal dihantar', j.emel_gagal], ['Perlu kod WhatsApp', j.perlu_kod], ['Dilangkau', j.dilangkau.length]].filter(([, n]) => n > 0);
    if (baris.length) modal({ title: 'Keputusan', body: h('div', {}, h('table', { class: 'table' }, h('tbody', {}, baris.map(([t, n]) => h('tr', {}, h('td', {}, t), h('td', { class: 'num' }, String(n)))))),
      j.dilangkau.length ? h('ul', {}, [...new Set(j.dilangkau.map((x) => x.sebab))].map((x) => h('li', {}, x))) : null,
      j.perlu_kod || j.emel_gagal ? h('p', {}, ctx.state.user.role === 'admin' ? 'Seterusnya: jana kod atau hantar semula jemputan di Urus Pengguna.' : 'Minta Admin jana kod atau hantar semula jemputan di Urus Pengguna.') : null),
      actions: [ctx.state.user.role === 'admin' && (j.perlu_kod || j.emel_gagal) ? { label: 'Buka Urus Pengguna', class: 'btn-primary', onClick: (c) => { c(); ctx.go('pengguna'); } } : null, { label: 'Tutup', class: 'btn-secondary', onClick: (c) => c() }].filter(Boolean) });
  }

  function semakSatu(x) {
    const a = x.ahli; const chk = h('input', { type: 'checkbox' });
    const beza = (k, t) => h('tr', {}, h('th', { scope: 'row' }, t), h('td', { 'data-label': 'Dalam borang' }, x[k] || '-'), h('td', { 'data-label': 'Dalam rekod' }, a ? a[k] || '-' : 'Tiada'));
    const tutup = modal({ title: 'Semak borang', wide: true, body: h('div', {},
      h('p', { class: 'num' }, `No. IC ${x.ic_no} · dihantar ${fmtDate(x.created_at, true)}`),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['', 'Dalam borang', 'Dalam rekod'].map((t) => h('th', {}, t)))), h('tbody', {}, beza('nama', 'Nama'), beza('email', 'Emel'), beza('no_telefon', 'Telefon'), beza('alamat', 'Alamat')))),
      x.amaran.length ? h('div', { class: 'alert alert-error mt' }, h('ul', { class: 'senarai-amaran' }, x.amaran.map((t) => h('li', {}, t)))) : null,
      a ? (x.amaran.length ? h('label', { class: 'check-row' }, chk, h('span', {}, 'Saya sudah menghubungi atau mengenal pasti ahli ini, dan maklumat ini memang daripada ahli tersebut.')) : null)
        : h('p', {}, 'Jika memang ahli, tambah ke Senarai Guru dahulu. Borang ini akan dipadankan sendiri selepas itu.')),
    actions: [
      { label: 'Tolak', class: 'btn-danger', onClick: (c, b) => { if (!confirm('Tolak borang ini? Maklumat hubungan di dalamnya akan dibuang.')) return; busy(b, async () => { try { await api(`/borang-ahli/${x.id}/tolak`, { method: 'POST', body: {} }); toast('Borang ditolak.'); c(); await muat(); } catch (e) { toast(e.message, 'error'); } }); } },
      a ? { label: 'Luluskan', class: 'btn-primary', onClick: (c) => { if (x.amaran.length && !chk.checked) return toast('Tandakan pengesahan dahulu.', 'error'); c(); luluskan([x.id], true); } }
        : { label: 'Tambah ke Senarai Guru', class: 'btn-primary', onClick: (c) => { c(); ctx.state.guruBaru = { nama: x.nama, ic_no: x.ic_no, email: x.email, no_telefon: x.no_telefon, alamat: x.alamat }; ctx.go('guru/baru'); } },
    ] });
    return tutup;
  }

  function kadSemak() {
    const bersih = d.items.filter((x) => !x.amaran.length); const pilih = new Set(bersih.map((x) => x.id));
    const btn = h('button', { class: 'btn btn-primary' }); const kira = () => { btn.textContent = `Luluskan ${pilih.size} yang dipilih`; btn.disabled = !pilih.size; }; kira();
    btn.addEventListener('click', () => { if (!confirm(`Luluskan ${pilih.size} borang? Jemputan akaun dihantar terus kepada yang ada emel.`)) return; busy(btn, () => luluskan([...pilih], false, btn)); });
    const baris = (x) => {
      const cb = x.amaran.length ? null : h('input', { type: 'checkbox', checked: true, 'aria-label': `Pilih ${x.nama}` });
      if (cb) cb.addEventListener('change', () => { cb.checked ? pilih.add(x.id) : pilih.delete(x.id); kira(); });
      return h('tr', {}, h('td', cb ? { 'data-label': 'Pilih' } : { class: 'sel-kosong' }, cb), h('td', { 'data-label': 'Nama' }, h('div', {}, h('strong', {}, x.nama), h('div', { class: 'caption num' }, x.ic_no))),
        h('td', { 'data-label': 'Hubungan' }, h('div', {}, x.email || 'Tiada emel', h('div', { class: 'caption num' }, x.no_telefon))),
        h('td', { 'data-label': 'Semakan' }, x.amaran.length ? h('ul', { class: 'senarai-amaran merah' }, x.amaran.map((t) => h('li', {}, t))) : badge('IC dan nama sepadan', 'success')),
        h('td', { 'data-label': 'Tindakan' }, h('button', { class: 'btn btn-secondary btn-sm', onclick: () => semakSatu(x) }, 'Semak')));
    };
    return h('section', { class: 'mt' }, h('div', { class: 'page-head' }, h('h2', {}, `Menunggu semakan (${d.items.length})`), bersih.length ? btn : null),
      d.items.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['', 'Nama', 'Hubungan', 'Semakan', 'Tindakan'].map((t) => h('th', {}, t)))), h('tbody', {}, [...d.items].sort((a, b) => b.amaran.length - a.amaran.length).map(baris))))
        : h('p', { class: 'muted' }, 'Tiada borang menunggu.'));
  }

  // ---- Kemajuan ----
  function kadKemajuan() {
    const k = d.kemajuan; const bil = (s) => k.filter((x) => x.borang === s).length;
    const list = tapis ? k.filter((x) => x.borang === tapis) : k;
    const chip = (v, t) => h('button', { class: 'chip-btn' + (tapis === v ? ' active' : ''), 'aria-pressed': String(tapis === v), onclick: () => { tapis = v; const baru = kadKemajuan(); sek.replaceWith(baru); } }, t);
    const csv = h('button', { class: 'btn btn-secondary btn-sm', disabled: !list.length }, 'Muat turun senarai (CSV)');
    csv.addEventListener('click', () => downloadCsv(`borang-ahli-${(tapis || 'semua').toLowerCase().replace(/\s/g, '-')}.csv`, [['Nama', 'Daerah', 'No. telefon', 'Borang', 'Akaun'], ...list.map((x) => [x.nama, x.daerah, x.no_telefon || '', x.borang, x.ada_akaun ? 'Ada' : 'Belum'])]));
    const sek = h('section', { class: 'mt' }, h('div', { class: 'page-head' }, h('h2', {}, `Kemajuan: ${bil('Selesai')} daripada ${k.length} ahli aktif selesai`), csv),
      h('div', { class: 'chip-row' }, ['Belum isi', 'Menunggu semakan', 'Selesai', 'Ditolak'].map((s) => chip(s, `${s} (${bil(s)})`)), chip('', `Semua (${k.length})`)),
      list.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, ['Nama', 'Daerah', 'Borang', 'Akaun'].map((t) => h('th', {}, t)))),
        h('tbody', {}, list.map((x) => h('tr', {}, h('td', { 'data-label': 'Nama' }, h('a', { href: '#/guru/' + x.id }, x.nama)), h('td', { 'data-label': 'Daerah' }, x.daerah), h('td', { 'data-label': 'Borang' }, badge(x.borang, WARNA[x.borang])), h('td', { 'data-label': 'Akaun' }, x.ada_akaun ? badge('Ada akaun', 'success') : badge('Belum', 'muted'))))))) : h('p', { class: 'muted' }, 'Tiada ahli dalam kumpulan ini.'));
    return sek;
  }

  function lukis() { alert.show(''); badan.replaceChildren(kadPautan(), kadSemak(), kadKemajuan()); }
  await muat();
}
