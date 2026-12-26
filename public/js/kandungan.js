// Pemapar kandungan pos (pengumuman/artikel). Teks biasa sahaja, dipapar melalui DOM (tiada innerHTML).
// Format ringkas: baris kosong = perenggan baharu, "## Tajuk" = subtajuk, "- item" = senarai, pautan http(s) automatik.
import { h, fmtDate } from './ui.js';

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/g;

export function linkify(s) {
  const out = [];
  let last = 0; let m;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(s))) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, '');
    out.push(s.slice(last, m.index));
    out.push(h('a', { href: url, target: '_blank', rel: 'noopener noreferrer nofollow' }, url));
    last = m.index + url.length;
    URL_RE.lastIndex = last;
  }
  out.push(s.slice(last));
  return out;
}

export function renderKandungan(text) {
  const box = h('div', { class: 'kandungan' });
  for (const block of String(text || '').split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim());
    while (lines.length && /^#{2,3}\s+/.test(lines[0])) box.append(h('h2', {}, lines.shift().replace(/^#{2,3}\s+/, '')));
    if (!lines.length) continue;
    if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
      box.append(h('ul', {}, lines.map((l) => h('li', {}, linkify(l.replace(/^\s*[-*•]\s+/, ''))))));
      continue;
    }
    const p = h('p');
    lines.forEach((l, i) => { if (i) p.append(h('br')); p.append(...linkify(l).map((x) => (typeof x === 'string' ? document.createTextNode(x) : x))); });
    box.append(p);
  }
  return box;
}

/** Saiz fail mesra (KB/MB). */
export function saizText(n) {
  return n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}

/** Kepala pos: lencana kategori, tarikh, tajuk. */
export function postMeta(p, { disemat = false } = {}) {
  return h('div', { class: 'pos-meta' },
    disemat && p.disemat ? h('span', { class: 'chip chip-gold' }, 'Disematkan') : null,
    p.kategori ? h('span', { class: 'chip' }, p.kategori) : null,
    p.khalayak === 'ahli' ? h('span', { class: 'chip chip-ahli' }, 'Ahli sahaja') : null,
    h('span', { class: 'pos-date' }, fmtDate(p.terbit_pada)));
}
