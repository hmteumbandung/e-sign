/** Izin menu Sertifikat Pengurus: Pratinjau untuk semua pengguna login; Cetak & Desain diizinkan Super Admin per peran. */
export type CertRole = 'admin' | 'secretary';
export type CertAccess = { print: CertRole[]; design: CertRole[] };
export const CERT_ROLES: { role: CertRole; label: string }[] = [{ role: 'admin', label: 'Admin' }, { role: 'secretary', label: 'Sekretaris' }];
export const DEFAULT_CERT_ACCESS: CertAccess = { print: ['admin', 'secretary'], design: [] };

export function parseCertAccess(raw: string | null | undefined): CertAccess {
  try {
    const o = JSON.parse(raw || 'null');
    if (!o || typeof o !== 'object') return { ...DEFAULT_CERT_ACCESS };
    const pick = (v: unknown, dflt: CertRole[]) => (Array.isArray(v) ? CERT_ROLES.map((r) => r.role).filter((r) => v.includes(r)) : dflt);
    return { print: pick(o.print, DEFAULT_CERT_ACCESS.print), design: pick(o.design, DEFAULT_CERT_ACCESS.design) };
  } catch { return { ...DEFAULT_CERT_ACCESS }; }
}

/** Super Admin selalu boleh; peran lain hanya bila dicentang. */
export function canCert(role: string | null | undefined, kind: 'print' | 'design', acc: CertAccess): boolean {
  if (role === 'super_admin') return true;
  return (role === 'admin' || role === 'secretary') && acc[kind].includes(role);
}
