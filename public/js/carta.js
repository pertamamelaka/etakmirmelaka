// Carta ringkas (HTML/CSS, satu warna): lajur bulanan dan bar mendatar. Setiap carta ada jadual angka untuk pembaca skrin.
import { h } from './ui.js';

/** Skala paksi bulat: 3-5 garisan. */
function skala(max) {
  if (max <= 0) return { atas: 1, langkah: 1 };
  const kasar = max / 4; const p = 10 ** Math.floor(Math.log10(kasar));
  const langkah = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= kasar);
  return { atas: Math.ceil(max / langkah) * langkah, langkah };
}
const ringkas = (rm) => (rm >= 1000 ? `RM${(rm / 1000).toLocaleString('en-MY', { maximumFractionDigits: 2 })}k` : `RM${rm.toLocaleString('en-MY', { maximumFractionDigits: 2 })}`);

export function jadualAngka(kepala, baris) {
  return h('details', {}, h('summary', { class: 'caption' }, 'Lihat angka'), h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', {}, h('tr', {}, kepala.map((x, i) => h('th', { class: i ? 'num' : null }, x)))),
    h('tbody', {}, baris.map((r) => h('tr', {}, r.map((x, i) => h('td', { 'data-label': kepala[i], class: i ? 'num' : null }, x))))))));
}

/** label: [nama], nilai: [sen], teks: fungsi sen -> teks. labelPenuh: paksi x tidak dipendekkan (cth tahun). */
export function cartaLajur({ label, nilai, teks, tajuk, labelPenuh = false }) {
  const { atas, langkah } = skala(Math.max(...nilai) / 100);
  const tip = h('div', { class: 'carta-tip', hidden: true });
  const plot = h('div', { class: 'carta-plot', role: 'group', 'aria-label': tajuk });
  for (let v = langkah; v <= atas + 1e-9; v += langkah) { const g = h('div', { class: 'carta-grid' }, h('span', {}, ringkas(v))); g.style.bottom = `${(v / atas) * 100}%`; plot.append(g); }
  nilai.forEach((sen, i) => {
    const bar = h('i'); const pct = (sen / 100 / atas) * 100;
    bar.style.height = sen > 0 ? `max(2px, ${pct}%)` : '0';
    const b = h('button', { type: 'button', class: 'carta-lajur', 'aria-label': `${label[i]}: ${teks(sen)}` }, bar);
    const buka = () => { tip.textContent = `${label[i]}: ${teks(sen)}`; tip.hidden = false; tip.style.left = `${Math.min(Math.max(b.offsetLeft + b.offsetWidth / 2, 50), plot.clientWidth - 50)}px`; tip.style.top = `${Math.max(26, plot.clientHeight * (1 - pct / 100) - 6)}px`; };
    const tutup = () => { tip.hidden = true; };
    b.addEventListener('pointerenter', buka); b.addEventListener('focus', buka); b.addEventListener('click', buka); b.addEventListener('pointerleave', tutup); b.addEventListener('blur', tutup);
    plot.append(b);
  });
  plot.append(tip);
  return h('div', { class: 'carta' }, plot, h('div', { class: 'carta-x', 'aria-hidden': 'true' }, label.map((l) => (labelPenuh ? h('span', {}, l) : h('span', {}, l[0], h('b', {}, l.slice(1, 3)))))));
}

export function barMendatar(items, teks) {
  const max = Math.max(1, ...items.map((x) => x.sen)); const jum = items.reduce((a, x) => a + x.sen, 0) || 1;
  return h('div', { class: 'bar-senarai' }, items.map((x) => { const i = h('i'); i.style.width = `${(x.sen / max) * 100}%`;
    return h('div', { title: `${x.nama}: ${teks(x.sen)}` }, h('div', { class: 'bar-label' }, h('span', {}, x.nama), h('span', { class: 'num' }, `${teks(x.sen)} (${Math.round((x.sen * 100) / jum)}%)`)), h('div', { class: 'bar' }, i)); }));
}
