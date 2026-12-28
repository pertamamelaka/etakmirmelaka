// Navigasi ikut role (AFD s.5). Menu yang disorok BUKAN kawalan keselamatan; server menyemak role.
import { h, clear, ROLE_LABEL } from './ui.js';
import { icon } from './icons.js';
import { hakCipta, kredit } from './kaki.js';

const ALL = ['admin', 'ydp', 'su', 'bendahari', 'guru'];
const URUS = ['admin', 'ydp', 'su', 'bendahari'];

// fasa: fasa IPD yang membina skrin ini (untuk paparan "akan datang").
export const MENU = [
  { key: '', label: 'Dashboard', icon: 'home', roles: ALL, fasa: 1 },
  { key: 'laman', label: 'Laman Utama', icon: 'globe', roles: ALL, fasa: 10 },
  { key: 'guru', label: 'Senarai Guru', icon: 'users', roles: URUS, group: 'Keahlian', fasa: 2 },
  { key: 'profil', label: 'Profil Saya', icon: 'user', roles: ALL, needMember: true, group: 'Keahlian', fasa: 2 },
  { key: 'borang-ahli', label: 'Borang Maklumat Ahli', icon: 'clipboard', roles: ['admin', 'su'], group: 'Keahlian', fasa: 10 },
  { key: 'import-guru', label: 'Import Guru', icon: 'upload', roles: ['admin', 'su'], group: 'Keahlian', fasa: 2 },
  { key: 'yuran-saya', label: 'Yuran Saya', icon: 'wallet', roles: ALL, needMember: true, group: 'Kewangan', fasa: 3 },
  { key: 'jadual-yuran', label: 'Jadual Yuran', icon: 'grid', roles: URUS, group: 'Kewangan', fasa: 3 },
  { key: 'kelulusan', label: 'Kelulusan Bayaran', icon: 'check', roles: ['bendahari'], group: 'Kewangan', fasa: 4 },
  { key: 'rekod-kutipan', label: 'Rekod Kutipan', icon: 'clipboard', roles: ['bendahari'], group: 'Kewangan', fasa: 4 },
  { key: 'bayaran', label: 'Bayaran & Resit', icon: 'receipt', roles: ALL, group: 'Kewangan', fasa: 4 },
  { key: 'belanja', label: 'Perbelanjaan', icon: 'list', roles: URUS, group: 'Kewangan', fasa: 8 },
  { key: 'buku', label: 'Buku Bank', icon: 'wallet', roles: URUS, group: 'Kewangan', fasa: 8 },
  { key: 'penyata', label: 'Penyata Kewangan', icon: 'receipt', roles: ALL, group: 'Kewangan', fasa: 8 },
  { key: 'kewangan', label: 'Kewangan Persatuan', icon: 'chart', roles: ALL, group: 'Kewangan', fasa: 8 },
  { key: 'kadar-yuran', label: 'Kadar Yuran', icon: 'percent', roles: ['admin', 'bendahari'], group: 'Kewangan', fasa: 3 },
  { key: 'import-bayaran', label: 'Import Bayaran Lama', icon: 'upload', roles: ['admin'], group: 'Kewangan', fasa: 3 },
  { key: 'callback', label: 'Callback Bayarcash', icon: 'activity', roles: ['admin', 'bendahari'], group: 'Kewangan', fasa: 5 },
  { key: 'tuntutan', label: 'Tuntutan', icon: 'clipboard', roles: ALL, group: 'Tuntutan & Aduan', fasa: 7 },
  { key: 'aduan', label: 'Aduan', icon: 'message', roles: ['guru', 'admin', 'ydp', 'su'], group: 'Tuntutan & Aduan', fasa: 6 },
  { key: 'laporan', label: 'Laporan', icon: 'chart', roles: URUS, group: 'Pentadbiran', fasa: 8 },
  { key: 'pengguna', label: 'Urus Pengguna', icon: 'key', roles: ['admin'], group: 'Pentadbiran', fasa: 1 },
  { key: 'tetapan', label: 'Tetapan', icon: 'settings', roles: ['admin'], group: 'Pentadbiran', fasa: 7 },
  { key: 'urus-laman', label: 'Laman Web', icon: 'megaphone', roles: ['admin', 'su'], group: 'Pentadbiran', fasa: 10 },
  { key: 'audit', label: 'Audit Log', icon: 'list', roles: ['admin', 'ydp'], group: 'Pentadbiran', fasa: 8 },
  { key: 'akaun', label: 'Akaun Saya', icon: 'shield', roles: ALL, fasa: 1 },
];

// Bar bawah telefon untuk guru (DBD s.5).
const GURU_BAR = ['', 'yuran-saya', 'tuntutan', 'aduan', 'akaun'];
const BAR_LABEL = { '': 'Utama', 'yuran-saya': 'Yuran', tuntutan: 'Tuntutan', aduan: 'Aduan', akaun: 'Akaun' };

export function menuFor(user) {
  return MENU.filter((m) => m.roles.includes(user.role) && (!m.needMember || user.member_id));
}

export function canSee(user, key) {
  return menuFor(user).some((m) => m.key === key);
}

/** Bina shell: header, sidebar/drawer, kawasan kandungan. Pulangkan elemen <main>. */
export function renderShell(root, user, active, { onLogout }) {
  clear(root);
  const items = menuFor(user);
  const isGuru = user.role === 'guru';
  const link = (m, cls = 'nav-link') => h('a', { class: cls + (m.key === active ? ' active' : ''), href: '#/' + m.key, 'aria-current': m.key === active ? 'page' : null },
    icon(m.icon), h('span', {}, m.label));

  // Sidebar dengan kumpulan (pengurusan) atau senarai ringkas (guru, desktop).
  const groups = [];
  let cur = null;
  for (const m of items) {
    const g = m.group || '';
    if (!cur || cur.g !== g) { cur = { g, items: [] }; groups.push(cur); }
    cur.items.push(m);
  }
  const sidebar = h('nav', { class: 'sidebar', id: 'sidebar', 'aria-label': 'Menu utama' },
    groups.map((g) => h('div', { class: 'nav-group' }, g.g ? h('div', { class: 'nav-group-title' }, g.g) : null, g.items.map((m) => link(m)))),
    h('button', { class: 'nav-link nav-logout', onclick: onLogout }, icon('logout'), h('span', {}, 'Log keluar')));

  const toggle = h('button', { class: 'btn btn-ghost menu-toggle' + (isGuru ? ' guru' : ''), 'aria-label': 'Buka menu', 'aria-controls': 'sidebar', 'aria-expanded': 'false' }, icon('menu', 24));
  const scrim = h('div', { class: 'scrim hidden' });
  const setOpen = (open) => { document.body.classList.toggle('drawer-open', open); scrim.classList.toggle('hidden', !open); toggle.setAttribute('aria-expanded', String(open)); };
  toggle.addEventListener('click', () => setOpen(!document.body.classList.contains('drawer-open')));
  scrim.addEventListener('click', () => setOpen(false));
  sidebar.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });

  const header = h('header', { class: 'topbar' },
    toggle,
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'brand-badge sm' }, h('img', { class: 'brand-logo', src: '/icons/logo.png', alt: 'Logo persatuan', width: 36, height: 36 })), h('span', { class: 'brand-text' }, h('strong', {}, 'e-Takmir Melaka'), h('small', {}, 'PERTAMA · Negeri Melaka'))),
    h('div', { class: 'who' }, h('span', { class: 'who-name' }, user.nama), h('span', { class: 'badge badge-info' }, ROLE_LABEL[user.role] || user.role)));

  const main = h('main', { class: 'content', id: 'content', tabindex: '-1' });
  const kaki = h('footer', { class: 'kaki no-print' }, hakCipta(), kredit());
  const layout = h('div', { class: 'layout' + (isGuru ? ' layout-guru' : '') }, sidebar, scrim, h('div', { class: 'lajur-isi' }, main, kaki));
  root.append(header, layout);

  if (isGuru) {
    const bar = h('nav', { class: 'bottombar', 'aria-label': 'Menu bawah' },
      GURU_BAR.map((k) => items.find((m) => m.key === k)).filter(Boolean).map((m) =>
        h('a', { class: 'bb-link' + (m.key === active ? ' active' : ''), href: '#/' + m.key, 'aria-current': m.key === active ? 'page' : null }, icon(m.icon, 22), h('span', {}, BAR_LABEL[m.key]))));
    root.append(bar);
  }
  return main;
}
