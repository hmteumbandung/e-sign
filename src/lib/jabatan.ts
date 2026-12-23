/**
 * Urutan pengurus menurut jabatan (bukan abjad):
 * 1 Ketua Umum, 2 Wakil Ketua Umum, 3-4 Sekretaris Umum 1/2, 5-6 Bendahara Umum 1/2,
 * 7-10 Kepala Departemen (Ristek, PSDM, Kominfo, Ekbis), 11-14 Sekretaris Departemen (urutan sama).
 * Jabatan lain menyusul setelahnya, diurutkan menurut nama.
 */
const DEPT: [RegExp, number][] = [
  [/riset|ristek|teknologi/, 0],
  [/sumber daya|psdm|\bsdm\b/, 1],
  [/komunikasi|kominfo|informasi|indormasi|informasi/, 2],
  [/ekonomi|bisnis|ekbis/, 3],
];
const deptIndex = (t: string) => { for (const [re, i] of DEPT) if (re.test(t)) return i; return 4; };
/** Nomor urut di belakang jabatan: "1", "2", "I", "II" (bawaan 1). */
function nomor(t: string): number {
  const m = t.match(/(?:^|\s)(\d+|iii|ii|i)\s*$/);
  if (!m) return 1;
  const v = m[1];
  return v === 'i' ? 1 : v === 'ii' ? 2 : v === 'iii' ? 3 : Number(v) || 1;
}

export function jabatanRank(position: string | null | undefined, department?: string | null): number {
  const p = (position || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const all = `${p} ${(department || '').toLowerCase()}`;
  const n = Math.min(nomor(p), 2) - 1; // 0 atau 1
  if (/wakil ketua umum|waketum/.test(p)) return 2;
  if (/ketua umum|ketum/.test(p)) return 1;
  if (/sekretaris umum|sekum/.test(p)) return 3 + n;
  if (/bendahara umum|bendum/.test(p)) return 5 + n;
  if (/wakil kepala|wakil sekretaris|wakil bendahara/.test(p)) return 50 + deptIndex(all);
  if (/kepala (dept|departemen)|kadep|kadept/.test(p)) return 7 + deptIndex(all);
  if (/sekretaris (dept|departemen)|sekdep/.test(p)) return 11 + deptIndex(all);
  return 100;
}

/** Salinan daftar yang diurutkan menurut jabatan, lalu nama. */
export function sortByJabatan<T extends { full_name: string; position: string | null; department?: string | null }>(list: T[]): T[] {
  return [...list].sort((a, b) =>
    jabatanRank(a.position, a.department) - jabatanRank(b.position, b.department)
    || (a.department || '').localeCompare(b.department || '', 'id')
    || a.full_name.localeCompare(b.full_name, 'id'));
}

/** Kunci departemen dari teks bebas (nama/kode/jabatan): RISTEK, PSDM, KOMINFO, EKBIS, atau null. Sama dengan dept_key() di database. */
export function deptKey(t?: string | null): string | null {
  const s = (t || '').toLowerCase();
  if (/riset|ristek|teknologi/.test(s)) return 'RISTEK';
  if (/sumber daya|psdm|\bsdm\b/.test(s)) return 'PSDM';
  if (/komunikasi|kominfo|informasi/.test(s)) return 'KOMINFO';
  if (/ekonomi|bisnis|ekbis/.test(s)) return 'EKBIS';
  return null;
}
export const isSekdep = (position?: string | null) => /sekretaris +(departemen|dept)|sekdep/i.test(position || '');

export type DocScope = { scoped: boolean; groupId: string | null };
/**
 * Batas folder untuk Sekretaris Departemen: akun secretary yang tertaut ke pengurus berjabatan "Sekretaris Departemen ..."
 * hanya mengelola dokumen berkelompok departemennya. Lainnya tidak dibatasi. (Dijaga juga oleh trigger di database.)
 */
export const SEKDEP_ALL = '__all';
/** Pemetaan eksplisit Super Admin: { idAkun: idFolder | '__all' }. Rusak/kosong = {}. */
export function parseSekdepMap(raw?: string | null): Record<string, string> {
  try {
    const o = JSON.parse(raw || '{}');
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    return Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string' && v)) as Record<string, string>;
  } catch { return {}; }
}
/** Hasil pengenalan otomatis (dari data pengurus) untuk satu akun: null = tidak dibatasi, '' = dibatasi tapi folder tak dikenali. */
export function autoScopeGroup(userId: string, owners: { user_id?: string | null; position: string; department?: string | null; status?: string }[], groups: { id: string; name: string; code?: string | null }[]): string | null {
  const o = owners.find((x) => x.user_id === userId && (x.status || 'active') === 'active');
  if (!o || !isSekdep(o.position)) return null;
  const k = deptKey(o.department) || deptKey(o.position);
  return (k ? groups.find((x) => deptKey(`${x.code || ''} ${x.name}`) === k)?.id : undefined) ?? '';
}
export function docScope(role: string | null | undefined, userId: string | undefined, owners: { user_id?: string | null; position: string; department?: string | null; status?: string }[], groups: { id: string; name: string; code?: string | null }[], mapRaw?: string | null): DocScope {
  if (role !== 'secretary' || !userId) return { scoped: false, groupId: null };
  const set = parseSekdepMap(mapRaw)[userId];
  if (set === SEKDEP_ALL) return { scoped: false, groupId: null };
  if (set && groups.some((g) => g.id === set)) return { scoped: true, groupId: set };
  const o = owners.find((x) => x.user_id === userId && (x.status || 'active') === 'active');
  if (!o || !isSekdep(o.position)) return { scoped: false, groupId: null };
  const k = deptKey(o.department) || deptKey(o.position);
  const g = k ? groups.find((x) => deptKey(`${x.code || ''} ${x.name}`) === k) : undefined;
  return { scoped: true, groupId: g?.id ?? null };
}
