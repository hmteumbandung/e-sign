// Pengaturan menu sidebar per peran (disimpan sebagai JSON di app_settings.sidebar_menu).
// Yang disimpan adalah daftar menu yang DISEMBUNYIKAN, sehingga menu baru otomatis tampil.
export const MENU_ITEMS: { path: string; label: string; locked?: boolean }[] = [
  { path: '/', label: 'Dashboard', locked: true },
  { path: '/pengurus', label: 'Database Pengurus' },
  { path: '/tanda-tangan', label: 'Database Tanda Tangan' },
  { path: '/dokumen', label: 'Manajemen Dokumen' },
  { path: '/surat-masuk', label: 'Surat Masuk' },
  { path: '/template-surat', label: 'Template Surat' },
  { path: '/penandatanganan', label: 'Penandatanganan' },
  { path: '/ttd-sertifikat', label: 'TTD Sertifikat' },
  { path: '/tembusan', label: 'Tembusan' },
  { path: '/verifikasi', label: 'Verifikasi Dokumen' },
  { path: '/aktivitas', label: 'Riwayat Aktivitas' },
  { path: '/profil', label: 'Akun Saya', locked: true },
];
export const MENU_ROLES = [{ role: 'secretary', label: 'Sekretaris' }, { role: 'signer', label: 'Penandatangan' }] as const;
export type HiddenMenu = Partial<Record<'secretary' | 'signer', string[]>>;

export function parseHidden(raw?: string | null): HiddenMenu {
  try {
    const o = JSON.parse(raw || '{}');
    const clean = (a: unknown) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && MENU_ITEMS.some((m) => m.path === x && !m.locked)) : []);
    return { secretary: clean(o?.secretary), signer: clean(o?.signer) };
  } catch { return {}; }
}
/** true bila menu disembunyikan untuk peran ini (hanya sekretaris & penandatangan; admin/super admin selalu melihat semua). */
export function isMenuHidden(raw: string | undefined | null, role: string | undefined, path: string) {
  if (role !== 'secretary' && role !== 'signer') return false;
  return (parseHidden(raw)[role] || []).includes(path);
}
