/** Logika murni sertifikat massal: daftar nama peserta & kemajuan yang tersimpan. */

/** Daftar nama dari teks tempelan (satu nama per baris). Baris kosong dibuang, spasi dirapikan. */
export function parseNames(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Nama dari baris tabel Excel/CSV. Memakai kolom berjudul "nama" bila ada; jika tidak, kolom pertama. Judul dilewati. */
export function namesFromRows(rows: string[][]): string[] {
  const filled = rows.filter((r) => r.some((c) => (c || '').trim()));
  if (!filled.length) return [];
  const head = filled[0].map((c) => (c || '').toLowerCase().trim());
  const col = head.findIndex((h) => /^(nama|name|nama peserta|peserta)(\b|$)/.test(h));
  const hasHead = col >= 0 || head.some((h) => /^(no|nomor|nim|email|nama)/.test(h));
  const idx = col >= 0 ? col : 0;
  return (hasHead ? filled.slice(1) : filled).map((r) => (r[idx] || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

export type BulkDraft = {
  v: 1;
  file: string; total: number;
  title: string; groupId: string; format: string; start: number; digits: number;
  qrPos: { x: number; y: number; w: number }; noPos: { x: number; y: number; w: number }; namePos: { x: number; y: number; w: number }; rolePos?: { x: number; y: number; w: number };
  names: string[]; published: number; savedAt: string;
};

export function parseDraft(raw: string | null | undefined): BulkDraft | null {
  try {
    const d = JSON.parse(raw || 'null');
    if (!d || d.v !== 1 || typeof d.file !== 'string' || !Number.isInteger(d.total) || !Number.isInteger(d.published)) return null;
    if (d.published < 0 || d.published > d.total) return null;
    const pos = (p: any) => p && [p.x, p.y, p.w].every((n: unknown) => typeof n === 'number' && Number.isFinite(n));
    if (!pos(d.qrPos) || !pos(d.noPos) || !pos(d.namePos)) return null;
    if (d.rolePos && !pos(d.rolePos)) delete d.rolePos;
    if (!Array.isArray(d.names)) d.names = [];
    return d as BulkDraft;
  } catch { return null; }
}

/** Draf cocok dengan PDF yang dipilih bila nama berkas dan jumlah halaman sama. */
export const draftMatches = (d: BulkDraft, fileName: string, total: number) => d.file === fileName && d.total === total;

/** Peringatan bila jumlah nama tidak sama dengan jumlah halaman ('' = aman / tidak memakai nama). */
export function nameMismatch(names: string[], total: number): string {
  if (!names.length || !total) return '';
  if (names.length < total) return `Nama (${names.length}) lebih sedikit dari halaman (${total}); halaman sisanya terbit tanpa nama.`;
  if (names.length > total) return `Nama (${names.length}) lebih banyak dari halaman (${total}); kelebihannya diabaikan.`;
  return '';
}

type PersonIn = { full_name: string; position: string; department?: string | null; period?: string | null; status?: string | null };
const eq = (a?: string | null, b?: string | null) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

/** Tulisan jabatan di sertifikat; departemen ditambahkan bila belum disebut di jabatan. */
export function roleLabel(position: string, department?: string | null): string {
  const pos = (position || '').trim(), dep = (department || '').trim();
  return dep && !pos.toLowerCase().includes(dep.toLowerCase()) ? `${pos} ${dep}`.trim() : pos;
}

/** Pengurus satu periode: kolom "periode" sama dengan nama periode atau nama kabinetnya; yang nonaktif tidak ikut. */
export function peopleForPeriod<T extends PersonIn>(all: T[], period: { name: string; jargon?: string | null }): T[] {
  return all.filter((s) => (eq(s.period, period.name) || eq(s.period, period.jargon)) && (s.status || 'active') !== 'inactive');
}

export type Pos = { x: number; y: number; w: number };
/** Desain sertifikat pengurus yang ditetapkan Super Admin (disimpan di pengaturan `cert_pengurus`). */
export type CertDesign = { v: 1; name: Pos; role: Pos; no: Pos; qr: Pos; format: string; digits: number; updatedAt?: string };
export const DESIGN_PATH = 'sertifikat-pengurus/template.pdf';

export function parseDesign(raw: string | null | undefined): CertDesign | null {
  try {
    const d = JSON.parse(raw || 'null');
    const pos = (p: any) => p && [p.x, p.y, p.w].every((n: unknown) => typeof n === 'number' && Number.isFinite(n)) && p.w > 0 && p.w <= 1;
    if (!d || d.v !== 1 || !pos(d.name) || !pos(d.role) || !pos(d.no) || !pos(d.qr)) return null;
    const digits = Number.isInteger(d.digits) ? Math.min(6, Math.max(1, d.digits)) : 3;
    const format = typeof d.format === 'string' && d.format.includes('{no}') ? d.format : '{no}/SERT/HMTE/' + new Date().getFullYear();
    return { v: 1, name: d.name, role: d.role, no: d.no, qr: d.qr, format, digits, ...(typeof d.updatedAt === 'string' ? { updatedAt: d.updatedAt } : {}) };
  } catch { return null; }
}
