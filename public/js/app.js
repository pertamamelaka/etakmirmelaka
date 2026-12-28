// e-Takmir Melaka: router SPA (hash) dan aliran sesi (AFD s.4).
import { h, clear, toast } from './ui.js';
import { api, onAuthProblem } from './api.js';
import { renderShell, MENU, canSee } from './nav.js';
import { registerSW } from './pwa.js';
import { renderLogin } from './views/login.js';
import { renderAktivasi } from './views/aktivasi.js';
import { renderPrivasi } from './views/privasi.js';
import { renderTukarPaksa } from './views/tukar.js';
import { renderDashboard } from './views/dashboard.js';
import { renderAkaun } from './views/akaun.js';
import { renderPengguna } from './views/pengguna.js';
import { renderPlaceholder } from './views/placeholder.js';
import { renderGuru, renderProfil } from './views/guru.js';
import { renderImportGuru } from './views/import-guru.js';
import { renderKadarYuran } from './views/kadar-yuran.js';
import { renderJadualYuran, renderYuranSaya } from './views/yuran.js';
import { renderImportBayaran } from './views/import-bayaran.js';
import { renderBayar } from './views/bayar.js';
import { renderBayaran, renderKelulusan } from './views/bayaran.js';
import { renderResit } from './views/resit.js';
import { renderStatusBayaran, renderCallback } from './views/gateway.js';
import { renderAduan } from './views/aduan.js';
import { renderTuntutan } from './views/tuntutan.js';
import { renderTetapan } from './views/tetapan.js';
import { renderLaporan } from './views/laporan.js';
import { renderAudit } from './views/audit.js';
import { renderSemakResit } from './views/semak-resit.js';
import { renderLupa } from './views/lupa.js';
import { renderTetapSemula } from './views/tetap-semula.js';
import { renderLaman, renderPosAwam } from './views/laman.js';
import { renderUrusLaman } from './views/urus-laman.js';
import { renderBorangAhli } from './views/borang-ahli.js';
import { renderBuku } from './views/buku.js';
import { renderPenyata } from './views/penyata.js';
import { renderUrusBorang } from './views/urus-borang.js';

import { renderRekodKutipan } from './views/rekod-kutipan.js';
import { renderBelanja } from './views/belanja.js';
import { renderKewangan } from './views/kewangan.js';

const root = document.getElementById('app');
const state = { user: null, loaded: false, flash: null };
const PUBLIC = new Set(['log-masuk', 'aktivasi', 'lupa', 'tetap-semula']);
const VIEWS = {
  '': renderDashboard, akaun: renderAkaun, pengguna: renderPengguna,
  guru: renderGuru, profil: renderProfil, 'import-guru': renderImportGuru,
  'kadar-yuran': renderKadarYuran, 'jadual-yuran': renderJadualYuran, 'yuran-saya': renderYuranSaya, 'import-bayaran': renderImportBayaran,
  'rekod-kutipan': renderRekodKutipan, belanja: renderBelanja, kewangan: renderKewangan,
  bayar: renderBayar, bayaran: renderBayaran, kelulusan: renderKelulusan, resit: renderResit,
  'status-bayaran': renderStatusBayaran, callback: renderCallback, aduan: renderAduan,
  tuntutan: renderTuntutan, tetapan: renderTetapan, laporan: renderLaporan, audit: renderAudit, 'urus-laman': renderUrusLaman, 'borang-ahli': renderUrusBorang, buku: renderBuku, penyata: renderPenyata,
};
// Halaman tanpa item menu sendiri (dibuka dari pautan). roles: semakan paparan sahaja; server tetap menyemak.
const ALL_ROLES = ['admin', 'ydp', 'su', 'bendahari', 'guru'];
const HIDDEN = {
  bayar: { label: 'Bayar Yuran', parent: 'yuran-saya', roles: ALL_ROLES },
  resit: { label: 'Resit', parent: 'bayaran', roles: ALL_ROLES },
  'status-bayaran': { label: 'Status Bayaran', parent: 'bayaran', roles: ALL_ROLES },
};

const ctx = {
  state,
  config: {},
  go: (route) => { if (location.hash === '#/' + route) render(); else location.hash = '#/' + route; },
  signedIn: (user, msg) => { state.user = user; if (msg) toast(msg); const ke = state.selepasMasuk || ''; state.selepasMasuk = null; ctx.go(ke); },
  signedOut: (mesej) => { state.user = null; state.flash = mesej || null; ctx.go('log-masuk'); },
  logout: async () => { try { await api('/auth/logout', { method: 'POST', body: {} }); } catch { /* abaikan */ } ctx.signedOut('Anda telah log keluar.'); },
};

onAuthProblem((err) => {
  if (err.status === 401) { if (state.user) ctx.signedOut('Sesi tamat. Sila log masuk semula.'); }
  else if (err.kod === 'TUKAR_KATA_LALUAN' && state.user) { state.user.must_change_password = true; ctx.go('tukar-kata-laluan'); }
  else if (err.kod === 'PERLU_PERSETUJUAN' && state.user) { state.user.perlu_persetujuan = true; ctx.go('privasi'); }
});

function currentRoute() {
  return (location.hash || '#/').replace(/^#\/?/, '').split('?')[0];
}
function splitRoute(route) {
  const [base, ...rest] = route.split('/');
  return { base, params: rest.map((x) => decodeURIComponent(x)) };
}

async function render() {
  const route = currentRoute();
  clear(root);
  if (route === 'semak-resit' && ctx.config.semak_resit !== false) { document.title = 'Semak Resit · e-Takmir Melaka'; return renderSemakResit(root, ctx); }
  if (route === 'tetap-semula') { document.title = 'Tetapkan Kata Laluan · e-Takmir Melaka'; return renderTetapSemula(root, ctx); }
  if (route === 'kemas-kini' || route.startsWith('kemas-kini/')) { document.title = 'Kemas Kini Maklumat Ahli · e-Takmir Melaka'; return renderBorangAhli(root, ctx, splitRoute(route).params); }
  // Laman web ahli (awam): halaman hadapan, pengumuman dan artikel. Pelawat tanpa sesi di "/" melihat laman ini.
  { const { base: pb, params: pp } = splitRoute(route);
    if (pb === 'laman' || (route === '' && !state.user)) return renderLaman(root, ctx);
    if (pb === 'pengumuman' || pb === 'artikel') return renderPosAwam(root, ctx, pb, pp); }
  if (!state.user) {
    if (route === 'aktivasi') return renderAktivasi(root, ctx);
    if (route === 'lupa' && ctx.config.emel) return renderLupa(root, ctx);
    const mesej = state.flash; state.flash = null;
    if (route !== 'log-masuk') { history.replaceState(null, '', '#/log-masuk'); }
    return renderLogin(root, ctx, { mesej });
  }
  const u = state.user;
  if (u.must_change_password) { if (route !== 'tukar-kata-laluan') history.replaceState(null, '', '#/tukar-kata-laluan'); return renderTukarPaksa(root, ctx); }
  if (u.perlu_persetujuan) { if (route !== 'privasi') history.replaceState(null, '', '#/privasi'); return renderPrivasi(root, ctx); }
  if (PUBLIC.has(route) || route === 'privasi' || route === 'tukar-kata-laluan') { history.replaceState(null, '', '#/'); return render(); }

  const { base, params } = splitRoute(route);
  const item = MENU.find((m) => m.key === base) || HIDDEN[base];
  const main = renderShell(root, u, item && item.parent !== undefined ? item.parent : base, { onLogout: ctx.logout });
  if (!item) { main.append(h('h1', {}, 'Halaman tidak dijumpai'), h('a', { href: '#/' }, 'Kembali ke Dashboard')); return; }
  if (!(item.roles ? item.roles.includes(u.role) : canSee(u, base))) { main.append(h('h1', {}, 'Tiada kebenaran'), h('p', { class: 'muted' }, 'Anda tidak mempunyai kebenaran untuk halaman ini.')); return; }
  document.title = `${item.label} · e-Takmir Melaka`;
  const view = VIEWS[base];
  try {
    if (view) await view(main, ctx, params); else renderPlaceholder(main, item);
  } catch (e) {
    main.append(h('div', { class: 'alert alert-error' }, e.message || 'Ralat memuatkan halaman.'));
  }
  main.focus({ preventScroll: true });
}

async function boot() {
  registerSW();
  try { ctx.config = await api('/config'); } catch { ctx.config = {}; }
  try { state.user = (await api('/me')).user; } catch { state.user = null; }
  window.addEventListener('hashchange', render);
  window.addEventListener('offline', () => toast('Tiada sambungan internet.', 'error'));
  render();
}
boot();
