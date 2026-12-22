// Baca PDF dalam pelayar: teks daripada pdf.js, warna sel daripada halaman yang dilukis pada kanvas.
async function bacaPdf(buf, kemajuan) {
  const T = PenukarYuran.TAHUN, S = 2;
  const pdf = await pdfjsLib.getDocument({ data: buf, isEvalSupported: false, disableAutoFetch: true, useSystemFonts: true }).promise;
  let pusat = null, xBil = null, daerah = '';
  const baris = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    kemajuan(n, pdf.numPages);
    const pg = await pdf.getPage(n);
    const vp = pg.getViewport({ scale: S });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const k = c.getContext('2d', { willReadFrequently: true });
    k.fillStyle = '#fff'; k.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: k, viewport: vp }).promise;
    const px = k.getImageData(0, 0, c.width, c.height).data;
    const pt = (x, y) => { const i = (Math.round(y) * c.width + Math.round(x)) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    const item = (await pg.getTextContent()).items.filter((t) => t.str.trim()).map((t) => {
      const m = pdfjsLib.Util.transform(vp.transform, t.transform); const h = Math.hypot(m[2], m[3]);
      return { s: t.str, x: m[4], w: t.width * S, y: m[5] - h * 0.35 };
    });
    let atas = 0;
    if (!pusat) {
      // Kepala jadual: tahun 2020..2027 pada satu baris, dan "BIL".
      const kepala = {};
      for (const y of T) { const calon = item.filter((t) => t.s.trim() === String(y)); for (const t of calon) if (calon.length === 1 || item.some((u) => u.s.trim() === '2021' && Math.abs(u.y - t.y) < 8)) kepala[y] = t; }
      const bil = item.find((t) => /^BIL\.?$/i.test(t.s.trim()));
      if (T.some((y) => !kepala[y]) || !bil) { if (n === pdf.numPages) break; continue; }
      pusat = T.map((y) => kepala[y].x + kepala[y].w / 2); xBil = bil; atas = bil.y;
      const d = item.map((t) => t.s).join(' ').toUpperCase().match(/MELAKA TENGAH|ALOR GAJAH|JASIN/); if (d) daerah = d[0];
    }
    const jarak = (pusat[7] - pusat[0]) / 7;
    const xNama = pusat[0] - jarak / 2; // tepi kanan lajur nama
    const xNo = xBil.x + xBil.w / 2;
    // Garisan mendatar jadual pada lajur BIL.
    const xa = xBil.x - 6 * S / 2, garis = [];
    for (let y = Math.max(0, Math.floor(atas)); y < c.height; y++) {
      let gelap = true;
      for (let x = xa; x < xa + 12; x += 2) { const p = pt(x, y); if (p[0] + p[1] + p[2] > 390) { gelap = false; break; } }
      if (gelap && (!garis.length || y - garis[garis.length - 1] > 4)) garis.push(y);
    }
    const nombor = item.filter((t) => /^\d{1,3}\.?$/.test(t.s.trim()) && Math.abs(t.x + t.w / 2 - xNo) < 14 * S / 2 + 6 && t.y > atas);
    for (const no of nombor.sort((a, b) => a.y - b.y)) {
      const y0 = Math.max(...garis.filter((g) => g < no.y), -1), y1 = Math.min(...garis.filter((g) => g > no.y), Infinity);
      if (y0 < 0 || y1 === Infinity) throw new Error(`Sempadan baris Bil ${no.s.trim()} (halaman ${n}) tidak dijumpai.`);
      const dalam = item.filter((t) => t.y > y0 && t.y < y1);
      const susun = (a) => { const o = a.slice().sort((p, q) => (Math.abs(p.y - q.y) > 5 ? p.y - q.y : p.x - q.x)); let s = ''; o.forEach((t, i) => { const l = o[i - 1]; const rapat = l && Math.abs(l.y - t.y) <= 5 && t.x - (l.x + l.w) < 1.5; s += (l && !rapat ? ' ' : '') + t.s; }); return s.replace(/\s+/g, ' ').trim(); };
      const nama = susun(dalam.filter((t) => t !== no && t.x > no.x + no.w && t.x + t.w / 2 < xNama));
      const sel = {};
      T.forEach((y, i) => {
        const a = pusat[i] - jarak / 2 + 8, b = pusat[i] + jarak / 2 - 8, kira = {};
        for (const yy of [y0 + 7, y0 + 10, y1 - 10, y1 - 7]) for (let x = a; x <= b; x += 6) { const w = PenukarYuran.warna(...pt(x, yy)); kira[w] = (kira[w] || 0) + 1; }
        sel[y] = { warna: Object.entries(kira).sort((p, q) => q[1] - p[1])[0][0], teks: susun(dalam.filter((t) => { const m = t.x + t.w / 2; return m >= pusat[i] - jarak / 2 && m < pusat[i] + jarak / 2; })) };
      });
      baris.push({ bil: Number(no.s.replace('.', '')), nama, sel });
    }
    c.width = 0;
  }
  if (!pusat) throw new Error('Kepala jadual (BIL, 2020 hingga 2027) tidak dijumpai. Alat ini hanya untuk PDF senarai yuran lama persatuan.');
  const bil = baris.map((b) => b.bil);
  const hilang = []; for (let i = 1; i <= Math.max(...bil); i++) if (!bil.includes(i)) hilang.push(i);
  return { baris, daerah, hilang, pendua: bil.filter((b, i) => bil.indexOf(b) !== i) };
}
