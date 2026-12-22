// S-29 Akaun Saya.
import { h, alertBox, busy, toast, ROLE_LABEL } from '../ui.js';
import { api } from '../api.js';
import { renderGoogleButton } from '../google.js';
import { passwordForm } from './tukar.js';

export function renderAkaun(main, ctx) {
  const render = () => {
    main.replaceChildren();
    const u = ctx.state.user;
    const gAlert = alertBox();
    const gBox = h('div', { class: 'g-btn' });
    const gmail = h('section', { class: 'card' }, h('h2', {}, 'Gmail'), gAlert,
      u.email
        ? [h('p', {}, 'Dipautkan: ', h('strong', {}, u.email)),
          (() => { const b = h('button', { class: 'btn btn-secondary' }, 'Nyahpaut Gmail'); b.addEventListener('click', () => busy(b, async () => {
            try { const r = await api('/account/google/unlink', { method: 'POST', body: {} }); ctx.state.user = r.user; toast('Gmail dinyahpautkan.'); render(); } catch (e) { gAlert.show(e.message); }
          })); return b; })()]
        : [h('p', { class: 'muted' }, 'Pautkan Gmail supaya anda boleh log masuk dengan butang Google.'), gBox]);

    const logoutAll = h('button', { class: 'btn btn-danger' }, 'Log keluar semua peranti');
    logoutAll.addEventListener('click', () => busy(logoutAll, async () => {
      try { await api('/account/logout-all', { method: 'POST', body: {} }); ctx.signedOut('Anda telah log keluar daripada semua peranti.'); } catch (e) { toast(e.message, 'error'); }
    }));

    main.append(
      h('h1', {}, 'Akaun Saya'),
      h('section', { class: 'card' }, h('h2', {}, 'Maklumat'),
        h('dl', { class: 'dl' }, h('dt', {}, 'Nama'), h('dd', {}, u.nama), h('dt', {}, 'Peranan'), h('dd', {}, ROLE_LABEL[u.role]), h('dt', {}, 'No. IC'), h('dd', { class: 'num' }, u.ic_bertopeng || '-'))),
      h('section', { class: 'card' }, h('h2', {}, u.ada_kata_laluan ? 'Tukar Kata Laluan' : 'Tetapkan Kata Laluan'),
        h('p', { class: 'caption' }, 'Selepas ditukar, sesi pada peranti lain akan ditamatkan.'),
        passwordForm({ needCurrent: u.ada_kata_laluan, onDone: (nu) => { ctx.state.user = nu; toast('Kata laluan dikemas kini.'); render(); } })),
      gmail,
      h('section', { class: 'card' }, h('h2', {}, 'Sesi'), h('p', { class: 'muted' }, 'Gunakan jika anda log masuk pada telefon atau komputer orang lain.'), logoutAll),
    );
    if (!u.email) {
      renderGoogleButton(gBox, ctx.config.google_client_id, async (credential) => {
        try { const r = await api('/account/google/link', { method: 'POST', body: { credential } }); ctx.state.user = r.user; toast('Gmail berjaya dipautkan.'); render(); } catch (e) { gAlert.show(e.message); }
      }, 'continue_with').then((ok) => { if (!ok && !ctx.config.google_client_id) gBox.replaceWith(h('p', { class: 'caption' }, 'Log masuk Google belum dikonfigurasi.')); });
    }
  };
  render();
}
