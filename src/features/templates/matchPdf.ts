/** Mencocokkan berkas PDF ke template: folder + nama (susunan "Unduh semua (ZIP)"), atau nama berkas yang unik. */
export type PdfTarget = { id: string; path: string; names: string[] }; // names: "Badan/Jenis/nama" dan nama berkas

const norm = (s: string) => s.replace(/\\/g, '/').replace(/\.(pdf|docx)$/i, '').trim().toLowerCase().replace(/[\s_]+/g, ' ');

export function matchPdf(entry: string, targets: PdfTarget[]): PdfTarget | 'ganda' | null {
  const parts = norm(entry).split('/');
  for (const n of [3, 2, 1]) { // dari yang paling spesifik
    if (parts.length < n) continue;
    const key = parts.slice(-n).join('/');
    const hit = targets.filter((t) => t.names.some((name) => norm(name).split('/').slice(-n).join('/') === key));
    if (hit.length === 1) return hit[0];
    if (hit.length > 1) return 'ganda';
  }
  return null;
}
