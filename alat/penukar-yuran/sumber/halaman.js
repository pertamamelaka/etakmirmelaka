(function () {
  const $ = (id) => document.getElementById(id);
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'tiada'; // pdfjsWorker sudah dimuat dalam halaman ini
  const DAERAH = { 'MELAKA TENGAH': 'Melaka Tengah', 'ALOR GAJAH': 'Alor Gajah', JASIN: 'Jasin' };
  let pdf = null;
  const simpan = (d, nama) => XLSX.writeFile(PenukarYuran.bukuKerja(XLSX, d), nama);
  $('templat').addEventListener('click', () => simpan(PenukarYuran.CONTOH, 'templat-etakmir.xlsx'));
  $('fail').addEventListener('change', async () => {
    const f = $('fail').files[0]; $('hasil').hidden = true; $('ralat').textContent = ''; pdf = null;
    if (!f) return;
    try {
      pdf = await bacaPdf(new Uint8Array(await f.arrayBuffer()), (n, j) => { $('status').textContent = `Membaca halaman ${n} daripada ${j}...`; });
      $('status').textContent = '';
      $('daerah').value = DAERAH[pdf.daerah] || '';
      papar();
    } catch (e) { $('status').textContent = ''; $('ralat').textContent = e.message; }
  });
  $('daerah').addEventListener('change', papar); $('lalai').addEventListener('change', papar);
  function papar() {
    if (!pdf) return;
    const d = PenukarYuran.tukar(pdf.baris, { tahunLalai: Number($('lalai').value) || 2024, daerah: $('daerah').value });
    const jum = (k) => Object.values(d.ringkasan).reduce((a, r) => a + r[k], 0);
    $('bilahli').textContent = d.ahli.length; $('bilbayar').textContent = d.bayaran.length; $('bilsemak').textContent = d.semakan.length;
    $('jadual').replaceChildren(...PenukarYuran.TAHUN.map((y) => { const tr = document.createElement('tr'); const r = d.ringkasan[y]; for (const v of [y, r.HIJAU, r.KUNING, r.MERAH, r.BIRU, r.HITAM, r.LAIN]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); } return tr; }));
    const amaran = [];
    if (pdf.hilang.length) amaran.push(`Bil tidak dijumpai: ${pdf.hilang.join(', ')}.`);
    if (pdf.pendua.length) amaran.push(`Bil berulang: ${pdf.pendua.join(', ')}.`);
    if (jum('LAIN')) amaran.push(`${jum('LAIN')} sel warnanya tidak dikenali.`);
    if (!$('daerah').value) amaran.push('Pilih daerah.');
    $('amaran').textContent = amaran.join(' ');
    $('muat').disabled = !$('daerah').value;
    $('muat').onclick = () => simpan(d, `yuran-${$('daerah').value.toLowerCase().replace(/\s/g, '-')}.xlsx`);
    $('hasil').hidden = false;
  }
})();
