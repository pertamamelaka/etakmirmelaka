// S-04 Tetapkan kata laluan melalui pautan emel (jemputan atau lupa kata laluan). Token dalam fragmen URL.
import { h, field, alertBox, busy } from '../ui.js';
import { api } from '../api.js';

export async function renderTetapSemula(root, ctx) {
  const token = new URLSearchParams(location.hash.split('?')[1] || '').get('t') || '';
  const card = h('div', { class: 'card narrow' }, h('p', { class: 'muted' }, 'Menyemak pautan...'));
  root.append(h('main', { class: 'center-page' }, card));
  const tamat = (mesej) => card.replaceChildren(h('h1', {}, 'Pautan tidak sah'), h('div', { class: 'alert alert-error' }, mesej || 'Pautan tidak sah atau telah tamat.'),
    ctx.config.emel ? h('p', {}, h('a', { href: '#/lupa' }, 'Minta pautan baharu')) : h('p', { class: 'muted' }, 'Minta kod aktivasi baharu daripada admin.'),
    h('p', { class: 'auth-foot' }, h('a', { href: '#/log-masuk' }, '← Kembali ke Log Masuk')));
  let info;
  try { info = await api('/auth/pautan/semak', { method: 'POST', body: { token } }); } catch (e) { return tamat(e.message); }
  if (!info.sah) return tamat();
  history.replaceState(null, '', '#/tetap-semula'); // buang token daripada bar alamat dan sejarah
  const pw = field({ label: 'Kata laluan baharu', name: 'pw', type: 'password', required: true, attrs: { autocomplete: 'new-password', minlength: '8', maxlength: '128' }, hint: 'Sekurang-kurangnya 8 aksara.' });
  const pw2 = field({ label: 'Sahkan kata laluan', name: 'pw2', type: 'password', required: true, attrs: { autocomplete: 'new-password', maxlength: '128' } });
  const alert = alertBox();
  const btn = h('button', { class: 'btn btn-primary btn-block btn-main', type: 'submit' }, info.jenis === 'jemputan' ? 'Aktifkan akaun' : 'Simpan kata laluan');
  const form = h('form', { novalidate: true }, pw, pw2, btn);
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); pw.setError(''); pw2.setError(''); alert.show('');
    if (pw.input.value.length < 8) return pw.setError('Kata laluan mesti sekurang-kurangnya 8 aksara.');
    if (pw.input.value !== pw2.input.value) return pw2.setError('Kata laluan tidak sama.');
    await busy(btn, async () => {
      try {
        const r = await api('/auth/pautan', { method: 'POST', body: { token, kata_laluan: pw.input.value } });
        ctx.signedIn(r.user, info.jenis === 'jemputan' ? 'Akaun berjaya diaktifkan.' : 'Kata laluan berjaya ditetapkan.');
      } catch (err) { if (err.kod === 'PAUTAN_TAMAT') tamat(err.message); else if (err.kod === 'KATA_LALUAN_LEMAH') pw.setError(err.message); else alert.show(err.message); }
    });
  });
  card.replaceChildren(h('h1', {}, info.jenis === 'jemputan' ? 'Aktifkan akaun' : 'Tetapkan kata laluan'),
    h('p', { class: 'muted' }, `Salam ${info.nama}. Pilih kata laluan baharu untuk akaun e-Takmir anda.`), alert, form);
}
