import { Building2, Cpu, Landmark, Megaphone, TrendingUp, Users } from 'lucide-react';
import { LOGO_URL } from '../lib/brand';
import { paletKey } from '../lib/instansi';

const ICONS: Record<string, typeof Users> = { BPH: Landmark, RISTEK: Cpu, PSDM: Users, KOMINFO: Megaphone, EKBIS: TrendingUp };

/** Ikon badan/departemen: HMTE memakai logo; lainnya ikon sendiri; selain itu ikon gedung. Warna mengikuti --gc. */
export default function GroupIcon({ group, size = 14 }: { group?: { name: string; code?: string | null } | null; size?: number }) {
  const key = group ? paletKey(group) : undefined;
  if (key === 'HMTE') return <img className="gicon logo" src={LOGO_URL} alt="" aria-hidden width={size + 4} height={size + 4} />;
  const I = (key && ICONS[key]) || Building2;
  return <span className="gicon" aria-hidden><I size={size} strokeWidth={2.2} /></span>;
}
