import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Mengisi kotak pencarian halaman dari parameter `?q=` (dipakai pencarian global). */
export function useUrlQuery(setQ: (v: string) => void) {
  const [sp] = useSearchParams();
  const q = sp.get('q');
  useEffect(() => { if (q !== null) setQ(q); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
}
