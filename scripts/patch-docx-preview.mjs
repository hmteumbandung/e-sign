// Perbaikan posisi tab docx-preview 0.3.5: titik tab dihitung dari tepi area teks, bukan dari indentasi paragraf.
import { readFileSync, writeFileSync } from 'node:fs';
const f = 'node_modules/docx-preview/dist/docx-preview.mjs';
writeFileSync(f, readFileSync(f, 'utf8').replace('const pOffset = pbb.left + marginLeft;', 'const pOffset = pbb.left - marginLeft;'));
