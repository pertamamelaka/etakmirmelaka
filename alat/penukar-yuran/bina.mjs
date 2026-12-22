// Bina penukar-yuran.html (satu fail, luar talian). Guna: node alat/penukar-yuran/bina.mjs <folder pdfjs-dist@3.11.174>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
const di = dirname(fileURLToPath(import.meta.url));
const pdfjs = process.argv[2]; if (!pdfjs) throw new Error('Beri laluan folder pdfjs-dist');
const baca = (p) => readFileSync(p, 'utf8').replace(/\/\/# sourceMappingURL=.*$/m, '').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const skrip = [join(pdfjs, 'legacy/build/pdf.min.js'), join(pdfjs, 'legacy/build/pdf.worker.min.js'), join(di, '../../public/vendor/xlsx.full.min.js'),
  ...['teras.js', 'pdf.js', 'halaman.js'].map((f) => join(di, 'sumber', f))].map((p) => `<script>${baca(p)}</script>`).join('\n');
const html = readFileSync(join(di, 'sumber/halaman.html'), 'utf8');
writeFileSync(join(di, 'penukar-yuran.html'), html.replace('<!--SKRIP-->', () => skrip));
console.log('Siap:', join(di, 'penukar-yuran.html'));
