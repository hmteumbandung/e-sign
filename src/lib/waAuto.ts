/** WhatsApp "otomatis": tab dibuka saat klik pengguna (agar tidak diblokir peramban), lalu diarahkan ke wa.me setelah proses selesai. */
import { waLink, waValid } from './appUrl';

export function prepareWaTab(): Window | null {
  try { const w = window.open('about:blank', '_blank'); if (w) w.document.title = 'Membuka WhatsApp…'; return w; } catch { return null; }
}

/** Arahkan tab ke WhatsApp bila nomor valid; selain itu tutup tab. Mengembalikan true bila WhatsApp dibuka. */
export function goWaTab(tab: Window | null, phone: string | null | undefined, text: string, country?: string): boolean {
  if (!tab) return false;
  try {
    if (waValid(phone, country)) { tab.location.href = waLink(phone, text, country); return true; }
    tab.close();
  } catch { /* abaikan */ }
  return false;
}

export function closeWaTab(tab: Window | null) { try { tab?.close(); } catch { /* abaikan */ } }
