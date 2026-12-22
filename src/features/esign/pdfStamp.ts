import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import { LOGO_PNG_B64 } from '../../lib/logoData';
import type { SigVector } from './signatureVector';

export type Placement = {
  /** Nomor halaman, mulai dari 1 */
  page: number;
  /** Posisi pojok kiri-atas sebagai pecahan lebar/tinggi halaman (sebagaimana tampil di layar) */
  sig: { x: number; y: number; w: number };
  qr: { x: number; y: number; w: number } | null;
  /** pasang blok QR footer di semua halaman (posisi relatif sama) */
  qrAllPages?: boolean;
  /** rasio tinggi / lebar blok footer (bawaan: 2 cm / 17 cm) */
  qrAspect?: number;
  /**
   * Halaman tempat tanda tangan utama dibubuhkan pada posisi (pecahan) yang sama.
   * Kosong = hanya `page`. Tiap halaman memakai ukuran/rotasinya sendiri.
   */
  sigPages?: number[];
  /** tanda tangan/paraf tambahan pada halaman lain (atau halaman yang sama) */
  extras?: { page: number; x: number; y: number; w: number }[];
};

export type StampInfo = {
  verificationId: string;
  verifyUrl: string;
  signerName: string;
  signerPosition: string;
  originalSha256: string;
  signedAt: Date;
  /** seluruh penandatangan dokumen (bila lebih dari satu) untuk placeholder {penandatangan} */
  signers?: { name: string; position: string }[];
  /** nomor surat (opsional, untuk placeholder {nomor}) */
  documentNumber?: string;
  /** templat teks footer; placeholder: {penandatangan} {jabatan} {waktu} {kode} {nomor} */
  footerText?: string;
  /** ukuran huruf teks footer (pt, pada lebar footer 17 cm); kosong/0 = otomatis menyesuaikan tinggi footer. Diatur Super Admin. */
  footerFontPt?: number;
  /** logo HMTE di tengah QR (bawaan aktif). Bila aktif, koreksi kesalahan QR dinaikkan ke level M agar tetap terbaca. */
  qrLogo?: boolean;
  /** lebar logo sebagai % lebar QR (12-40; bawaan 27). Di atas 33% QR otomatis memakai koreksi kesalahan H (kotak lebih rapat). */
  qrLogoPct?: number;
  /** mode sertifikat: hanya barcode persegi (tanpa kode & teks footer), tautan ke halaman verifikasi sertifikat */
  certificate?: boolean;
};

export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const buf = data instanceof Uint8Array ? (data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer) : data;
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * URL pendek halaman verifikasi yang dikodekan ke dalam QR (…/#/v/KODE10). Sengaja pendek agar QR sederhana (sedikit kotak)
 * dan mudah dipindai kamera HP. Tautan UUID lama tetap berlaku. VITE_PUBLIC_URL (opsional) menimpa origin saat ini.
 */
export function buildVerifyUrl(verificationId: string) {
  const configured = (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.trim();
  const base = configured
    ? configured.replace(/\/+$/, '') + '/'
    : `${window.location.origin}${import.meta.env.BASE_URL}`;
  return `${base}#/v/${shortCode(verificationId)}`;
}

/** URL halaman khusus verifikasi sertifikat (…/#/sertifikat/KODE10) untuk barcode sertifikat. */
export function buildCertUrl(verificationId: string) {
  return buildVerifyUrl(verificationId).replace('#/v/', '#/sertifikat/');
}

export function formatSignedAt(d: Date) {
  const s = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
  return `${s.replace('.', ':')} WIB`;
}

/** Kode singkat 10 karakter (huruf besar) yang tampil di bawah QR. Harus sama dengan kolom short_code di database. */
export function shortCode(verificationId: string) {
  return verificationId.replace(/-/g, '').slice(0, 10).toUpperCase();
}

export const DEFAULT_FOOTER_TEXT =
  'Dokumen ini telah ditandatangani secara elektronik oleh {penandatangan} ({jabatan}) pada {waktu} menggunakan SISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG. ' +
  'Keaslian dokumen dapat diperiksa dengan memindai QR Code atau memasukkan kode di bawah QR pada halaman Verifikasi Dokumen.';

/** Mengisi placeholder pada templat teks footer. */
export function resolveFooterText(template: string | undefined, info: StampInfo) {
  const t = (template && template.trim()) || DEFAULT_FOOTER_TEXT;
  const multi = (info.signers?.length || 0) > 1;
  const names = multi
    ? info.signers!.map((x) => (x.position ? `${x.name} (${x.position})` : x.name)).reduce((acc, cur, i, arr) => (i === 0 ? cur : i === arr.length - 1 ? `${acc} dan ${cur}` : `${acc}, ${cur}`), '')
    : info.signerName || '';
  return t
    .replace(/\{penandatangan\}/gi, names)
    .replace(/\{jabatan\}/gi, multi ? '' : info.signerPosition || '')
    .replace(/\{waktu\}/gi, formatSignedAt(info.signedAt))
    .replace(/\{kode\}/gi, shortCode(info.verificationId))
    .replace(/\{nomor\}/gi, info.documentNumber || '')
    .replace(/\s*\(\s*\)/g, '') // "( )" akibat placeholder kosong
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Ukuran bawaan footer: lebar 17 cm, tinggi 2 cm (rasio dipakai agar pratinjau = hasil akhir). */
export const QR_DEFAULT_W_CM = 17;
export const QR_DEFAULT_H_CM = 2;
export const QR_BLOCK_ASPECT = QR_DEFAULT_H_CM / QR_DEFAULT_W_CM;
const BLOCK_W = 1600; // satuan tata letak (lebar blok)

/**
 * Teks footer ditulis sebagai TEKS VEKTOR (Helvetica standar PDF) dan QR sebagai kotak vektor, bukan gambar hasil
 * kanvas peramban. Dengan begitu tampilan footer identik di PC, laptop, maupun ponsel (kanvas memakai font bawaan
 * perangkat, sehingga dulu hasilnya berbeda-beda), tetap tajam saat diperbesar, dan teksnya dapat dicari/disalin.
 */
const FOOTER_FONT = StandardFonts.Helvetica;
let metricsFont: Promise<PDFFont> | null = null;
function getMetricsFont() {
  if (!metricsFont) metricsFont = PDFDocument.create().then((d) => d.embedFont(FOOTER_FONT));
  return metricsFont;
}

const TYPO: Record<string, string> = { '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '…': '...', ' ': ' ', '•': '*', '\t': ' ' };
/** Hanya karakter yang dapat dikodekan WinAnsi/Latin-1 (batasan font standar PDF); lainnya menjadi "?". */
export const pdfSafe = (t: string) => t.replace(/[–—‘’“”… •\t]/g, (m) => TYPO[m]).replace(/[^\x20-\x7E\xA1-\xFF]/g, '?');

/** Konversi satuan tata letak -> poin PDF pada lebar footer bawaan 17 cm. */
export const PT_PER_UNIT = ((QR_DEFAULT_W_CM / 2.54) * 72) / BLOCK_W;

const logoBytes = () => Uint8Array.from(atob(LOGO_PNG_B64), (ch) => ch.charCodeAt(0));
let logoImage: Promise<HTMLImageElement | null> | null = null;
/** Memuat logo untuk pratinjau kanvas (null bila gagal; QR tetap dibuat tanpa logo di pratinjau). */
function loadLogoImage() {
  if (!logoImage) {
    logoImage = new Promise((resolve) => {
      try {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = 'data:image/png;base64,' + LOGO_PNG_B64;
      } catch { resolve(null); }
    });
  }
  return logoImage;
}

export type FooterModel = {
  /** ukuran blok dalam satuan tata letak; y dihitung dari ATAS blok */
  W: number;
  H: number;
  qr: { x: number; y: number; size: number; n: number; cells: Uint8Array };
  /** logo di tengah QR (posisi/ukuran dalam satuan tata letak); null = tanpa logo */
  logo: { x: number; y: number; size: number; plate: { x: number; y: number; size: number } } | null;
  code: { text: string; size: number; cx: number; baseline: number };
  lines: { text: string; cx: number; baseline: number }[];
  fontSize: number;
  /** ukuran huruf efektif (pt pada lebar 17 cm) dan apakah ukuran yang diminta muat pada tinggi footer */
  fontPt: number;
  fontFits: boolean;
};

function wrapLines(font: PDFFont, size: number, text: string, maxWidth: number) {
  const lines: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = '';
    for (const word of pdfSafe(para).split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(test, size) > maxWidth) { lines.push(line); line = word; } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

/** Tata letak footer: QR + kode singkat di kiri, teks keterangan rata tengah di kanan; huruf mengecil otomatis agar muat. */
export async function layoutFooter(info: StampInfo, aspect: number = QR_BLOCK_ASPECT): Promise<FooterModel> {
  const font = await getMetricsFont();
  if (info.certificate) return layoutCertificate(info);
  const W = BLOCK_W, H = Math.max(110, Math.round(BLOCK_W * aspect));
  const codeFont = Math.max(14, Math.min(30, Math.round(H * 0.12)));
  const codeH = codeFont + 6;
  const qrX = 10, qrY = 2;
  const qrSize = Math.max(60, Math.min(H - codeH - qrY - 4, Math.round(W * 0.3))); // QR dibuat sebesar mungkin agar kotaknya lebih besar (lebih mudah dipindai)

  const useLogo = info.qrLogo !== false;
  const pct = Math.min(40, Math.max(12, Number(info.qrLogoPct) || 27));
  const qr = (QRCode as any).create(info.verifyUrl, { errorCorrectionLevel: !useLogo ? 'L' : pct > 33 ? 'H' : 'M' });
  const n: number = qr.modules.size;
  const cells = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cells[r * n + c] = qr.modules.get(r, c) ? 1 : 0;

  // Logo di tengah: kotak putih sejajar kisi modul (jumlah ganjil agar simetris), sesuai pengaturan (bawaan 27%
  // lebar QR, level M). Di atas 33% dipakai level H agar tetap terbaca. Modul di bawah logo dikosongkan.
  let logo: FooterModel['logo'] = null;
  if (useLogo) {
    let p = Math.floor((n * pct) / 100);
    if (p % 2 === 0) p -= 1;
    p = Math.max(5, p);
    const mod = qrSize / (n + 2);
    const lo = Math.floor((n - p) / 2);
    for (let r = lo; r < lo + p; r++) for (let c = lo; c < lo + p; c++) cells[r * n + c] = 0;
    const plate = { x: qrX + (lo + 1) * mod, y: qrY + (lo + 1) * mod, size: p * mod };
    const inset = plate.size * 0.04;
    logo = { x: plate.x + inset, y: plate.y + inset, size: plate.size - inset * 2, plate };
  }

  const tx = qrX + qrSize + 56;
  const tw = W - tx - 24;
  const text = resolveFooterText(info.footerText, info);
  const pad = 8;
  // Ukuran huruf: bila Super Admin menetapkan ukuran (pt) dipakai itu; bila tidak muat pada tinggi footer, diperkecil
  // seperlunya agar teks tidak terpotong. Tanpa pengaturan = otomatis mengikuti tinggi footer.
  const manual = Number(info.footerFontPt) > 0;
  const wanted = manual ? Math.round((Math.min(40, Math.max(3, Number(info.footerFontPt))) / PT_PER_UNIT) * 4) / 4 : Math.min(44, Math.round(H * 0.22));
  const floor = manual ? 5 : 11, step = manual ? 0.25 : 1;
  let size = wanted, lines: string[] = [];
  for (; size >= floor; size -= step) {
    lines = wrapLines(font, size, text, tw);
    if (lines.length * size * 1.35 <= H - pad * 2) break;
  }
  if (size < floor) { size = floor; lines = wrapLines(font, size, text, tw); }
  const lh = size * 1.35;
  let y = (H - lines.length * lh) / 2 + size * 1.02;
  const cx = tx + tw / 2;
  const out = lines.map((l) => { const o = { text: l, cx, baseline: y }; y += lh; return o; });

  return {
    W, H,
    qr: { x: qrX, y: qrY, size: qrSize, n, cells },
    logo,
    code: { text: shortCode(info.verificationId), size: codeFont, cx: qrX + qrSize / 2, baseline: qrY + qrSize + codeFont + 2 },
    lines: out,
    fontSize: size,
    fontPt: Math.round(size * PT_PER_UNIT * 10) / 10,
    fontFits: !manual || size >= wanted - 0.01,
  };
}

/** Barcode sertifikat: QR persegi memenuhi seluruh blok, logo HMTE di tengah, tanpa teks apa pun. */
function layoutCertificate(info: StampInfo): FooterModel {
  const W = BLOCK_W, H = BLOCK_W;
  const pct = Math.min(40, Math.max(12, Number(info.qrLogoPct) || 27));
  const qr = (QRCode as any).create(info.verifyUrl, { errorCorrectionLevel: pct > 33 ? 'H' : 'M' });
  const n: number = qr.modules.size;
  const cells = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cells[r * n + c] = qr.modules.get(r, c) ? 1 : 0;
  let p = Math.floor((n * pct) / 100);
  if (p % 2 === 0) p -= 1;
  p = Math.max(5, p);
  const mod = W / (n + 2), lo = Math.floor((n - p) / 2);
  for (let r = lo; r < lo + p; r++) for (let c = lo; c < lo + p; c++) cells[r * n + c] = 0;
  const plate = { x: (lo + 1) * mod, y: (lo + 1) * mod, size: p * mod };
  const inset = plate.size * 0.04;
  return {
    W, H, qr: { x: 0, y: 0, size: W, n, cells },
    logo: { x: plate.x + inset, y: plate.y + inset, size: plate.size - inset * 2, plate },
    code: { text: '', size: 0, cx: 0, baseline: 0 }, lines: [], fontSize: 0, fontPt: 0, fontFits: true,
  };
}

/** Baris-baris kotak gelap QR (digabung per baris agar ringkas): [kolom awal, panjang, baris]. */
function qrRuns(m: FooterModel['qr']) {
  const runs: [number, number, number][] = [];
  for (let r = 0; r < m.n; r++) {
    let c = 0;
    while (c < m.n) {
      if (!m.cells[r * m.n + c]) { c++; continue; }
      const s = c;
      while (c < m.n && m.cells[r * m.n + c]) c++;
      runs.push([s, c - s, r]);
    }
  }
  return runs;
}

/** Pratinjau footer di kanvas (hanya untuk tampilan di layar; hasil akhir PDF memakai vektor dengan tata letak yang sama). */
export function footerDataUrl(m: FooterModel, logoImg?: HTMLImageElement | null): string {
  const canvas = document.createElement('canvas');
  canvas.width = m.W;
  canvas.height = m.H;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, m.W, m.H);
  const { qr } = m;
  const mod = qr.size / (qr.n + 2); // margin 1 kotak
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qr.x, qr.y, qr.size, qr.size);
  ctx.fillStyle = '#000000';
  for (const [c, len, r] of qrRuns(qr)) ctx.fillRect(qr.x + (c + 1) * mod - 0.25, qr.y + (r + 1) * mod - 0.25, len * mod + 0.5, mod + 0.5);
  if (m.logo && logoImg) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(m.logo.plate.x, m.logo.plate.y, m.logo.plate.size, m.logo.plate.size);
    ctx.drawImage(logoImg, m.logo.x, m.logo.y, m.logo.size, m.logo.size);
  }
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const stack = 'Helvetica, Arial, "Liberation Sans", "Nimbus Sans", sans-serif';
  ctx.font = `400 ${m.code.size}px ${stack}`;
  ctx.fillText(m.code.text, m.code.cx, m.code.baseline);
  ctx.font = `400 ${m.fontSize}px ${stack}`;
  for (const l of m.lines) ctx.fillText(l.text, l.cx, l.baseline);
  return canvas.toDataURL('image/png');
}

/** Pratinjau blok verifikasi footer. `model` dipakai stampPdf untuk menggambar versi vektornya. */
export async function renderQrBlock(info: StampInfo, aspect: number = QR_BLOCK_ASPECT): Promise<{ model: FooterModel; dataUrl: string }> {
  const model = await layoutFooter(info, aspect);
  const logoImg = model.logo ? await loadLogoImage() : null;
  return { model, dataUrl: footerDataUrl(model, logoImg) };
}

type Box = { x: number; y: number; width: number; height: number };

/** Mengubah titik pada tampilan (asal kiri-atas, sudah memperhitungkan rotasi halaman) ke koordinat ruang halaman PDF. */
function visualToPdf(xv: number, yv: number, rot: number, box: Box) {
  const W = box.width, H = box.height;
  switch (rot) {
    case 90: return { x: box.x + yv, y: box.y + xv };
    case 180: return { x: box.x + W - xv, y: box.y + yv };
    case 270: return { x: box.x + W - yv, y: box.y + H - xv };
    default: return { x: box.x + xv, y: box.y + H - yv };
  }
}

export type StampResult = { bytes: Uint8Array; sha256: string; pageCount: number };

export async function stampPdf(
  original: Uint8Array,
  signature: { bytes: Uint8Array; width: number; height: number; /** bila ada, tanda tangan digambar sebagai vektor bertinta pulpen, bukan bitmap */ vector?: SigVector | null } | null, // null = barcode saja
  qrBlock: { model: FooterModel } | null,
  placement: Placement,
  info: StampInfo,
): Promise<StampResult> {
  let pdf: PDFDocument;
  try {
    pdf = await PDFDocument.load(original);
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (/encrypt/i.test(msg)) throw new Error('PDF terenkripsi/diproteksi sehingga tidak dapat ditandatangani. Hapus proteksi terlebih dahulu.');
    throw new Error('PDF tidak dapat diproses: ' + msg);
  }
  const pages = pdf.getPages();
  const mainPage = pages[placement.page - 1];
  if (!mainPage) throw new Error('Halaman yang dipilih tidak ada.');

  const geometry = (page: PDFPage) => {
    const rot = ((page.getRotation().angle % 360) + 360) % 360;
    const box = page.getCropBox();
    const sideways = rot === 90 || rot === 270;
    return { rot, box, visW: sideways ? box.height : box.width, visH: sideways ? box.width : box.height };
  };

  const embedded = new Map<Uint8Array, PDFImage>();

  /** Menggambar PNG pada tampilan halaman dan mengembalikan asal (kiri-bawah) + rotasi untuk teks pendamping. */
  const draw = async (page: PDFPage, png: Uint8Array, p: { x: number; y: number; w: number }, aspect: number) => {
    const { rot, box, visW, visH } = geometry(page);
    let img = embedded.get(png);
    if (!img) { img = await pdf.embedPng(png); embedded.set(png, img); } // satu salinan gambar per berkas
    const w = p.w * visW;
    const h = w * aspect;
    const origin = visualToPdf(p.x * visW, p.y * visH + h, rot, box); // pojok kiri-bawah gambar pada tampilan
    page.drawImage(img, { x: origin.x, y: origin.y, width: w, height: h, rotate: degrees(rot) });
    return { origin, rot, w, h };
  };

  /**
   * Menggambar tanda tangan hasil jiplakan sebagai vektor dengan kesan tinta pulpen:
   *  1) lingkaran tipis tinta meresap di luar tepi (opasitas rendah),
   *  2) isian tinta dengan tepi sedikit lebih gelap (tinta menumpuk di tepi goresan seperti pulpen asli).
   * Ketebalan goresan sama dengan bitmap asli karena yang digambar adalah kontur goresannya.
   */
  const drawVector = (page: PDFPage, vec: SigVector, p: { x: number; y: number; w: number }) => {
    const { rot, box, visW, visH } = geometry(page);
    const w = p.w * visW;
    const k = w / vec.width; // poin PDF per piksel gambar
    const h = vec.height * k;
    const o = visualToPdf(p.x * visW, p.y * visH + h, rot, box); // kiri-bawah pada tampilan
    const th = (rot * Math.PI) / 180;
    const x = o.x - h * Math.sin(th), y = o.y + h * Math.cos(th); // kiri-atas (asal path SVG; sumbu y path ke bawah)
    const ink = rgb(vec.ink[0], vec.ink[1], vec.ink[2]);
    const dark = rgb(vec.ink[0] * 0.5, vec.ink[1] * 0.5, vec.ink[2] * 0.5);
    const rb = 1.4; // lebar garis dalam piksel gambar (diskalakan CTM)
    page.drawSvgPath(vec.path, { x, y, scale: k, rotate: degrees(rot), borderColor: ink, borderWidth: rb * 1.1, borderOpacity: 0.09 });
    page.drawSvgPath(vec.path, { x, y, scale: k, rotate: degrees(rot), color: ink, opacity: 1, borderColor: dark, borderWidth: rb * 0.5, borderOpacity: 0.55 });
    return { origin: o, rot, w, h };
  };

  if (signature) {
    const vec = signature.vector || null;
    const sigAspect = signature.height / signature.width;
    // Tanda tangan utama: halaman utama + halaman lain yang dipilih (posisi pecahan sama, tiap halaman memakai ukurannya sendiri)
    const sigPages = placement.sigPages?.length ? [...new Set(placement.sigPages)] : [placement.page];
    for (const n of sigPages) {
      const pg = pages[n - 1];
      if (pg) { if (vec) drawVector(pg, vec, placement.sig); else await draw(pg, signature.bytes, placement.sig, sigAspect); }
    }
    for (const ex of placement.extras ?? []) {
      const pg = pages[ex.page - 1];
      if (pg) { if (vec) drawVector(pg, vec, ex); else await draw(pg, signature.bytes, ex, sigAspect); }
    }
  }

  if (qrBlock && placement.qr) {
    const font = await pdf.embedFont(FOOTER_FONT);
    const m = qrBlock.model;
    const logoPng = m.logo ? await pdf.embedPng(logoBytes()) : null; // satu salinan untuk semua halaman
    const hidden = [
      `Kode: ${shortCode(info.verificationId)}`,
      `ID Verifikasi: ${info.verificationId}`,
      `SHA-256 dokumen asli: ${info.originalSha256}`,
    ].map(pdfSafe);
    const targets = placement.qrAllPages ? pages : [mainPage];
    for (const pg of targets) {
      const { rot, box, visW, visH } = geometry(pg);
      const aspect = placement.qrAspect ?? QR_BLOCK_ASPECT;
      const w = placement.qr.w * visW;
      const h = w * aspect;
      const k = w / m.W; // satuan tata letak -> poin PDF
      const origin = visualToPdf(placement.qr.x * visW, placement.qr.y * visH + h, rot, box); // pojok kiri-bawah blok
      const c = Math.cos((rot * Math.PI) / 180), sn = Math.sin((rot * Math.PI) / 180);
      /** koordinat lokal blok (kanan, atas dari pojok kiri-bawah; poin) -> ruang halaman PDF */
      const at = (lx: number, ly: number) => ({ x: origin.x + lx * c - ly * sn, y: origin.y + lx * sn + ly * c });
      const rect = (lx: number, ly: number, rw: number, rh: number, color: ReturnType<typeof rgb>) => {
        const p = at(lx, ly);
        pg.drawRectangle({ x: p.x, y: p.y, width: rw, height: rh, color, borderWidth: 0, rotate: degrees(rot) });
      };
      const topY = (y: number, hh = 0) => (m.H - y - hh) * k; // y tata letak (dari atas) -> lokal (dari bawah)

      // Kotak QR: latar putih (zona tenang) + kotak gelap vektor, sedikit saling menimpa agar tanpa garis celah
      const q = m.qr, mod = q.size / (q.n + 2);
      rect(q.x * k, topY(q.y, q.size), q.size * k, q.size * k, rgb(1, 1, 1));
      for (const [col, len, row] of qrRuns(q)) {
        rect((q.x + (col + 1) * mod) * k - 0.12, topY(q.y + (row + 2) * mod) - 0.12, len * mod * k + 0.24, mod * k + 0.24, rgb(0, 0, 0));
      }
      // Logo di tengah QR: kotak putih + gambar (modul di bawahnya sudah dikosongkan pada tata letak)
      if (m.logo && logoPng) {
        const pl = m.logo.plate;
        rect(pl.x * k, topY(pl.y, pl.size), pl.size * k, pl.size * k, rgb(1, 1, 1));
        const o = at(m.logo.x * k, topY(m.logo.y, m.logo.size));
        pg.drawImage(logoPng, { x: o.x, y: o.y, width: m.logo.size * k, height: m.logo.size * k, rotate: degrees(rot) });
      }
      // Kode singkat dan teks keterangan: teks vektor Helvetica
      const put = (text: string, size: number, cx: number, baseline: number) => {
        if (!text) return;
        const tw = font.widthOfTextAtSize(text, size);
        const p = at((cx - tw / 2) * k, topY(baseline));
        pg.drawText(text, { x: p.x, y: p.y, size: size * k, font, color: rgb(0, 0, 0), rotate: degrees(rot) });
      };
      put(m.code.text, m.code.size, m.code.cx, m.code.baseline);
      for (const l of m.lines) put(l.text, m.fontSize, l.cx, l.baseline);
      // Lapisan teks tak kasatmata (ID penuh & hash) agar dapat dicari/disalin.
      hidden.forEach((text, i) => {
        const p = at(w * 0.2, h * 0.9 - i * 6);
        pg.drawText(text, { x: p.x, y: p.y, size: 5, font, opacity: 0, rotate: degrees(rot) });
      });
    }
  }

  pdf.setProducer('SISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG');
  pdf.setSubject(info.certificate ? `Sertifikat terverifikasi. ID Verifikasi: ${info.verificationId}` : `Ditandatangani elektronik. ID Verifikasi: ${info.verificationId}`);
  pdf.setKeywords([`verification-id:${info.verificationId}`, `original-sha256:${info.originalSha256}`]);
  pdf.setModificationDate(info.signedAt);

  const bytes = await pdf.save();
  return { bytes, sha256: await sha256Hex(bytes), pageCount: pages.length };
}
