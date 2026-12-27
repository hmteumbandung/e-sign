// Pengaturan menu sidebar per peran (disimpan sebagai JSON di app_settings.sidebar_menu).
// Yang disimpan adalah daftar menu yang DISEMBUNYIKAN, sehingga menu baru otomatis tampil.
export const MENU_ITEMS: { path: string; label: string; locked?: boolean }[] = [
  { path: '/', label: 'Dashboard', locked: true },
  { path: '/pengurus', label: 'Database Pengurus' },
  { path: '/tanda-tangan', label: 'Database Tanda Tangan' },
  { path: '/dokumen', label: 'Manajemen Dokumen' },
  { path: '/surat-masuk', label: 'Surat Masuk' },
  { path: '/template-surat', label: 'Template Surat' },
  { path: '/arsip-periode', label: 'Arsip Lintas Periode' },
  { path: '/sertifikat-pengurus', label: 'Sertifikat Pengurus' },
  { path: '/penandatanganan', label: 'Penandatanganan' },
  { path: '/ttd-sertifikat', label: 'Sertifikat' },
  { path: '/tembusan', label: 'Tembusan' },
  { path: '/verifikasi', label: 'Verifikasi Dokumen' },
  { path: '/aktivitas', label: 'Riwayat Aktivitas' },
  { path: '/pedoman-administrasi', label: 'Pedoman Administrasi' },
  { path: '/pedoman-organisasi', label: 'Pedoman Organisasi' },
  { path: '/panduan', label: 'Panduan Pengguna' },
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

/** Menu yang dapat ditampilkan untuk tamu (belum login). Menu khusus peran tidak termasuk. */
export const GUEST_ITEMS = MENU_ITEMS.filter((m) => !['/surat-masuk', '/template-surat', '/tembusan', '/profil', '/pedoman-administrasi', '/pedoman-organisasi'].includes(m.path));
/** Daftar menu tamu yang DISEMBUNYIKAN (JSON array di app_settings.sidebar_guest). Kosong/rusak = tidak ada yang disembunyikan. */
export function parseGuestHidden(raw?: string | null): string[] {
  try {
    const a = JSON.parse(raw || '[]');
    return Array.isArray(a) ? a.filter((x) => typeof x === 'string' && GUEST_ITEMS.some((m) => m.path === x && !m.locked)) : [];
  } catch { return []; }
}
export const isGuestMenuHidden = (raw: string | undefined | null, path: string) => parseGuestHidden(raw).includes(path);
