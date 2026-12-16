/** Bersihkan teks untuk nama berkas (hapus karakter terlarang, rapikan spasi). */
export function safeName(t: string, max = 100): string {
  return (t || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').replace(/^[.\s-]+|[.\s-]+$/g, '').slice(0, max).trim();
}

/** Nama berkas unduhan surat: "Perihal (No Surat).pdf". Bila salah satu kosong, memakai yang ada. */
export function docFileName(title?: string | null, number?: string | null, ext = 'pdf'): string {
  const t = safeName(title || '', 90);
  const n = safeName(number || '', 70);
  const base = t && n ? `${t} (${n})` : t || n || 'dokumen';
  return `${base}.${ext}`;
}
