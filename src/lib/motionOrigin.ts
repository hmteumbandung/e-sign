/**
 * Animasi "origin dari tombol": dialog/popup membesar dari titik tombol yang diklik.
 * Mencatat titik klik terakhir, lalu saat elemen `.dlg` muncul, `transform-origin`-nya diarahkan ke titik itu.
 * Hanya mengatur style (tanpa efek bila gagal) dan dilewati bila pengguna memilih "kurangi gerakan".
 */
let last: { x: number; y: number; t: number } | null = null;

export function initMotionOrigin() {
  if (typeof window === 'undefined' || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  document.addEventListener('pointerdown', (e) => { last = { x: e.clientX, y: e.clientY, t: Date.now() }; }, { capture: true, passive: true });
  document.addEventListener('keydown', () => { last = null; }, { capture: true, passive: true });
  new MutationObserver((records) => {
    if (!last || Date.now() - last.t > 1500) return;
    for (const r of records) {
      r.addedNodes.forEach((n) => {
        if (!(n instanceof HTMLElement)) return;
        const dlg = n.matches('.dlg') ? n : n.querySelector<HTMLElement>('.dlg');
        if (!dlg || !last) return;
        const b = dlg.getBoundingClientRect();
        if (!b.width || !b.height) return;
        const x = Math.min(Math.max(last.x - b.left, 0), b.width);
        const y = Math.min(Math.max(last.y - b.top, 0), b.height);
        dlg.style.transformOrigin = `${x}px ${y}px`;
      });
    }
  }).observe(document.body, { childList: true, subtree: true });
}
