/** Periode kabinet untuk arsip lintas periode. Disimpan sebagai setelan `periods` (JSON), tanpa mengubah tabel dokumen. */
export type Periode = { name: string; start: string; end: string; jargon?: string; color?: string; logo?: string; note?: string };

const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Baca JSON setelan → daftar periode valid, terbaru di atas. Data rusak diabaikan. */
export function parsePeriods(raw: string | null | undefined): Periode[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v
      .filter((p) => p && typeof p.name === 'string' && p.name.trim() && isDate(p.start) && isDate(p.end) && p.start <= p.end)
      .map((p) => ({
        name: p.name.trim(), start: p.start, end: p.end,
        ...(typeof p.jargon === 'string' && p.jargon ? { jargon: p.jargon } : {}),
        ...(/^#[0-9a-f]{6}$/i.test(p.color) ? { color: p.color } : {}),
        ...(typeof p.logo === 'string' && p.logo.startsWith('data:image/') ? { logo: p.logo } : {}),
        ...(typeof p.note === 'string' && p.note ? { note: p.note } : {}),
      }))
      .sort((a, b) => b.start.localeCompare(a.start));
  } catch { return []; }
}

/** Nama periode untuk tanggal YYYY-MM-DD; '' bila di luar semua periode. Jika tumpang-tindih, periode terbaru dipakai. */
export function periodOf(date: string, periods: Periode[]): string {
  if (!date) return '';
  return periods.find((p) => date >= p.start && date <= p.end)?.name || '';
}

/** Periode yang sedang berjalan pada tanggal `today` (YYYY-MM-DD). */
export function currentPeriod(periods: Periode[], today: string): string {
  return periodOf(today, periods);
}

/** Pesan masalah (tumpang-tindih / tanggal terbalik / nama kembar) untuk editor pengaturan. */
export function periodIssues(list: Periode[]): string[] {
  const out: string[] = [];
  list.forEach((p, i) => {
    if (!p.name.trim()) out.push(`Baris ${i + 1}: nama periode kosong.`);
    if (!isDate(p.start) || !isDate(p.end)) out.push(`Baris ${i + 1}: tanggal mulai/selesai belum lengkap.`);
    else if (p.start > p.end) out.push(`${p.name || `Baris ${i + 1}`}: tanggal mulai setelah tanggal selesai.`);
  });
  const names = list.map((p) => p.name.trim().toLowerCase()).filter(Boolean);
  if (new Set(names).size !== names.length) out.push('Ada nama periode yang kembar.');
  const ok = list.filter((p) => isDate(p.start) && isDate(p.end) && p.start <= p.end).sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 1; i < ok.length; i++) if (ok[i].start <= ok[i - 1].end) out.push(`${ok[i - 1].name} dan ${ok[i].name} tumpang-tindih.`);
  return out;
}
