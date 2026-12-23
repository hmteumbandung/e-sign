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
