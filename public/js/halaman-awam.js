// Halaman awam (privasi, terma): isi nama persatuan daripada /api/config. Gagal senyap: teks lalai kekal.
fetch('/api/config').then((r) => r.json()).then((c) => {
  if (!c || !c.nama_persatuan) return;
  document.querySelectorAll('[data-persatuan]').forEach((e) => { e.textContent = c.nama_persatuan; });
}).catch(() => {});
