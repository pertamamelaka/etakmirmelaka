// F-19: butang peringatan WhatsApp (wa.me). Mesej hanya dihantar bila pengguna tekan Hantar dalam WhatsApp.
import { h, toast } from '../ui.js';
import { api } from '../api.js';

export function waButton(row) {
  const b = h('button', { class: 'btn btn-secondary btn-sm', type: 'button', 'aria-label': `Peringatan WhatsApp kepada ${row.nama}` }, 'WhatsApp');
  b.addEventListener('click', async () => {
    // Buka tetingkap dahulu (dalam klik) supaya tidak disekat penyekat pop-up.
    const w = window.open('about:blank', '_blank');
    b.disabled = true;
    try {
      const d = await api(`/members/${row.member_id}/peringatan-wa`, { method: 'POST', body: {} });
      if (!d.ada_telefon) {
        if (w) w.close();
        await navigator.clipboard?.writeText(d.teks).catch(() => {});
        toast('Tiada nombor telefon sah untuk guru ini. Mesej disalin ke papan klip.', 'error');
        return;
      }
      if (w) { w.opener = null; w.location.href = d.url; } else location.href = d.url;
    } catch (e) { if (w) w.close(); toast(e.message, 'error'); } finally { b.disabled = false; }
  });
  return b;
}
