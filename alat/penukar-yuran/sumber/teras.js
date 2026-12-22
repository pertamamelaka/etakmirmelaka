// Penukar Yuran: logik teras (tanpa DOM). Dipakai oleh halaman dan ujian.
(function (g) {
  const TAHUN = [2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027];
  const p2 = (n) => String(n).padStart(2, '0');

  /** Warna piksel -> status sel ikut petunjuk PDF. */
  function warna(r, gg, b) {
    if (gg > 200 && r < 110 && b < 110) return 'HIJAU';
    if (r > 200 && gg > 200 && b < 90) return 'KUNING';
    if (r > 200 && gg < 70 && b < 70) return 'MERAH';
    if (r < 50 && gg < 90 && b > 60 && b < 160) return 'BIRU';
    if (r < 40 && gg < 40 && b < 40) return 'HITAM';
    if (r > 235 && gg > 235 && b > 235) return 'PUTIH';
    if (Math.abs(r - gg) < 12 && Math.abs(gg - b) < 12) return 'KELABU';
    return 'LAIN';
  }

  function tarikhSah(y, m, d) {
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  }

  /** Teks satu sel -> { rekod: [{rm, tarikh}], elaun, isu: [] }. tahunLalai dipakai bagi tarikh tanpa tahun. */
  function baca(teks, tahunLalai) {
    const isu = [];
    let t = String(teks || '').replace(/\s+/g, ' ').trim();
    // Tahun yang terpotong ke baris kedua: "30.11.202 4" -> "30.11.2024", "18.4.20 26" -> "18.4.2026".
    t = t.replace(/(\d{1,2}\.\d{1,2}\.)(\d{1,3}) (\d{1,3})(?![\d.])/g, (m, a, x, y) => (x.length + y.length === 4 && /^20/.test(x + y) ? a + x + y : m));
    const elaun = /elaun/i.test(t);
    const rekod = [];
    let cur = {};
    const tolak = () => { if (cur.rm !== undefined || cur.tarikh !== undefined) rekod.push({ rm: cur.rm ?? null, tarikh: cur.tarikh ?? null }); cur = {}; };
    const re = /RM\s*(\d+(?:\.\d{2})?)(?![\d.])|(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2}))?(?!\d)|(?<![\d.])(\d{2,3})(?![\d.])/gi;
    let baki = t.replace(re, ' ').replace(/[()]/g, ' ').replace(/elaun/ig, ' ').replace(/\s+/g, ' ').trim();
    for (const m of t.matchAll(re)) {
      if (m[1] !== undefined || m[5] !== undefined) {
        // Nombor tanpa "RM" (cth 120 pada dua tahun berturut) mungkin jumlah gabungan: jangan anggap sebagai jumlah tahun itu.
        if (m[5] !== undefined) { isu.push(`"${m[5]}" tanpa RM: mungkin jumlah gabungan beberapa tahun, jumlah dibiarkan kosong`); continue; }
        if (cur.rm !== undefined) tolak();
        cur.rm = Number(m[1]);
      } else {
        if (cur.tarikh !== undefined) tolak();
        const d = Number(m[2]), b = Number(m[3]);
        let y = m[4] ? Number(m[4]) : tahunLalai;
        if (!m[4]) isu.push(`"${m[0]}" tiada tahun, dianggap ${tahunLalai}`);
        else if (m[4].length === 2) y += 2000;
        if (tarikhSah(y, b, d)) cur.tarikh = `${p2(d)}/${p2(b)}/${y}`;
        else { cur.tarikh = null; isu.push(`Tarikh "${m[0]}" tidak sah`); }
      }
    }
    tolak();
    if (/resit/i.test(baki)) { isu.push('Bertanda RESIT: semak salinan resit untuk tarikh dan jumlah'); baki = baki.replace(/resit/ig, '').trim(); }
    if (baki) isu.push(`Teks tidak difahami: "${baki}"`);
    return { rekod, elaun, isu };
  }

  /** Baris PDF [{bil, nama, sel: {2020: {warna, teks}}}] -> { ahli, bayaran, semakan, ringkasan }. */
  function tukar(baris, { tahunLalai = 2024, daerah = '' } = {}) {
    const ahli = [], bayaran = [], semakan = [];
    const ringkasan = Object.fromEntries(TAHUN.map((y) => [y, { HIJAU: 0, KUNING: 0, MERAH: 0, BIRU: 0, HITAM: 0, LAIN: 0 }]));
    for (const r of baris) {
      const catat = (tahun, teks, isu, tindakan) => semakan.push({ bil: r.bil, nama: r.nama, tahun, teks, isu, tindakan });
      const w = (y) => r.sel[y]?.warna || 'LAIN';
      for (const y of TAHUN) { const k = w(y); ringkasan[y][k in ringkasan[y] ? k : 'LAIN']++; }
      const akhir = TAHUN[TAHUN.length - 1];
      const nota = String(r.sel[akhir]?.teks || '');
      const tamatKeahlian = w(akhir) === 'HITAM';
      const jadiAhli = TAHUN.filter((y) => y < akhir && w(y) !== 'BIRU');
      const mula = jadiAhli.length ? jadiAhli[0] : null;
      const hujung = jadiAhli.length ? jadiAhli[jadiAhli.length - 1] : null;
      let status = 'Aktif';
      if (tamatKeahlian) {
        status = /mening/i.test(nota) ? 'Meninggal Dunia' : /pencen|bersara/i.test(nota) ? 'Pencen' : 'Berhenti';
        if (!/mening|henti|pencen|bersara/i.test(nota)) catat(akhir, nota, 'Sel hitam tanpa sebab', 'Dianggap Berhenti');
      } else if (hujung !== null && hujung < akhir - 1) catat(hujung + 1, '', 'Sel biru di hujung tetapi tidak ditanda berhenti', 'Status dibiarkan Aktif: sahkan');
      if (mula === null) catat('', '', 'Semua tahun berwarna biru', 'Isi Tahun Mula dan Tahun Tamat sendiri');
      else for (const y of TAHUN) if (y > mula && y < hujung && w(y) === 'BIRU') catat(y, '', 'Sel biru di tengah tempoh keahlian', 'Perlu dikecualikan dalam sistem');
      ahli.push({ bil: r.bil, nama: r.nama, ic: '', daerah, telefon: '', emel: '', status, mula, tamat: tamatKeahlian ? hujung : null });
      if (r.nama.length < 3) catat('', r.nama, 'Nama tidak dapat dibaca', 'Isi nama sendiri');

      for (const y of TAHUN) {
        const k = w(y), teks = r.sel[y]?.teks || '';
        if (k === 'HIJAU' || k === 'KUNING') {
          const b = baca(teks, tahunLalai);
          const kaedah = b.elaun ? 'Potongan elaun' : '';
          const tambah = (x, st, c) => bayaran.push({ bil: r.bil, nama: r.nama, tahun: y, jumlah: x.rm, tarikh: x.tarikh || '', kaedah, status: st, catatan: c });
          if (k === 'HIJAU') {
            const rk = b.rekod.length ? b.rekod : [{ rm: null, tarikh: null }];
            rk.forEach((x, i) => tambah(x, i === rk.length - 1 ? 'Jelas' : 'Separa', [x.tarikh ? '' : 'Tiada tarikh', x.rm === null ? 'Jumlah ikut kadar tahun' : '', ...b.isu].filter(Boolean).join('; ')));
            if (rk.slice(0, -1).some((x) => x.rm === null)) catat(y, teks, 'Lebih satu tarikh tetapi jumlah setiap bayaran tidak dinyatakan', 'Isi jumlah bagi baris Separa');
          } else {
            const ada = b.rekod.filter((x) => x.rm !== null);
            ada.forEach((x) => tambah(x, 'Separa', [x.tarikh ? '' : 'Tiada tarikh', ...b.isu].filter(Boolean).join('; ')));
            if (ada.length !== b.rekod.length || !ada.length) catat(y, teks, 'Kuning (sebahagian) tanpa jumlah RM', 'Tambah baris dalam helaian Bayaran');
          }
          for (const i of b.isu) catat(y, teks, i, 'Sahkan dengan Bendahari');
        } else if (k === 'MERAH' && teks && y !== akhir) catat(y, teks, 'Sel merah tetapi ada teks', 'Tiada bayaran direkod: sahkan');
        else if (k === 'LAIN' || k === 'PUTIH' || k === 'KELABU') catat(y, teks, 'Warna sel tidak dikenali', 'Tiada bayaran direkod: sahkan');
      }
    }
    return { ahli, bayaran, semakan, ringkasan };
  }

  const PANDUAN = [
    ['TEMPLAT e-TAKMIR MELAKA'], [''],
    ['1. Helaian Ahli: isi lajur No. IC (12 digit, tanpa sengkang). Semak nama, status, Tahun Mula dan Tahun Tamat.'],
    ['2. Helaian Bayaran: No. IC terisi sendiri mengikut Bil. Satu baris = satu bayaran bagi satu tahun yuran.'],
    ['3. Helaian Semakan: perkara yang meragukan. Betulkan di helaian Ahli atau Bayaran.'],
    ['4. SIMPAN fail dalam Excel (Ctrl+S) sebelum muat naik supaya formula No. IC dikira.'],
    ['5. Dalam sistem: Kadar Yuran > tetapkan kadar setiap tahun. Import Guru > pilih fail ini. Kadar Yuran > Jana jadual. Import Bayaran Lama > pilih fail yang sama.'], [''],
    ['Status Bayaran'], ['Jelas = tahun itu dianggap selesai. Jumlah kosong = ikut kadar tahun itu.'], ['Separa = bayaran sebahagian. Jumlah RM wajib.'],
    ['Kosong = sistem tentukan sendiri: cukup kadar = Jelas, kurang = Separa.'], [''],
    ['Tarikh Bayar kosong dibenarkan untuk rekod lama. Ia direkod sebagai baki pembukaan dan tidak dikira dalam kutipan mana-mana tahun.'],
    ['Tahun yang belum dibayar tidak perlu ditulis. Sistem menjananya sebagai Belum Bayar.'], [''],
    ['Fail ini mengandungi data peribadi. Jangan hantar melalui WhatsApp atau AI. Padam selepas import disahkan.'],
  ];

  /** Hasil tukar() -> buku kerja SheetJS. */
  function bukuKerja(XLSX, d) {
    const wb = XLSX.utils.book_new();
    const helaian = (nama, aoa, lebar) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = lebar.map((wch) => ({ wch })); XLSX.utils.book_append_sheet(wb, ws, nama); return ws; };
    helaian('Panduan', PANDUAN, [130]);
    const nA = Math.max(d.ahli.length, 1);
    const wa = helaian('Ahli', [['Bil', 'Nama', 'No. IC', 'Daerah', 'Telefon', 'Emel', 'Status', 'Tahun Mula', 'Tahun Tamat'],
      ...d.ahli.map((a) => [a.bil, a.nama, a.ic, a.daerah, a.telefon, a.emel, a.status, a.mula, a.tamat])], [6, 44, 18, 16, 15, 28, 16, 12, 12]);
    for (let i = 2; i <= nA + 1; i++) for (const L of ['C', 'E']) wa[L + i] = { t: 's', v: String(wa[L + i]?.v ?? ''), z: '@' }; // teks: sifar hadapan kekal
    const wb2 = helaian('Bayaran', [['Bil', 'Nama', 'No. IC', 'Tahun', 'Bulan', 'Jumlah (RM)', 'Tarikh Bayar', 'Kaedah', 'Rujukan', 'Status Bayaran', 'Catatan'],
      ...d.bayaran.map((b) => [b.bil, b.nama, b.ic || '', b.tahun, b.bulan || '', b.jumlah, b.tarikh, b.kaedah, b.rujukan || '', b.status, b.catatan])], [6, 44, 18, 8, 8, 12, 14, 18, 16, 15, 60]);
    d.bayaran.forEach((b, i) => { if (!b.ic) { const v = `VLOOKUP(A${i + 2},Ahli!$A$2:$C$${nA + 1},3,FALSE)`; wb2['C' + (i + 2)] = { t: 's', v: '', f: `IF(${v}="","",${v})` }; } });
    helaian('Semakan', [['Bil', 'Nama', 'Tahun', 'Teks asal', 'Isu', 'Andaian / tindakan'], ...d.semakan.map((s) => [s.bil, s.nama, s.tahun, s.teks, s.isu, s.tindakan])], [6, 44, 8, 26, 56, 44]);
    if (d.ringkasan) helaian('Ringkasan', [['Tahun', 'Jelas (hijau)', 'Sebahagian (kuning)', 'Belum (merah)', 'Bukan ahli (biru)', 'Berhenti (hitam)', 'Tidak dikenali'],
      ...TAHUN.map((y) => { const r = d.ringkasan[y]; return [y, r.HIJAU, r.KUNING, r.MERAH, r.BIRU, r.HITAM, r.LAIN]; })], [8, 14, 20, 16, 18, 18, 16]);
    return wb;
  }

  const CONTOH = {
    ahli: [{ bil: 1, nama: 'CONTOH BIN CONTOH (PADAM BARIS INI)', ic: '800101045001', daerah: 'Melaka Tengah', telefon: '0123456789', emel: 'contoh@contoh.my', status: 'Aktif', mula: 2020, tamat: null }],
    bayaran: [
      { bil: 1, nama: 'CONTOH BIN CONTOH (PADAM BARIS INI)', tahun: 2024, jumlah: 60, tarikh: '30/11/2024', kaedah: 'Tunai', rujukan: 'R123', status: 'Jelas', catatan: 'Bayar penuh' },
      { bil: 1, nama: 'CONTOH BIN CONTOH (PADAM BARIS INI)', tahun: 2025, jumlah: 20, tarikh: '18/04/2026', kaedah: 'Potongan elaun', status: 'Separa', catatan: 'Bayar sebahagian' }],
    semakan: [],
  };
  g.PenukarYuran = { TAHUN, warna, baca, tukar, bukuKerja, CONTOH };
})(typeof globalThis !== 'undefined' ? globalThis : window);
