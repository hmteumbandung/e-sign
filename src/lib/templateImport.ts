import { JENIS_SURAT } from './instansi';

/** Membaca nama berkas template resmi, mis. "02_Surat_Keputusan_Skep_BPH.docx" -> jenis 02, badan/departemen BPH. */
export function parseTemplateName(path: string): { code: string; group: string; file: string; jenisName: string } | null {
  const file = path.split('/').pop() || path;
  const m = /^(\d{2})_.+_([A-Za-z0-9-]+)\.docx$/i.exec(file);
  if (!m || file.startsWith('~$') || path.includes('__MACOSX')) return null;
  const j = JENIS_SURAT.find((x) => x.code === m[1]);
  if (!j) return null;
  return { code: j.code, group: m[2].toUpperCase(), file, jenisName: j.name };
}
