import type { DocGroup } from '../types';

/** Contoh badan/departemen awal (hanya untuk tombol "Isi badan/departemen contoh" milik Super Admin saat daftar masih kosong). Daftar badan/departemen sebenarnya diatur Super Admin. */
export const INSTANSI = [
  { name: 'Himpunan Mahasiswa Teknik Elektro', code: 'HMTE', color: '#0B1F3A' },
  { name: 'Badan Pengurus Harian', code: 'BPH', color: '#344054' },
  { name: 'Departemen Riset dan Teknologi', code: 'RISTEK', color: '#D93636' },
  { name: 'Departemen Pengembangan Sumber Daya Manusia', code: 'PSDM', color: '#E9B923' },
  { name: 'Departemen Komunikasi dan Informasi', code: 'KOMINFO', color: '#2477C9' },
  { name: 'Departemen Ekonomi dan Bisnis', code: 'EKBIS', color: '#249B62' },
] as const;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const order = new Map<string, number>(INSTANSI.map((i, n) => [norm(i.name), n]));

/** Palet warna resmi HMTE: Midnight Navy, Charcoal Gray, Crimson Red, Golden Yellow, Emerald Green, Electric Blue. */
export const PALET_HMTE: Record<string, string> = { HMTE: '#0B1F3A', BPH: '#344054', RISTEK: '#D93636', PSDM: '#E9B923', EKBIS: '#249B62', KOMINFO: '#2477C9' };

/** Warna palet untuk sebuah badan/departemen (dikenali dari kode atau nama), atau undefined bila bukan salah satunya. */
export function paletKey(g: { name: string; code?: string | null }): string | undefined {
  const c = (g.code || '').trim().toUpperCase();
  if (PALET_HMTE[c]) return c;
  const i = INSTANSI.find((x) => norm(x.name) === norm(g.name));
  if (i && PALET_HMTE[i.code]) return i.code;
  // nama bebas yang memuat singkatan sebagai kata utuh, mis. "Departemen Kominfo", "Biro PSDM"
  const words = g.name.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const hit = Object.keys(PALET_HMTE).filter((k) => k !== 'HMTE' && words.includes(k));
  return hit.length === 1 ? hit[0] : undefined;
}
export function paletColor(g: { name: string; code?: string | null }): string | undefined {
  const k = paletKey(g);
  return k ? PALET_HMTE[k] : undefined;
}
/** Nama singkat untuk tab/chip: HMTE, BPH, RISTEK, PSDM, KOMINFO, EKBIS (selain itu memakai kode atau nama aslinya). */
export function groupShort(g: { name: string; code?: string | null }): string {
  return paletKey(g) || (g.code || '').trim() || g.name;
}

/** Warna teks yang terbaca di atas warna latar tertentu (putih untuk warna gelap, gelap untuk warna terang seperti kuning). */
export function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.4 ? '#1b2437' : '#ffffff';
}

/** Urutkan: badan/departemen contoh awal mengikuti urutan resmi, lainnya menurut abjad. */
export function sortGroups(list: DocGroup[]): DocGroup[] {
  return [...list].sort((a, b) => {
    const ia = order.get(norm(a.name)), ib = order.get(norm(b.name));
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return a.name.localeCompare(b.name, 'id');
  });
}

/** 20 jenis surat; berlaku untuk setiap badan/departemen. Kode (01-20) dipakai token {jenis} pada nomor surat. */
export const JENIS_SURAT = [
  { code: '01', abbr: 'SK', name: 'Surat Ketetapan' },
  { code: '02', abbr: 'Skep', name: 'Surat Keputusan' },
  { code: '03', abbr: 'SR', name: 'Surat Rekomendasi' },
  { code: '04', abbr: 'SU', name: 'Surat Undangan' },
  { code: '05', abbr: 'ST', name: 'Surat Tugas' },
  { code: '06', abbr: 'SM', name: 'Surat Mandat' },
  { code: '07', abbr: 'SI', name: 'Surat Izin' },
  { code: '08', abbr: 'Spm', name: 'Surat Permohonan' },
  { code: '09', abbr: 'SP', name: 'Surat Peringatan' },
  { code: '10', abbr: 'SPem', name: 'Surat Pemberitahuan' },
  { code: '11', abbr: 'SPp', name: 'Surat Peminjaman' },
  { code: '12', abbr: 'SPn', name: 'Surat Pernyataan' },
  { code: '13', abbr: 'Sket', name: 'Surat Keterangan' },
  { code: '14', abbr: 'SPg', name: 'Surat Pemanggilan' },
  { code: '15', abbr: 'SB', name: 'Surat Balasan' },
  { code: '16', abbr: 'SRT', name: 'Sertifikat' },
  { code: '17', abbr: 'Pro', name: 'Proposal' },
  { code: '18', abbr: 'LPJ', name: 'Laporan Pertanggungjawaban' },
  { code: '19', abbr: 'BA', name: 'Berita Acara' },
  { code: '20', abbr: 'Not', name: 'Notulensi' },
] as const;

export const jenisOf = (code?: string | null) => JENIS_SURAT.find((j) => j.code === code);
export const jenisLabel = (code?: string | null) => { const j = jenisOf(code); return j ? `${j.code} · ${j.name} (${j.abbr})` : ''; };

/** Daftar badan/departemen dengan warna palet resmi HMTE diterapkan di seluruh tampilan (tanpa harus mengubah database). */
export function withPalette(list: DocGroup[]): DocGroup[] {
  return list.map((g) => { const c = paletColor(g); return c ? { ...g, color: c } : g; });
}
