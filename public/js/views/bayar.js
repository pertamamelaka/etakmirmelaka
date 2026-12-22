// S-11 Pilih Kaedah Bayaran dan S-12 Hantar Slip. Pilihan bulan dibawa dari S-10 melalui sessionStorage.
import { h, mount, alertBox, busy, toast, field } from '../ui.js';
import { api } from '../api.js';
import { fileToPayload } from '../files.js';
import { rmText } from './kadar-yuran.js';

export async function renderBayar(main, ctx) {
  let pilihan;
  try { pilihan = JSON.parse(sessionStorage.getItem('bayar') || 'null'); } catch { pilihan = null; }
  if (!pilihan) { mount(main, h('h1', {}, 'Bayar Yuran'), h('p', {}, 'Tiada bulan dipilih. ', h('a', { href: '#/yuran-saya' }, 'Pilih di Yuran Saya'))); return; }
  const alert = alertBox();
  let q;
  try { q = await api('/dues/quote', { method: 'POST', body: pilihan }); }
  catch (e) { mount(main, h('h1', {}, 'Bayar Yuran'), h('div', { class: 'alert alert-error' }, e.message), h('a', { href: '#/yuran-saya' }, '‹ Kembali ke Yuran Saya')); return; }
  const st = (await api('/settings/umum')).settings;
  const area = h('div');

  const summary = h('section', { class: 'card' },
    h('div', { class: 'caption' }, pilihan.skop === 'Tahunan' ? `Bayaran tahunan ${q.tahun}` : pilihan.skop === 'Separa' ? 'Bayaran sebahagian' : `${q.bil_bulan} bulan dipilih`),
    h('div', { class: 'pay-total' }, rmText(q.jumlah_sen)),
    q.pecahan ? h('ul', { class: 'pecahan' }, q.pecahan.map((x) => h('li', {}, h('span', {}, `Yuran ${x.tahun}`), h('span', { class: 'num' }, rmText(x.jumlah_sen)), h('span', { class: 'caption' }, x.baki_sen ? `baki selepas ini ${rmText(x.baki_sen)}` : 'selesai')))) : null,
    h('p', { class: 'caption' }, q.pecahan ? 'Wang dimasukkan ke tahun paling lama dahulu.' : 'Jumlah dikira oleh sistem berdasarkan kadar yang ditetapkan.'));

  const online = h('button', { class: 'btn btn-primary btn-main btn-block', disabled: !st.online_tersedia }, 'Bayar online (FPX / DuitNow)');
  const manual = h('button', { class: 'btn btn-secondary btn-main btn-block' }, 'Saya sudah bank-in / pindahan: muat naik slip');
  online.addEventListener('click', () => showOnline());
  manual.addEventListener('click', () => showManual());

  function showManual() {
    const tarikh = field({ label: 'Tarikh bayar', name: 'tarikh_bayar', type: 'date', required: true, attrs: { max: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10), value: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10) } });
    const slip = field({ label: 'Slip bayaran', name: 'slip', type: 'file', required: true, attrs: { accept: 'image/jpeg,image/png,application/pdf' }, hint: 'Gambar (JPEG/PNG) atau PDF, maks 2 MB. Gambar dimampat automatik.' });
    const cat = h('textarea', { class: 'input', id: 'catatan', rows: 2, maxlength: 300 });
    const send = h('button', { class: 'btn btn-primary btn-main', type: 'submit' }, 'Hantar untuk kelulusan');
    const form = h('form', { class: 'card mt', novalidate: true },
      h('h2', {}, 'Hantar slip bayaran'),
      st.maklumat_bank ? h('div', { class: 'alert alert-info', style: 'white-space:pre-line' }, st.maklumat_bank) : h('p', { class: 'caption' }, 'Maklumat akaun bank persatuan: rujuk Bendahari.'),
      alert, tarikh, slip, h('div', { class: 'field' }, h('label', { for: 'catatan' }, 'Catatan (pilihan)'), cat),
      h('div', { class: 'actions' }, send, h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => area.replaceChildren() }, 'Batal')));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(send, async () => {
        alert.show(''); slip.setError(''); tarikh.setError('');
        const f = slip.input.files[0];
        if (!tarikh.input.value) return tarikh.setError('Pilih tarikh bayar.');
        if (!f) return slip.setError('Pilih fail slip.');
        try {
          const payload = await fileToPayload(f);
          const r = await api('/payments/manual', { method: 'POST', body: { ...pilihan, tarikh_bayar: tarikh.input.value, catatan: cat.value, slip: payload } });
          sessionStorage.removeItem('bayar');
          toast(`Slip dihantar (${r.rujukan}). Menunggu kelulusan Bendahari.`);
          ctx.go('bayaran/' + r.id);
        } catch (err) { alert.show(err.message); }
      });
    });
    area.replaceChildren(form);
    tarikh.input.focus();
  }

  function showOnline() {
    const em = field({ label: 'Email pembayar', name: 'payer_email', type: 'email', required: true, attrs: { autocomplete: 'email', value: ctx.state.user.email || '' }, hint: 'Bayarcash menghantar resit transaksi ke email ini.' });
    const tel = field({ label: 'No. telefon pembayar', name: 'payer_telefon', type: 'tel', required: true, attrs: { inputmode: 'numeric', autocomplete: 'tel' } });
    const go = h('button', { class: 'btn btn-primary btn-main', type: 'submit' }, `Teruskan ke pembayaran ${rmText(q.jumlah_sen)}`);
    const form = h('form', { class: 'card mt', novalidate: true }, h('h2', {}, 'Bayar online'), alert, em, tel,
      h('p', { class: 'caption' }, 'Anda akan dibawa ke halaman Bayarcash. Selepas bayar, anda kembali ke sistem dan status dikemas kini automatik.'),
      h('div', { class: 'actions' }, go, h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => area.replaceChildren() }, 'Batal')));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(go, async () => {
        alert.show(''); em.setError(''); tel.setError('');
        try {
          const r = await api('/payments/online', { method: 'POST', body: { ...pilihan, payer_email: em.input.value, payer_telefon: tel.input.value } });
          sessionStorage.removeItem('bayar');
          location.assign(r.url);
        } catch (err) {
          const x = err.data && err.data.ralat;
          if (x) { em.setError(x.payer_email); tel.setError(x.payer_telefon); } else alert.show(err.message);
        }
      });
    });
    area.replaceChildren(form);
  }

  mount(main, h('a', { href: '#/yuran-saya', class: 'back' }, '‹ Yuran Saya'), h('h1', {}, 'Bayar Yuran'), summary,
    h('section', { class: 'card mt' }, h('h2', {}, 'Pilih kaedah'), h('div', { class: 'stack' }, online, manual),
      st.online_tersedia ? null : h('p', { class: 'caption mt' }, 'Bayaran online belum diaktifkan. Sila guna pindahan bank dan muat naik slip.')),
    area);
}
