// Borang awam "Kemas kini maklumat ahli": dibuka melalui pautan #/kemas-kini/<kod>. Tidak memaparkan data sedia ada.
import { h, clear, field, alertBox, busy } from '../ui.js';
import { api } from '../api.js';
import { hakCipta, kredit } from '../kaki.js';

/** Medan alamat (textarea) dengan antara muka yang sama seperti field(). */
export function medanAlamat(nilai = '', { required = true } = {}) {
  const id = 'f-alamat-' + Math.random().toString(36).slice(2, 7);
  const input = h('textarea', { class: 'input', id, name: 'alamat', rows: 3, maxlength: 300, autocomplete: 'street-address', required }, nilai || '');
  const err = h('div', { class: 'field-error hidden', id: id + '-err' });
  const w = h('div', { class: 'field' }, h('label', { for: id }, 'Alamat rumah', required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null), input,
    h('div', { class: 'caption' }, 'No. rumah, jalan, poskod, bandar dan negeri.'), err);
  w.input = input;
  w.setError = (m) => { err.textContent = m || ''; err.classList.toggle('hidden', !m); input.setAttribute('aria-invalid', m ? 'true' : 'false'); if (m) input.setAttribute('aria-describedby', err.id); else input.removeAttribute('aria-describedby'); };
  return w;
}

/** Kotak "Tiada emel" yang mematikan medan emel. */
export function kotakTiadaEmel(em, teks) {
  const chk = h('input', { type: 'checkbox' });
  chk.addEventListener('change', () => { em.input.disabled = chk.checked; if (chk.checked) { em.input.value = ''; em.setError(''); } });
  const w = h('label', { class: 'check-row' }, chk, h('span', {}, teks)); w.input = chk;
  return w;
}

export async function renderBorangAhli(root, ctx, [kod = '']) {
  clear(root);
  const card = h('div', { class: 'card narrow borang-ahli' });
  root.append(h('main', { class: 'center-page' }, card));
  const kepala = () => [h('div', { class: 'auth-brand' }, h('img', { class: 'auth-logo sm', src: '/icons/logo-penuh.png', alt: 'Logo rasmi persatuan', width: 110, height: 116 }), h('h1', {}, 'Kemas kini maklumat ahli'), h('p', { class: 'caption' }, ctx.config.nama_persatuan || '')),
  ];
  const kaki = () => h('p', { class: 'auth-foot muted' }, hakCipta(), ' · ', kredit());
  if (ctx.state.user) {
    card.replaceChildren(...kepala(), h('p', {}, 'Anda sudah ada akaun dan sedang log masuk. Kemas kini terus dalam profil anda.'), h('a', { class: 'btn btn-primary btn-block', href: ctx.state.user.member_id ? '#/profil' : '#/' }, ctx.state.user.member_id ? 'Buka Profil Saya' : 'Ke sistem'), kaki());
    return;
  }
  let s;
  try { s = await api('/public/borang-ahli/semak', { method: 'POST', body: { kod } }); }
  catch (e) {
    card.replaceChildren(...kepala(), h('div', { class: 'alert alert-error', role: 'alert' }, e.message), h('button', { class: 'btn btn-primary btn-block', onclick: () => renderBorangAhli(root, ctx, [kod]) }, 'Cuba lagi'), kaki()); return;
  }
  if (!s.buka) { card.replaceChildren(...kepala(), h('div', { class: 'alert alert-info', role: 'status' }, 'Borang ini telah ditutup atau pautan tidak lengkap. Sila hubungi persatuan.'), h('a', { href: '#/laman' }, 'Ke laman utama'), kaki()); return; }

  const F = {
    ic: field({ label: 'No. Kad Pengenalan', name: 'ic', required: true, attrs: { inputmode: 'numeric', autocomplete: 'off', maxlength: 14, placeholder: 'Contoh: 800101045678' }, hint: '12 digit, tanpa sengkang.' }),
    nama: field({ label: 'Nama penuh', name: 'nama', required: true, attrs: { autocomplete: 'name', maxlength: 150 }, hint: 'Seperti dalam kad pengenalan.' }),
    no_telefon: field({ label: 'No. telefon', name: 'no_telefon', type: 'tel', required: true, attrs: { inputmode: 'tel', autocomplete: 'tel', placeholder: 'Contoh: 0123456789' } }),
    email: field({ label: 'Emel', name: 'email', type: 'email', required: true, attrs: { autocomplete: 'email', maxlength: 250, placeholder: 'nama@gmail.com' }, hint: 'Pautan akaun akan dihantar ke emel ini.' }),
    alamat: medanAlamat(),
  };
  F.ic.input.addEventListener('input', () => { F.ic.input.value = F.ic.input.value.replace(/[^0-9]/g, '').slice(0, 12); });
  const tiada = kotakTiadaEmel(F.email, 'Saya tiada emel');
  const setuju = h('input', { type: 'checkbox' }); const ralatSetuju = h('div', { class: 'field-error hidden' });
  const alert = alertBox();
  const btn = h('button', { class: 'btn btn-primary btn-block btn-main', type: 'submit' }, 'Hantar');
  const form = h('form', { novalidate: true }, F.ic, F.nama, F.no_telefon, F.email, tiada, F.alamat,
    h('div', { class: 'notice notis-ringkas' }, h('p', {}, 'Maklumat ini digunakan untuk mengemas kini rekod keahlian, membuka akaun e-Takmir, surat-menyurat rasmi dan urusan kebajikan ahli. Hanya pegawai persatuan yang berkaitan boleh melihatnya. ', h('a', { href: '/privasi', target: '_blank', rel: 'noopener' }, 'Dasar Privasi'))),
    h('label', { class: 'check-row' }, setuju, h('span', {}, 'Saya mengesahkan maklumat ini milik saya dan bersetuju ia diproses untuk tujuan di atas.')), ralatSetuju, alert, btn);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(btn, async () => {
      Object.values(F).forEach((f) => f.setError('')); alert.show(''); ralatSetuju.classList.add('hidden');
      try {
        const r = await api('/public/borang-ahli', { method: 'POST', body: { kod, tiada_emel: tiada.input.checked, setuju: setuju.checked, ...Object.fromEntries(Object.entries(F).map(([k, f]) => [k, f.input.value])) } });
        card.replaceChildren(...kepala(), h('div', { class: 'alert alert-success', role: 'status' }, r.mesej),
          h('p', {}, tiada.input.checked ? 'Selepas disahkan, persatuan akan menghubungi anda melalui telefon untuk memberi kod akaun.' : 'Selepas disahkan, pautan untuk membuka akaun akan dihantar ke emel anda. Semak juga folder spam.'),
          h('p', { class: 'muted' }, 'Tersilap isi? Buka semula pautan ini dan hantar borang sekali lagi.'), h('a', { href: '#/laman' }, 'Ke laman utama'), kaki());
        window.scrollTo(0, 0);
      } catch (err) {
        const ra = err.data && err.data.ralat;
        if (ra) {
          for (const [k, m] of Object.entries(ra)) F[k] && F[k].setError(m);
          if (ra.setuju) { ralatSetuju.textContent = ra.setuju; ralatSetuju.classList.remove('hidden'); }
          const pertama = Object.keys(F).find((k) => ra[k]); if (pertama) F[pertama].input.focus();
        }
        alert.show(err.kod === 'RANGKAIAN' ? 'Tidak dapat menghubungi sistem. Maklumat anda masih di sini; semak internet dan tekan Hantar sekali lagi.' : err.message);
      }
    });
  });
  card.replaceChildren(...kepala(), h('p', { class: 'muted' }, 'Isi semua ruangan. Maklumat akan disemak oleh persatuan sebelum akaun dibuka.'), form, kaki());
}
