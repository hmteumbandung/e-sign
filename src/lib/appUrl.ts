/** Alamat dasar aplikasi (untuk tautan yang dibagikan). Dapat dipaksa lewat VITE_PUBLIC_URL. */
export function appBaseUrl() {
  const fixed = (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.trim();
  if (fixed) return fixed.replace(/\/+$/, '') + '/';
  return window.location.origin + import.meta.env.BASE_URL;
}

export const signLink = (docId: string) => `${appBaseUrl()}#/penandatanganan?doc=${encodeURIComponent(docId)}`;
export const verifyLink = (verificationId: string) => `${appBaseUrl()}#/verifikasi?id=${encodeURIComponent(verificationId)}`;

/** Normalisasi nomor telepon Indonesia ke format internasional tanpa "+" untuk wa.me. */
export function waNumber(phone?: string | null, country = '62') {
  const cc = (country || '62').replace(/[^0-9]/g, '') || '62';
  const d = (phone || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.startsWith(cc)) return d;
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0')) return cc + d.slice(1);
  if (cc === '62' && d.startsWith('8')) return cc + d;
  return d;
}

/** Nomor sah untuk WhatsApp: 9–15 digit setelah dinormalisasi. */
export const waValid = (phone?: string | null, country = '62') => /^[1-9][0-9]{8,14}$/.test(waNumber(phone, country));

export function waLink(phone: string | null | undefined, text: string, country = '62') {
  const n = waNumber(phone, country);
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

export function mailLink(to: string | null | undefined, subject: string, body: string) {
  return `mailto:${to || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function signRequestText(opts: { name?: string | null; number: string; title: string; url: string }) {
  return `Yth. ${opts.name || 'Bapak/Ibu'},\n\nMohon tanda tangan elektronik untuk dokumen:\n${opts.number} - ${opts.title}\n\nBuka tautan berikut (login terlebih dahulu):\n${opts.url}\n\nTerima kasih.\nSISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG`;
}

/** Tautan yang langsung membuka dialog tolak/revisi pada dokumen (penerima tetap harus login). */
export const rejectLink = (url: string) => url + (url.includes('?') ? '&' : '?') + 'aksi=tolak';

/** Blok tolak/revisi di akhir pesan WhatsApp. Placeholder {tolak} pada templat menentukan posisinya; tanpa itu ditempel di akhir pesan. */
export function rejectBlock(url: string) {
  return `Bila dokumen perlu ditolak / direvisi, buka:\n${rejectLink(url)}\nAtau balas pesan ini dengan format:\nTOLAK: <alasan / bagian yang perlu direvisi>`;
}

export const tembusanLink = (docId?: string) => `${appBaseUrl()}#/tembusan${docId ? `?doc=${encodeURIComponent(docId)}` : ''}`;

export const DEFAULT_CC_TEMPLATE =
  'Yth. {nama},\n\nDokumen berikut telah ditandatangani secara elektronik dan menunggu ACC Anda sebagai tembusan:\n{nomor} - {perihal}\nBadan/Departemen: {badan}\n\nBuka tautan berikut (login terlebih dahulu) untuk melihat dan meng-ACC:\n{tautan}\n\nDokumen baru dapat diunduh setelah seluruh tembusan meng-ACC.\n\n{tolak}\n\nTerima kasih.\nSISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG';

/** Mengisi templat pesan WhatsApp tembusan. Placeholder: {nama} {nomor} {perihal} {badan} {tautan} {tolak} */
export function ccMessage(template: string | undefined, v: { name?: string | null; number: string; title: string; group?: string | null; url: string }) {
  const t = template && template.trim() ? template : DEFAULT_CC_TEMPLATE;
  const withTolak = /\{tolak\}/i.test(t) ? t : `${t.replace(/\s+$/, '')}\n\n{tolak}`; // templat lama tanpa {tolak}: blok ditempel di akhir
  return withTolak
    .replace(/\{nama\}/gi, v.name || 'Bapak/Ibu')
    .replace(/\{nomor\}/gi, v.number)
    .replace(/\{perihal\}/gi, v.title)
    .replace(/\{(?:badan|departemen|lembaga)\}/gi, v.group || '-')
    .replace(/\{tautan\}/gi, v.url)
    .replace(/\{tolak\}/gi, () => rejectBlock(v.url));
}

export const CM = 28.3465; // poin PDF per sentimeter

export const DEFAULT_SIGN_TEMPLATE =
  'Yth. {nama},\n\nMohon tanda tangan elektronik untuk dokumen:\n{nomor} - {perihal}\nBadan/Departemen: {badan}\n{catatan}\nBuka tautan berikut (login terlebih dahulu):\n{tautan}\n\n{tolak}\n\nTerima kasih.\nSISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG';

/** Pesan WhatsApp sekretaris ke penandatangan. Placeholder: {nama} {nomor} {perihal} {badan} {catatan} {tautan} {tolak} */
export function signMessage(template: string | undefined, v: { name?: string | null; number: string; title: string; group?: string | null; note?: string; url: string }) {
  const t = template && template.trim() ? template : DEFAULT_SIGN_TEMPLATE;
  const note = (v.note || '').trim();
  const hasTolak = /\{tolak\}/i.test(t);
  let out = t
    .replace(/\{nama\}/gi, v.name || 'Bapak/Ibu')
    .replace(/\{nomor\}/gi, v.number)
    .replace(/\{perihal\}/gi, v.title)
    .replace(/\{(?:badan|departemen|lembaga)\}/gi, v.group || '-')
    .replace(/\{tautan\}/gi, v.url)
    .replace(/\{tolak\}/gi, () => rejectBlock(v.url));
  if (/\{catatan\}/i.test(t)) out = out.replace(/\{catatan\}/gi, note ? `Catatan: ${note}\n` : '');
  else if (note) out += `\n\nCatatan: ${note}`;
  if (!hasTolak) out = `${out.replace(/\s+$/, '')}\n\n${rejectBlock(v.url)}`; // templat lama tanpa {tolak}: blok ditempel di akhir
  return out.replace(/\n{3,}/g, '\n\n');
}

/**
 * Pesan WhatsApp dari penerima (penandatangan/tembusan) ke sekretaris: dokumen ditolak / minta revisi.
 * Format baris pertama "TOLAK:" sama dengan yang diminta di pesan permintaan, sehingga sekretaris mudah mencatatnya.
 */
export function rejectReportText(v: { kind: 'signer' | 'cc'; name?: string | null; number: string; title: string; reason?: string; url: string }) {
  const peran = v.kind === 'signer' ? 'penandatangan' : 'tembusan';
  return `TOLAK: ${(v.reason || '').trim() || '<alasan / bagian yang perlu direvisi>'}\n\nYth. Sekretaris HMTE,\n${v.name || 'Saya'} (${peran}) menolak / meminta revisi dokumen:\n${v.number} - ${v.title}\n\nTautan: ${v.url}\n\nSISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG`;
}

/** Pesan WhatsApp ke sekretaris setelah tembusan meng-ACC (remaining = sisa tembusan yang belum ACC). */
export function accReportText(v: { name?: string | null; number: string; title: string; note?: string; remaining: number; url: string }) {
  const sisa = v.remaining > 0 ? `Masih menunggu ACC ${v.remaining} tembusan lain.` : 'Seluruh tembusan sudah ACC. Dokumen kini dapat diunduh.';
  return `ACC: ${v.number}\n\nYth. Sekretaris HMTE,\n${v.name || 'Tembusan'} (tembusan) telah meng-ACC dokumen:\n${v.number} - ${v.title}${v.note ? `\nCatatan: ${v.note}` : ''}\n\n${sisa}\n\nTautan: ${v.url}\n\nSISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG`;
}
