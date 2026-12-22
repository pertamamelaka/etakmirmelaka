// S-02 Aktivasi Akaun (F-02): IC + kod, set kata laluan dan/atau pautkan Gmail.
import { h, field, alertBox, busy } from '../ui.js';
import { api } from '../api.js';
import { renderGoogleButton } from '../google.js';

export function renderAktivasi(root, ctx) {
  const ic = field({ label: 'No. Kad Pengenalan', name: 'ic', required: true, attrs: { inputmode: 'numeric', autocomplete: 'username', maxlength: '12' } });
  const kod = field({ label: 'Kod aktivasi (8 aksara)', name: 'kod', required: true, attrs: { autocomplete: 'one-time-code', maxlength: '9', autocapitalize: 'characters', spellcheck: 'false' }, hint: 'Kod diberi oleh admin persatuan melalui WhatsApp. Sah 7 hari dan sekali guna.' });
  const pw = field({ label: 'Kata laluan baharu', name: 'pw', type: 'password', attrs: { autocomplete: 'new-password', minlength: '8', maxlength: '128' }, hint: 'Sekurang-kurangnya 8 aksara.' });
  const pw2 = field({ label: 'Sahkan kata laluan', name: 'pw2', type: 'password', attrs: { autocomplete: 'new-password', maxlength: '128' } });
  const alert = alertBox();
  const btn = h('button', { class: 'btn btn-primary btn-block btn-main', type: 'submit' }, 'Aktifkan Akaun');
  const gBox = h('div', { class: 'g-btn' });

  ic.input.addEventListener('input', () => { ic.input.value = ic.input.value.replace(/[^0-9]/g, '').slice(0, 12); });
  kod.input.addEventListener('input', () => { kod.input.value = kod.input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); });

  const basicValid = () => {
    [ic, kod, pw, pw2].forEach((f) => f.setError('')); alert.show('');
    let ok = true;
    if (!/^\d{12}$/.test(ic.input.value)) { ic.setError('No. IC mesti 12 digit tanpa sengkang.'); ok = false; }
    if (kod.input.value.length !== 8) { kod.setError('Kod aktivasi mesti 8 aksara.'); ok = false; }
    return ok;
  };
  const submit = async (extra) => {
    try {
      const r = await api('/auth/activate', { method: 'POST', body: { ic: ic.input.value, kod: kod.input.value, ...extra } });
      ctx.signedIn(r.user, 'Akaun berjaya diaktifkan.');
    } catch (err) {
      if (err.kod === 'KATA_LALUAN_LEMAH') pw.setError(err.message); else alert.show(err.message);
    }
  };

  const form = h('form', { novalidate: true }, ic, kod, pw, pw2, btn);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!basicValid()) return;
    if (pw.input.value.length < 8) return pw.setError('Kata laluan mesti sekurang-kurangnya 8 aksara.');
    if (pw.input.value !== pw2.input.value) return pw2.setError('Kata laluan tidak sama.');
    await busy(btn, () => submit({ kata_laluan: pw.input.value }));
  });

  root.append(h('main', { class: 'center-page' }, h('div', { class: 'card narrow' },
    h('h1', {}, 'Aktifkan Akaun'),
    h('p', { class: 'muted' }, 'Masukkan No. IC dan kod aktivasi, kemudian tetapkan kata laluan. Anda juga boleh terus guna Gmail.'),
    alert, form,
    ctx.config.google_client_id ? h('div', { class: 'divider' }, h('span', {}, 'atau aktifkan dengan Gmail')) : null,
    gBox,
    h('p', { class: 'auth-foot' }, h('a', { href: '#/log-masuk' }, '← Kembali ke Log Masuk')),
  )));

  renderGoogleButton(gBox, ctx.config.google_client_id, async (credential) => {
    if (!basicValid()) return alert.show('Isi No. IC dan kod aktivasi dahulu, kemudian tekan butang Google.');
    const extra = { google_credential: credential };
    if (pw.input.value) {
      if (pw.input.value.length < 8) return pw.setError('Kata laluan mesti sekurang-kurangnya 8 aksara.');
      if (pw.input.value !== pw2.input.value) return pw2.setError('Kata laluan tidak sama.');
      extra.kata_laluan = pw.input.value;
    }
    await submit(extra);
  }, 'continue_with');
  ic.input.focus();
}
