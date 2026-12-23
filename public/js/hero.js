// Slaid gambar latar header halaman hadapan. Pautan gambar ditetapkan di Tetapan (hero_gambar, satu pautan sebaris).
// Gambar yang gagal dimuatkan dilangkau; tanpa gambar, header kekal hijau. Teks header tidak bergerak.
import { h } from './ui.js';
import { icon } from './icons.js';

const SELANG = 6000; // ms bagi setiap gambar (animasi titik dalam CSS guna --hero-selang)

export function pautanHero(teks) {
  return String(teks || '').split('\n').map((x) => x.trim()).filter((x) => /^https:\/\//i.test(x));
}

/** Muat satu gambar; pulangkan elemen img atau null jika gagal. */
export function muatGambar(url) {
  return new Promise((ok) => {
    const img = new Image();
    img.alt = ''; img.decoding = 'async'; img.draggable = false; img.referrerPolicy = 'no-referrer';
    img.onload = () => ok(img); img.onerror = () => ok(null);
    img.src = url;
  });
}

export async function pasangHero(hero, teks) {
  const urls = pautanHero(teks);
  if (!urls.length) return;
  const muat = urls.map(muatGambar);
  // Papar gambar pertama yang berjaya secepat mungkin, yang lain menyusul.
  let mula = 0; let pertama = null;
  while (mula < muat.length && !(pertama = await muat[mula])) mula++;
  if (!pertama || !hero.isConnected) return;
  const bingkai = (img) => h('div', { class: 'hero-slaid' }, img);
  const pentas = h('div', { class: 'hero-pentas', 'aria-hidden': 'true' });
  const slaid = [bingkai(pertama)];
  slaid[0].classList.add('aktif');
  pentas.append(slaid[0]);
  hero.prepend(pentas);
  hero.classList.add('ada-gambar');
  const lain = (await Promise.all(muat.slice(mula + 1))).filter(Boolean);
  if (!lain.length || !hero.isConnected) return;
  for (const img of lain) { const s = bingkai(img); slaid.push(s); pentas.append(s); }
  kawal(hero, slaid);
}

function kawal(hero, slaid) {
  const kurangGerak = matchMedia('(prefers-reduced-motion: reduce)');
  let kini = 0; let sibuk = false; let jeda = kurangGerak.matches; let tahan = false; let baki = SELANG; let tMula = 0; let timer = null;

  const titik = slaid.map((_, i) => h('button', { type: 'button', class: 'hero-titik', 'aria-label': `Gambar ${i + 1} daripada ${slaid.length}`, onclick: () => pergi(i, i > kini ? 1 : -1) }, h('i', {}, h('b'))));
  const anak = (arah, label, d) => {
    const b = h('button', { type: 'button', class: 'hero-btn', 'aria-label': label, onclick: () => pergi(kini + arah, arah) });
    b.append(icon(d, 18)); return b;
  };
  const main = h('button', { type: 'button', class: 'hero-btn', onclick: () => { jeda = !jeda; lukisMain(); segerak(); } });
  const bar = h('div', { class: 'laman-wrap hero-bar', role: 'group', 'aria-label': 'Gambar header' },
    anak(-1, 'Gambar sebelum', 'kiri'), h('div', { class: 'hero-titik-row' }, titik), anak(1, 'Gambar seterusnya', 'kanan'), main);

  function lukisMain() {
    main.replaceChildren(icon(jeda ? 'main' : 'jeda', 16));
    main.setAttribute('aria-label', jeda ? 'Main semula slaid' : 'Hentikan slaid');
  }
  function tanda() {
    titik.forEach((t, i) => { t.classList.toggle('aktif', i === kini); if (i === kini) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
  }
  /** Mulakan atau hentikan kiraan ikut keadaan (jeda, tetikus di atas, tab tersembunyi). Baki masa dikekalkan. */
  function segerak() {
    const jalan = !jeda && !tahan && !document.hidden && !sibuk;
    hero.classList.toggle('hero-henti', !jalan);
    if (jalan && !timer) { tMula = Date.now(); timer = setTimeout(() => { timer = null; pergi(kini + 1, 1); }, baki); }
    else if (!jalan && timer) { clearTimeout(timer); timer = null; baki = Math.max(400, baki - (Date.now() - tMula)); }
  }
  function pergi(ke, arah) {
    const n = (ke + slaid.length) % slaid.length;
    if (!hero.isConnected) return tamat();
    if (n === kini || sibuk) return;
    clearTimeout(timer); timer = null; baki = SELANG; sibuk = true;
    const lama = slaid[kini]; const baru = slaid[n];
    kini = n;
    baru.classList.add('aktif'); lama.classList.add('keluar');
    tanda(); segerak();
    const siap = () => { lama.classList.remove('aktif', 'keluar'); sibuk = false; segerak(); };
    if (kurangGerak.matches) {
      baru.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 }).finished.then(siap, siap);
      return;
    }
    const o = { duration: 900, easing: 'cubic-bezier(.65, 0, .2, 1)' };
    // Gambar baharu masuk penuh; gambar lama bergerak lebih perlahan di belakangnya (kesan parallax).
    lama.animate([{ transform: 'none' }, { transform: `translateX(${-35 * arah}%)` }], o);
    baru.animate([{ transform: `translateX(${100 * arah}%)` }, { transform: 'none' }], o).finished.then(siap, siap);
  }

  const onNampak = () => (hero.isConnected ? segerak() : tamat());
  document.addEventListener('visibilitychange', onNampak);
  function tamat() { clearTimeout(timer); timer = null; document.removeEventListener('visibilitychange', onNampak); }

  // Berhenti seketika bila tetikus di atas header atau papan kekunci berada pada kawalan slaid.
  hero.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { tahan = true; segerak(); } });
  hero.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { tahan = false; segerak(); } });
  bar.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) { tahan = true; segerak(); } });
  bar.addEventListener('focusout', () => { tahan = hero.matches(':hover') && matchMedia('(hover: hover)').matches; segerak(); });
  // Leret kiri/kanan di telefon; leretan menegak kekal untuk skrol halaman.
  let x0 = null; let y0 = 0;
  hero.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
  hero.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; const dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) pergi(kini + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  }, { passive: true });

  hero.style.setProperty('--hero-selang', SELANG + 'ms');
  hero.append(bar); hero.classList.add('ada-slaid');
  lukisMain(); tanda(); segerak();
}
