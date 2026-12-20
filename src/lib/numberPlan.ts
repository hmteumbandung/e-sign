import { supabase } from './supabase';

/** Pilihan format nomor surat pada dropdown. `format: null` = format tersimpan (badan/departemen atau Pengaturan), yaitu "format sebelumnya". */
export const NUMBER_FORMATS: { id: string; label: string; format: string | null }[] = [
  { id: 'resmi', label: 'Resmi: 001.02/BPH-HMTE/IN/XI/2026', format: '{no}.{jenis}/{profil}/{sifat}/{bulan_romawi}/{tahun}' },
  { id: 'sebelumnya', label: 'Format sebelumnya (sesuai badan/departemen / Pengaturan)', format: null },
  { id: 'instansi', label: 'Lama: 001/02/BPH/XI/2026 (urut/jenis/badan/bulan/tahun)', format: '{no}/{jenis}/{kode}/{bulan_romawi}/{tahun}' },
  { id: 'sederhana', label: 'Awal: 001/HMTE/XI/2026', format: '{no}/HMTE/{bulan_romawi}/{tahun}' },
];

export const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export type NumberPlan = { formatId: string; sifat: 'internal' | 'eksternal'; month: number; year: number };

/** Bulan/tahun sekarang menurut WIB. */
export function defaultPlan(): NumberPlan {
  const wib = new Date(Date.now() + 7 * 3600 * 1000);
  return { formatId: 'resmi', sifat: 'internal', month: wib.getUTCMonth() + 1, year: wib.getUTCFullYear() };
}

const planArgs = (p: NumberPlan) => ({
  p_date: `${p.year}-${String(p.month).padStart(2, '0')}-01`,
  p_sifat: p.sifat,
  p_format: NUMBER_FORMATS.find((f) => f.id === p.formatId)?.format ?? null,
});

/**
 * Ambil nomor surat dari database ('preview' = tanpa menghabiskan nomor, 'next' = nomor resmi atomik).
 * Bila database belum memakai update-v12.sql, dicoba ulang tanpa pilihan baru (perilaku lama).
 */
export async function fetchDocNumber(kind: 'preview' | 'next', base: { p_group: string | null; p_type: string | null }, plan: NumberPlan) {
  if (!supabase) return { data: null as string | null, error: { message: 'Supabase belum terhubung' } };
  const name = kind === 'preview' ? 'preview_document_number' : 'next_document_number';
  const r = await supabase.rpc(name, { ...base, ...planArgs(plan) });
  if (r.error && /function|schema cache|could not find/i.test(r.error.message)) {
    const old = await supabase.rpc(name, base);
    return { data: (old.data as string | null) ?? null, error: old.error };
  }
  return { data: (r.data as string | null) ?? null, error: r.error };
}
