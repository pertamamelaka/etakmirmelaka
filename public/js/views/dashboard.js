// S-04 Dashboard ikut role (F-14). Angka dari SQL yang sama dengan laporan. Sepanduk "Pasang aplikasi" (F-17).
import { h, ROLE_LABEL } from '../ui.js';
import { api } from '../api.js';
import { menuFor } from '../nav.js';
import { icon } from '../icons.js';
import { installBanner } from '../pwa.js';
import { ringkasKewangan } from './kewangan.js';
import { ringkasPengumuman } from './laman.js';
import { rmText } from './kadar-yuran.js';

export async function renderDashboard(main, ctx) {
  const u = ctx.state.user;
  const cards = h('div', { class: 'cards' }, h('div', { class: 'card skeleton' }), h('div', { class: 'card skeleton' }));
  const notes = h('div');
  const kew = h('div'); const peng = h('div');
  ringkasKewangan(kew); ringkasPengumuman(peng);
  const shortcuts = menuFor(u).filter((m) => m.key && m.key !== 'akaun');
  main.append(
    installBanner() || "",
    h('h1', {}, `Assalamualaikum, ${u.nama}`),
    h('p', { class: 'muted' }, `Anda log masuk sebagai ${ROLE_LABEL[u.role]}.`),
    notes, peng, cards, kew,
    h('h2', { class: 'mt' }, 'Pintasan'),
    h('div', { class: 'shortcut-grid' }, shortcuts.map((m) => h('a', { class: 'shortcut', href: '#/' + m.key }, icon(m.icon, 22), h('span', {}, m.label)))),
  );
  try {
    const d = await api('/dashboard');
    notes.replaceChildren(...d.amaran.map((a) => h('div', { class: `alert alert-${a.jenis}` }, a.mesej, a.pautan ? [' ', h('a', { href: '#/' + a.pautan }, 'Buka')] : null)));
    cards.replaceChildren(...d.kad.map((k) => {
      const v = k.jenis === 'rm' ? rmText(k.nilai) : String(k.nilai);
      const body = [h('div', { class: 'stat-label' }, k.label), h('div', { class: 'stat-value num' }, v)];
      const tegas = ['menunggu_kelulusan', 'tuntutan_menunggu', 'aduan_baharu'].includes(k.kunci) && k.nilai > 0;
      return k.pautan ? h('a', { class: 'card stat stat-link' + (tegas ? ' stat-alert' : ''), href: '#/' + k.pautan }, body) : h('div', { class: 'card stat' }, body);
    }));
    if (!d.kad.length) cards.replaceChildren(h('div', { class: 'card stat' }, h('p', { class: 'muted' }, 'Tiada ringkasan untuk akaun ini.')));
  } catch (err) {
    cards.replaceChildren(h('div', { class: 'alert alert-error' }, err.message));
  }
}
