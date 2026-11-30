// Menyalin font standar, CMap, ICC, dan WASM pdf.js ke public/pdfjs agar pratinjau PDF memakai font yang SAMA
// di semua perangkat (tidak bergantung pada font yang terpasang di PC/HP). Dijalankan otomatis sebelum dev/build.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const out = join(root, 'public', 'pdfjs');
if (!existsSync(src)) {
  console.error('pdfjs-dist belum terpasang. Jalankan "npm install" terlebih dahulu.');
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const dir of ['standard_fonts', 'cmaps', 'iccs', 'wasm']) {
  if (existsSync(join(src, dir))) cpSync(join(src, dir), join(out, dir), { recursive: true });
  else console.warn(`Peringatan: pdfjs-dist/${dir} tidak ditemukan.`);
}
console.log('Aset pdf.js disalin ke public/pdfjs');
