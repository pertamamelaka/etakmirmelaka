const $ = (id) => document.getElementById(id);
const alertEl = $('alert');
$('ic').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 12); });
$('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  alertEl.classList.add('hidden');
  const btn = $('btn');
  btn.disabled = true; btn.textContent = 'Memproses...';
  try {
    const res = await fetch('/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ setup_token: $('token').value, nama: $('nama').value, ic: $('ic').value }) });
    const d = await res.json();
    if (!res.ok) throw new Error(d.mesej || 'Gagal.');
    $('f').classList.add('hidden');
    $('pw').textContent = d.kata_laluan_sementara;
    $('done').classList.remove('hidden');
  } catch (err) {
    alertEl.textContent = err.message; alertEl.classList.remove('hidden');
  } finally { btn.disabled = false; btn.textContent = 'Cipta Admin'; }
});
