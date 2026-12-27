/** Antrean pengingat WhatsApp: satu klik membuka satu penerima; yang sudah diingatkan hari ini dilewati. */
export type RemindItem = { key: string; phone?: string | null; text: string };

export const todayKey = (now = Date.now()) => new Date(now + 7 * 3600e3).toISOString().slice(0, 10); // WIB

export function pickNext(items: RemindItem[], done: Set<string>, isValid: (phone?: string | null) => boolean): { next?: RemindItem; left: number } {
  const open = items.filter((i) => !done.has(i.key) && isValid(i.phone));
  return { next: open[0], left: open.length };
}

export function parseDone(raw: string | null | undefined, today: string): Set<string> {
  try { const o = JSON.parse(raw || 'null'); return o && o.day === today && Array.isArray(o.keys) ? new Set<string>(o.keys.map(String)) : new Set(); } catch { return new Set(); }
}
export const serializeDone = (done: Set<string>, today: string) => JSON.stringify({ day: today, keys: [...done] });
