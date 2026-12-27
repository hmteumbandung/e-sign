import { useState } from 'react';
import { BellRing } from 'lucide-react';
import { waLink, waValid } from '../lib/appUrl';
import { parseDone, pickNext, serializeDone, todayKey, type RemindItem } from '../lib/reminderQueue';

const KEY = 'sh-remind-done';
const read = () => { try { return parseDone(localStorage.getItem(KEY), todayKey()); } catch { return new Set<string>(); } };

/** "Ingatkan berikutnya": tiap klik membuka WhatsApp untuk satu penerima terlambat (dibuka otomatis, tinggal tekan Kirim). */
export default function ReminderQueue({ items, country }: { items: RemindItem[]; country?: string }) {
  const [done, setDone] = useState<Set<string>>(read);
  const { next, left } = pickNext(items, done, (p) => waValid(p, country));
  function go() {
    if (!next) return;
    window.open(waLink(next.phone, next.text, country), '_blank', 'noopener,noreferrer');
    const d = new Set(done); d.add(next.key); setDone(d);
    try { localStorage.setItem(KEY, serializeDone(d, todayKey())); } catch { /* abaikan */ }
  }
  if (!items.length) return null;
  return left > 0
    ? <button type="button" className="button primary sm" onClick={go}><BellRing size={14} />Ingatkan berikutnya ({left})</button>
    : <small className="muted">Semua pengingat hari ini sudah dibuka.</small>;
}
