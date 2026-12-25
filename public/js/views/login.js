// S-01 Log Masuk (F-01).
import { h, field, alertBox, busy } from '../ui.js';
import { api } from '../api.js';
import { renderGoogleButton } from '../google.js';
import { hakCipta, kredit } from '../kaki.js';

export function renderLogin(root, ctx, { mesej } = {}) {
  const ic = field({ label: 'No. Kad Pengenalan', name: 'ic', required: true, attrs: { inputmode: 'numeric', autocomplete: 'username', maxlength: '14', placeholder: 'Contoh: 800101045678' } });
  const pw = field({ label: 'Kata laluan', name: 'kata_laluan', type: 'password', required: true, attrs: { autocomplete: 'current-password', maxlength: '128' } });
  const alert = alertBox();
  const btn = h('button', { class: 'btn btn-primary btn-block btn-main', type: 'submit' }, 'Log Masuk');
  const gBox = h('div', { class: 'g-btn' });
  const form = h('form', { novalidate: true }, ic, pw, btn);

  ic.input.addEventListener('input', () => { ic.input.value = ic.input.value.replace(/[^0-9]/g, '').slice(0, 12); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    ic.setError(''); pw.setError(''); alert.show('');
    const v = ic.input.value.trim();
    if (!/^\d{12}$/.test(v)) return ic.setError('No. IC mesti 12 digit tanpa sengkang.');
    if (!pw.input.value) return pw.setError('Sila masukkan kata laluan.');
    await busy(btn, async () => {
      try {
        const r = await api('/auth/login', { method: 'POST', body: { ic: v, kata_laluan: pw.input.value } });
        ctx.signedIn(r.user);
      } catch (err) {
        alert.show(err.message);
        pw.input.value = '';
      }
    });
  });

  root.append(h('main', { class: 'center-page' }, h('div', { class: 'card narrow' },
    h('a', { class: 'laman-back', href: '#/laman' }, '‹ Laman utama'),
    h('div', { class: 'auth-brand' }, h('img', { class: 'auth-logo', src: '/icons/logo-penuh.png', alt: 'Logo rasmi persatuan', width: 200, height: 210 }), h('h1', {}, 'e-Takmir Melaka'), h('p', { class: 'muted' }, ctx.config.nama_persatuan || "Persatuan Guru Ta'amir Masjid & Madrasah Negeri Melaka (PERTAMA)")),
    mesej ? h('div', { class: 'alert alert-info', role: 'status' }, mesej) : null,
    alert, form,
    ctx.config.google_client_id ? h('div', { class: 'divider' }, h('span', {}, 'atau')) : null,
    gBox,
    ctx.config.emel ? h('p', { class: 'auth-foot' }, h('a', { href: '#/lupa' }, 'Lupa kata laluan atau belum aktifkan akaun?')) : null,
    h('p', { class: 'auth-foot' }, ctx.config.emel ? 'Ada kod aktivasi daripada admin? ' : 'Belum ada akaun atau lupa kata laluan? ', h('a', { href: '#/aktivasi' }, 'Aktifkan akaun dengan kod')),
    ctx.config.semak_resit ? h('p', { class: 'auth-foot' }, h('a', { href: '#/semak-resit' }, 'Semak kesahihan resit')) : null,
    h('p', { class: 'auth-foot' }, h('a', { href: '/privasi' }, 'Dasar Privasi'), ' · ', h('a', { href: '/terma' }, 'Terma Perkhidmatan')),
    h('p', { class: 'auth-foot muted' }, hakCipta(), ' · ', kredit()),
  )));

  renderGoogleButton(gBox, ctx.config.google_client_id, async (credential) => {
    alert.show('');
    try {
      const r = await api('/auth/google', { method: 'POST', body: { credential } });
      ctx.signedIn(r.user);
    } catch (err) { alert.show(err.message); }
  });
  ic.input.focus();
}
