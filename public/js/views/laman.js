// Laman web ahli (awam): halaman hadapan, senarai dan butiran pengumuman/artikel.
// Pelawat membaca /api/public/* (pos awam); ahli log masuk membaca /api/ahli/* (termasuk pos "Ahli sahaja"). Teks dipapar dengan textContent.
import { h, clear, toast } from '../ui.js';
import { api } from '../api.js';
import { pasangHero } from '../hero.js';
import { hakCipta, kredit } from '../kaki.js';
import { renderKandungan, postMeta, saizText } from '../kandungan.js';

const LABEL = { pengumuman: 'Pengumuman', artikel: 'Artikel' };
// Akaun yang belum tukar kata laluan atau terima notis privasi masih dianggap pelawat.
const asas = (ctx) => { const u = ctx.state.user; return u && !u.must_change_password && !u.perlu_persetujuan ? '/ahli' : '/public'; };
const urlFail = (ctx) => (id) => `/api${asas(ctx)}/fail/${id}`;

function shell(root, ctx, aktif) {
  clear(root);
  const masuk = ctx.state.user
    ? h('a', { class: 'btn btn-primary', href: '#/' }, 'Ke sistem')
    : h('a', { class: 'btn btn-primary', href: '#/log-masuk' }, 'Log masuk ahli');
  const link = (key, label) => h('a', { class: 'laman-nav-link' + (aktif === key ? ' active' : ''), href: '#/' + key, 'aria-current': aktif === key ? 'page' : null }, label);
  const nama = ctx.config.nama_persatuan || "Persatuan Guru Ta'amir Masjid & Madrasah Negeri Melaka (PERTAMA)";
  const header = h('header', { class: 'laman-top' }, h('div', { class: 'laman-wrap laman-top-in' },
    h('a', { class: 'laman-brand', href: '#/laman' },
      h('span', { class: 'brand-badge sm' }, h('img', { class: 'brand-logo', src: '/icons/logo.png', alt: 'Logo', width: 36, height: 36 })),
      h('span', {}, h('strong', {}, 'e-Takmir Melaka'), h('small', {}, nama))),
    h('nav', { class: 'laman-nav', 'aria-label': 'Menu laman' }, link('laman', 'Utama'), link('pengumuman', 'Pengumuman'), link('artikel', 'Artikel'), masuk)));
  const main = h('main', { class: 'laman-main', id: 'content', tabindex: '-1' });
  const footer = h('footer', { class: 'laman-foot' }, h('div', { class: 'laman-wrap laman-foot-in' },
    hakCipta(),
    h('span', {}, h('a', { href: '/privasi' }, 'Dasar Privasi'), ' · ', h('a', { href: '/terma' }, 'Terma Perkhidmatan')),
    kredit()));
  root.append(header, main, footer);
  return main;
}

function postUrl(p) { return `#/${p.jenis}/${encodeURIComponent(p.slug)}`; }

function pengumumanItem(p) {
  return h('a', { class: 'pos-item' + (p.disemat ? ' pos-pin' : ''), href: postUrl(p) },
    postMeta(p, { disemat: true }),
    h('h3', {}, p.tajuk),
    p.ringkasan ? h('p', {}, p.ringkasan) : null,
    p.bil_lampiran ? h('span', { class: 'pos-att' }, `${p.bil_lampiran} lampiran`) : null);
}

const artikelCard = (ctx) => (p) => {
  return h('a', { class: 'art-card', href: postUrl(p) },
    p.gambar_file_id ? h('img', { class: 'art-img', src: urlFail(ctx)(p.gambar_file_id), alt: '', loading: 'lazy' }) : h('div', { class: 'art-img art-img-kosong', 'aria-hidden': 'true' }),
    h('div', { class: 'art-body' }, postMeta(p), h('h3', {}, p.tajuk), p.ringkasan ? h('p', {}, p.ringkasan) : null));
};

/** Kad ringkas untuk dashboard: 3 pengumuman, yang disemat dahulu. Senyap jika tiada. */
export async function ringkasPengumuman(box) {
  try {
    const p = (await api('/ahli/pos?jenis=pengumuman')).items.slice(0, 3);
    if (!p.length) return;
    box.replaceChildren(h('section', { class: 'mt pos-ringkas' }, h('div', { class: 'laman-sec-head' }, h('h2', {}, 'Pengumuman'), h('a', { href: '#/pengumuman' }, 'Lihat semua')),
      h('div', { class: 'pos-list' }, p.map((x) => h('a', { class: 'pos-item' + (x.disemat ? ' pos-pin' : ''), href: postUrl(x) }, postMeta(x, { disemat: true }), h('h3', {}, x.tajuk))))));
  } catch { /* dashboard tetap dipapar */ }
}

const kosong = (t) => h('p', { class: 'muted laman-kosong' }, t);

/** Halaman hadapan. */
export async function renderLaman(root, ctx) {
  document.title = (ctx.config.nama_persatuan || 'e-Takmir Melaka') + ' · e-Takmir';
  const main = shell(root, ctx, 'laman');
  const hero = h('section', { class: 'laman-hero' }, h('div', { class: 'laman-wrap laman-hero-in' },
    h('div', {},
      h('h1', {}, 'Satu tempat untuk keahlian, yuran dan kebajikan guru'),
      h('p', {}, 'Semak pengumuman terkini persatuan, bayar yuran dan hantar tuntutan kebajikan terus dari telefon anda.'),
      h('div', { class: 'laman-hero-btns' },
        ctx.state.user ? h('a', { class: 'btn btn-gold', href: '#/' }, 'Ke sistem') : h('a', { class: 'btn btn-gold', href: '#/log-masuk' }, 'Log masuk ahli'),
        ctx.config.semak_resit ? h('a', { class: 'btn btn-outline-light', href: '#/semak-resit' }, 'Semak kesahihan resit') : null)),
    h('div', { class: 'laman-hero-card' },
      h('strong', {}, 'Ahli baharu?'),
      h('p', {}, 'Aktifkan akaun melalui emel jemputan atau kod daripada urusetia, kemudian log masuk dengan No. IC.'),
      h('a', { href: '#/aktivasi' }, 'Aktifkan akaun dengan kod'))));
  main.append(hero);
  const body = h('div', { class: 'laman-wrap laman-grid' });
  main.append(body);
  let d;
  try { d = await api(asas(ctx) + '/laman'); } catch (e) { body.append(h('div', { class: 'alert alert-error' }, e.message)); return; }

  const kiri = h('div', {},
    h('div', { class: 'laman-sec-head' }, h('h2', {}, 'Pengumuman terkini'), h('a', { href: '#/pengumuman' }, 'Lihat semua')),
    d.pengumuman.length ? h('div', { class: 'pos-list' }, d.pengumuman.map(pengumumanItem)) : kosong('Belum ada pengumuman.'),
    h('div', { class: 'laman-sec-head mt-lg' }, h('h2', {}, 'Artikel'), h('a', { href: '#/artikel' }, 'Lihat semua')),
    d.artikel.length ? h('div', { class: 'art-grid' }, d.artikel.map(artikelCard(ctx))) : kosong('Belum ada artikel.'));

  const i = d.info;
  pasangHero(hero, i.hero_gambar, i.hero_video);
  const hubungi = [i.alamat, i.telefon_hubungi && `Telefon: ${i.telefon_hubungi}`, i.waktu_operasi].filter(Boolean);
  const kanan = h('aside', { class: 'laman-side' },
    h('section', { class: 'card laman-box' }, h('h3', {}, 'Akses pantas'),
      h('div', { class: 'laman-ql' },
        ctx.state.user ? h('a', { href: '#/' }, 'Ke sistem', h('span', { 'aria-hidden': 'true' }, '›')) : h('a', { href: '#/log-masuk' }, 'Log masuk ahli', h('span', { 'aria-hidden': 'true' }, '›')),
        ctx.config.semak_resit ? h('a', { href: '#/semak-resit' }, 'Semak kesahihan resit', h('span', { 'aria-hidden': 'true' }, '›')) : null,
        h('a', { href: '/privasi' }, 'Dasar privasi', h('span', { 'aria-hidden': 'true' }, '›')),
        h('a', { href: '/terma' }, 'Terma perkhidmatan', h('span', { 'aria-hidden': 'true' }, '›')))),
    hubungi.length || i.emel_hubungi ? h('section', { class: 'card laman-box', id: 'hubungi' }, h('h3', {}, 'Hubungi urusetia'),
      hubungi.map((t) => h('p', { class: 'laman-line' }, t)),
      i.emel_hubungi ? h('p', { class: 'laman-line' }, 'Emel: ', h('a', { href: 'mailto:' + i.emel_hubungi }, i.emel_hubungi)) : null) : null,
    i.tentang_persatuan ? h('section', { class: 'card laman-box' }, h('h3', {}, 'Tentang persatuan'), renderKandungan(i.tentang_persatuan),
      i.no_pendaftaran ? h('p', { class: 'caption' }, `No. pendaftaran: ${i.no_pendaftaran}`) : null) : null,
    h('section', { class: 'card laman-box laman-box-tint' }, h('h3', {}, 'Pasang di telefon'),
      h('p', { class: 'laman-line' }, 'Buka menu pelayar dan pilih "Tambah ke skrin utama" untuk akses pantas.')));
  body.append(kiri, kanan);
  main.focus({ preventScroll: true });
}

/** Senarai (tanpa slug) atau butiran (dengan slug). */
export async function renderPosAwam(root, ctx, jenis, params) {
  const main = shell(root, ctx, jenis);
  const wrap = h('div', { class: 'laman-wrap laman-page' });
  main.append(wrap);
  if (params[0]) return renderButiran(wrap, ctx, jenis, params[0]);
  document.title = `${LABEL[jenis]} · e-Takmir Melaka`;
  const state = { page: 1, kategori: '' };
  const chips = h('div', { class: 'chip-row', role: 'group', 'aria-label': 'Tapis kategori' });
  const list = h('div', {});
  const nav = h('div', { class: 'laman-pager' });
  wrap.append(h('h1', {}, LABEL[jenis]), chips, list, nav);
  async function load() {
    list.replaceChildren(h('p', { class: 'muted' }, 'Memuatkan...'));
    let d;
    try { d = await api(`${asas(ctx)}/pos?jenis=${jenis}&page=${state.page}${state.kategori ? '&kategori=' + encodeURIComponent(state.kategori) : ''}`); }
    catch (e) { list.replaceChildren(h('div', { class: 'alert alert-error' }, e.message)); return; }
    chips.replaceChildren(...['', ...d.kategori].map((k) => h('button', { type: 'button', class: 'chip-btn' + (state.kategori === k ? ' active' : ''), 'aria-pressed': String(state.kategori === k),
      onclick: () => { state.kategori = k; state.page = 1; load(); } }, k || 'Semua')));
    if (!d.items.length) list.replaceChildren(kosong(state.kategori ? 'Tiada pos dalam kategori ini.' : `Belum ada ${LABEL[jenis].toLowerCase()}.`));
    else list.replaceChildren(jenis === 'artikel' ? h('div', { class: 'art-grid' }, d.items.map(artikelCard(ctx))) : h('div', { class: 'pos-list' }, d.items.map(pengumumanItem)));
    const pages = Math.max(1, Math.ceil(d.total / d.per_page));
    nav.replaceChildren(...(pages > 1 ? [
      h('button', { class: 'btn btn-secondary btn-sm', disabled: state.page <= 1, onclick: () => { state.page--; load(); window.scrollTo(0, 0); } }, 'Sebelum'),
      h('span', { class: 'caption' }, `Halaman ${state.page} / ${pages}`),
      h('button', { class: 'btn btn-secondary btn-sm', disabled: state.page >= pages, onclick: () => { state.page++; load(); window.scrollTo(0, 0); } }, 'Seterusnya'),
    ] : []));
  }
  await load();
}

async function renderButiran(wrap, ctx, jenis, slug) {
  let d;
  try { d = await api(`${asas(ctx)}/pos/${encodeURIComponent(slug)}`); }
  catch (e) {
    wrap.append(h('h1', {}, 'Halaman tidak dijumpai'), h('p', { class: 'muted' }, 'Pos ini mungkin telah dipadam atau belum diterbitkan.' + (ctx.state.user ? '' : ' Sesetengah pengumuman hanya untuk ahli: log masuk dahulu untuk membacanya.')),
      ctx.state.user ? null : h('p', {}, h('a', { class: 'btn btn-primary', href: '#/log-masuk', onclick: () => { ctx.state.selepasMasuk = `${jenis}/${encodeURIComponent(slug)}`; } }, 'Log masuk ahli')),
      h('a', { href: '#/' + jenis }, `Kembali ke ${LABEL[jenis]}`));
    return;
  }
  const p = d.post;
  if (p.jenis !== jenis) { location.replace(`#/${p.jenis}/${encodeURIComponent(p.slug)}`); return; }
  document.title = `${p.tajuk} · e-Takmir Melaka`;
  wrap.append(renderPos(p, d.lampiran, urlFail(ctx)), kongsi(p));
  wrap.prepend(h('a', { class: 'laman-back', href: '#/' + jenis }, `‹ Semua ${LABEL[jenis].toLowerCase()}`));
}

/** Badan pos (dikongsi dengan pratonton penulis). urlFn(id) -> URL fail. */
export function renderPos(p, lampiran, urlFn) {
  return h('article', { class: 'pos-artikel card' },
    postMeta(p, { disemat: p.jenis === 'pengumuman' }),
    h('h1', {}, p.tajuk),
    p.ringkasan ? h('p', { class: 'pos-lead' }, p.ringkasan) : null,
    p.gambar_file_id ? h('img', { class: 'pos-img', src: urlFn(p.gambar_file_id), alt: '' }) : null,
    renderKandungan(p.kandungan),
    lampiran && lampiran.length ? h('div', { class: 'pos-lampiran' }, h('h2', {}, 'Lampiran'),
      h('ul', {}, lampiran.map((f) => h('li', {}, h('a', { href: urlFn(f.id), target: '_blank', rel: 'noopener' }, f.nama_asal || 'Lampiran'), h('span', { class: 'caption' }, ` (${f.mime === 'application/pdf' ? 'PDF' : 'Gambar'}, ${saizText(f.saiz)})`))))) : null);
}

function kongsi(p) {
  const url = `${location.origin}/#/${p.jenis}/${encodeURIComponent(p.slug)}`;
  return h('div', { class: 'pos-kongsi' },
    h('span', { class: 'caption' }, p.khalayak === 'ahli' ? 'Kongsi (penerima perlu log masuk):' : 'Kongsi:'),
    h('a', { class: 'btn btn-secondary btn-sm', href: 'https://wa.me/?text=' + encodeURIComponent(`${p.tajuk}\n${url}`), target: '_blank', rel: 'noopener noreferrer' }, 'WhatsApp'),
    h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: async () => {
      try { await navigator.clipboard.writeText(url); toast('Pautan disalin.'); } catch { toast('Tidak dapat menyalin. Salin dari bar alamat.', 'error'); }
    } }, 'Salin pautan'));
}
