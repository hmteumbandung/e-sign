import type { DocGroup } from '../types';

/** Contoh badan/departemen awal (hanya untuk tombol "Isi badan/departemen contoh" milik Super Admin saat daftar masih kosong). Daftar badan/departemen sebenarnya diatur Super Admin. */
export const INSTANSI = [
  { name: 'Himpunan Mahasiswa Teknik Elektro', code: 'HMTE', color: '#2563EB' },
  { name: 'Badan Pengurus Harian', code: 'BPH', color: '#14213D' },
  { name: 'Departemen Riset dan Teknologi', code: 'RISTEK', color: '#0E7490' },
  { name: 'Departemen Pengembangan Sumber Daya Manusia', code: 'PSDM', color: '#0F766E' },
  { name: 'Departemen Komunikasi dan Informasi', code: 'KOMINFO', color: '#4F5FD0' },
  { name: 'Departemen Ekonomi dan Bisnis', code: 'EKBIS', color: '#B7791F' },
] as const;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const order = new Map<string, number>(INSTANSI.map((i, n) => [norm(i.name), n]));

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
