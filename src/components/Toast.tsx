import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastKind = 'success' | 'warn' | 'error' | 'info';
type Item = { id: number; kind: ToastKind; text: string };
type Ctx = { notify: (text: string, kind?: ToastKind) => void; dismiss: (id: number) => void };

const ToastCtx = createContext<Ctx>({ notify: () => {}, dismiss: () => {} });
export const useToast = () => useContext(ToastCtx);

/** Tebak jenis notifikasi dari teks pesan (untuk pesan lama yang belum diberi jenis). */
export function guessKind(text: string): ToastKind {
  if (/gagal|tidak dapat|tidak ada|maksimal|error|ditolak|belum dapat|masih menunggu/i.test(text)) return 'error';
  if (/dilewati|\d+ dari \d+|sebagian/i.test(text)) return 'warn';
  return 'success';
}

const ICON = { success: CheckCircle2, warn: AlertTriangle, error: XCircle, info: Info } as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((x) => x.id !== id)), []);
  const notify = useCallback((text: string, kind?: ToastKind) => {
    if (!text) return;
    const k = kind || guessKind(text);
    const id = ++seq.current;
    setItems((l) => [...l.slice(-3), { id, kind: k, text }]);
    window.setTimeout(() => dismiss(id), k === 'error' ? 9000 : 5500);
  }, [dismiss]);
  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="snacks" aria-live="polite" role="region" aria-label="Notifikasi">
        {items.map((t) => {
          const Icon = ICON[t.kind];
          return (
            <div key={t.id} className={`snack ${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
              <Icon size={18} /><span>{t.text}</span>
              <button type="button" className="icon-btn" aria-label="Tutup notifikasi" onClick={() => dismiss(t.id)}><X size={15} /></button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}
