// S-03 Lupa kata laluan: IC -> pautan dihantar ke emel dalam rekod. Mesej sama sama ada IC wujud atau tidak.
import { h, field, alertBox, busy } from '../ui.js';
import { api } from '../api.js';

export function renderLupa(root, ctx) {
  const ic = field({ label: 'No. Kad Pengenalan', name: 'ic', required: true, attrs: { inputmode: 'numeric', autocomplete: 'username', maxlength: '12' } });
  ic.input.addEventListener('input', () => { ic.input.value = ic.input.value.replace(/[^0-9]/g, '').slice(0, 12); });
  const alert = alertBox();
  const btn = h('button', { class: 'btn btn-primary btn-block btn-main', type: 'submit' }, 'Hantar pautan ke emel');
  const form = h('form', { novalidate: true }, ic, btn);
  const card = h('div', { class: 'card narrow' });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); ic.setError(''); alert.show('');
    if (!/^\d{12}$/.test(ic.input.value)) return ic.setError('No. IC mesti 12 digit tanpa sengkang.');
    await busy(btn, async () => {
      try {
        const r = await api('/auth/lupa', { method: 'POST', body: { ic: ic.input.value } });
        card.replaceChildren(h('h1', {}, 'Semak emel anda'), h('div', { class: 'alert alert-success', role: 'status' }, r.mesej),
          h('p', { class: 'muted' }, 'Tidak terima emel dalam beberapa minit? Pastikan emel dalam rekod persatuan betul. Jika tiada, minta admin kemas kini emel anda atau beri kod aktivasi.'),
          h('p', { class: 'auth-foot' }, h('a', { href: '#/log-masuk' }, '← Kembali ke Log Masuk')));
      } catch (err) { alert.show(err.message); }
    });
  });
  card.append(h('h1', {}, 'Lupa kata laluan'),
    h('p', { class: 'muted' }, 'Masukkan No. IC. Kami akan menghantar pautan untuk memilih kata laluan baharu ke emel yang didaftarkan dalam rekod persatuan.'),
    alert, form, h('p', { class: 'auth-foot' }, h('a', { href: '#/log-masuk' }, '← Kembali ke Log Masuk')));
  root.append(h('main', { class: 'center-page' }, card));
}
