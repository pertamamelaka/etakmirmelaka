// Tukar kata laluan sementara (wajib sebelum guna sistem).
import { h, field, alertBox, busy } from '../ui.js';
import { api } from '../api.js';

export function passwordForm({ needCurrent = true, onDone, submitLabel = 'Tukar Kata Laluan' }) {
  const cur = needCurrent ? field({ label: 'Kata laluan semasa', name: 'semasa', type: 'password', required: true, attrs: { autocomplete: 'current-password', maxlength: '128' } }) : null;
  const pw = field({ label: 'Kata laluan baharu', name: 'baharu', type: 'password', required: true, attrs: { autocomplete: 'new-password', maxlength: '128' }, hint: 'Sekurang-kurangnya 8 aksara.' });
  const pw2 = field({ label: 'Sahkan kata laluan baharu', name: 'sahkan', type: 'password', required: true, attrs: { autocomplete: 'new-password', maxlength: '128' } });
  const alert = alertBox();
  const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, submitLabel);
  const form = h('form', { novalidate: true }, alert, cur, pw, pw2, btn);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    [cur, pw, pw2].forEach((f) => f && f.setError('')); alert.show('');
    if (cur && !cur.input.value) return cur.setError('Sila masukkan kata laluan semasa.');
    if (pw.input.value.length < 8) return pw.setError('Kata laluan mesti sekurang-kurangnya 8 aksara.');
    if (pw.input.value !== pw2.input.value) return pw2.setError('Kata laluan tidak sama.');
    await busy(btn, async () => {
      try {
        const r = await api('/account/password', { method: 'POST', body: { semasa: cur ? cur.input.value : undefined, baharu: pw.input.value } });
        form.reset();
        onDone(r.user);
      } catch (err) {
        if (err.kod === 'KATA_LALUAN_SALAH') cur.setError(err.message);
        else if (err.kod === 'KATA_LALUAN_LEMAH') pw.setError(err.message);
        else alert.show(err.message);
      }
    });
  });
  return form;
}

export function renderTukarPaksa(root, ctx) {
  root.append(h('main', { class: 'center-page' }, h('div', { class: 'card narrow' },
    h('h1', {}, 'Tukar Kata Laluan'),
    h('p', { class: 'muted' }, 'Anda menggunakan kata laluan sementara. Sila tetapkan kata laluan baharu sebelum meneruskan.'),
    passwordForm({ needCurrent: true, submitLabel: 'Simpan dan Teruskan', onDone: (u) => { ctx.state.user = u; ctx.go(''); } }),
    h('p', { class: 'auth-foot' }, h('button', { class: 'btn btn-ghost', onclick: () => ctx.logout() }, 'Log keluar')),
  )));
}
