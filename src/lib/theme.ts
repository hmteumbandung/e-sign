export type ThemeMode = 'light' | 'dark' | 'system';
const KEY = 'hmte-theme';
export function getThemeMode(): ThemeMode {
  try { const v = localStorage.getItem(KEY); if (v === 'light' || v === 'dark' || v === 'system') return v; } catch { /* abaikan */ }
  return 'system';
}
export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return mode;
}
export function applyTheme(mode: ThemeMode) {
  const t = resolveTheme(mode);
  document.documentElement.setAttribute('data-theme', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#272727' : '#14213d');
}
export function setThemeMode(mode: ThemeMode) {
  try { localStorage.setItem(KEY, mode); } catch { /* abaikan */ }
  applyTheme(mode);
}
/** Terapkan tema saat start dan ikuti perubahan tema sistem bila mode = bawaan sistem. */
export function initTheme() {
  applyTheme(getThemeMode());
  if (typeof matchMedia === 'function') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (getThemeMode() === 'system') applyTheme('system'); });
  }
}
