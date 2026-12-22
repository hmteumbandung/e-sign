import type { Signer } from '../types';

const active = (s: Signer) => !s.status || s.status === 'active';

/** Pengurus penerima balasan WhatsApp: pilihan Super Admin ("owner:<id>"), atau otomatis yang berjabatan Sekretaris (Umum). */
export function secretaryOf(value: string | null | undefined, signers: Signer[]): Signer | undefined {
  if (value?.startsWith('owner:')) return signers.find((s) => s.id === value.slice(6));
  const by = (re: RegExp) => signers.find((s) => active(s) && re.test((s.position || '').trim()));
  return by(/^sekretaris (umum|himpunan)/i) || by(/^sekretaris( 1| i)?$/i);
}
