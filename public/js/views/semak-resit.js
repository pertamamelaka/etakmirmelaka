// S-30 Semak Resit Awam (F-18): tanpa log masuk. Paparkan no. resit, tarikh, jumlah, nama bertopeng. Tiada IC.
import { h, mount, alertBox, busy, fmtDate } from '../ui.js';
import { api } from '../api.js';
import { rmText } from './kadar-yuran.js';

export function renderSemakResit(root, ctx) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const alert = alertBox();
  const out = h('div');
  const kod = h('input', { class: 'input mono', id: 'kod', name: 'kod', maxlength: 14, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'Cth: ABCD2345EF', value: q.get('kod') || '' });
  const go = h('button', { class: 'btn btn-primary btn-main', type: 'submit' }, 'Semak');
  async function semak() {
    alert.show(''); out.replaceChildren();
    try {
      const d = await api('/public/semak-resit', { method: 'POST', body: { kod: kod.value } });
      if (!d.resit) { out.append(h('div', { class: 'alert alert-error' }, d.mesej)); return; }
      const r = d.resit;
      out.append(h('section', { class: 'card mt' },
        d.sah ? h('div', { class: 'alert alert-success' }, 'Resit ini SAH dan direkodkan dalam sistem.') : h('div', { class: 'alert alert-warning' }, 'Resit dijumpai tetapi bayaran tidak lagi berstatus diluluskan. Sila hubungi bendahari persatuan.'),
        h('dl', { class: 'dl' }, [['Persatuan', r.persatuan], ['No. resit', r.no_resit], ['Tarikh', fmtDate(r.tarikh_resit)], ['Jumlah', rmText(r.jumlah_sen)], ['Nama pembayar', r.nama], ['Jenis', `Yuran ${String(r.skop || '').toLowerCase()}`]]
          .flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))));
    } catch (e) { alert.show(e.message); }
  }
  const form = h('form', { novalidate: true }, alert,
    h('div', { class: 'field' }, h('label', { for: 'kod' }, 'Kod semakan (10 aksara, tertera pada resit)'), kod), go);
  form.addEventListener('submit', (e) => { e.preventDefault(); busy(go, semak); });
  mount(root, h('main', { class: 'center-page' }, h('div', { class: 'card narrow' },
    h('div', { class: 'auth-brand' }, h('img', { class: 'auth-logo', src: '/icons/logo-penuh.png', alt: 'Logo rasmi persatuan', width: 200, height: 210 }), h('h1', {}, 'Semak Resit'), h('p', { class: 'muted' }, ctx.config.nama_persatuan || "Persatuan Guru Ta'amir Masjid & Madrasah Negeri Melaka (PERTAMA)")),
    form, out,
    h('p', { class: 'auth-foot' }, h('a', { href: '#/' }, ctx.state.user ? '‹ Kembali ke sistem' : '‹ Log masuk')))));
  if (kod.value) busy(go, semak);
}
