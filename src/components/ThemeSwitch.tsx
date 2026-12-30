import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { getThemeMode, resolveTheme, setThemeMode, type ThemeMode } from '../lib/theme';

const OPTS: { mode: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { mode: 'light', label: 'Cerah', Icon: Sun },
  { mode: 'dark', label: 'Gelap', Icon: Moon },
  { mode: 'system', label: 'Bawaan sistem', Icon: Monitor },
];

export default function ThemeSwitch() {
  const [mode, setMode] = useState<ThemeMode>(getThemeMode());
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const Cur = resolveTheme(mode) === 'dark' ? Moon : Sun;
  return (
    <div className="theme-wrap" ref={ref}>
      <button className="icon-btn" title="Tema tampilan" aria-label="Tema tampilan" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}><Cur size={18} /></button>
      {open && (
        <div className="theme-menu" role="menu">
          {OPTS.map(({ mode: m, label, Icon }) => (
            <button key={m} role="menuitemradio" aria-checked={mode === m} onClick={() => { setThemeMode(m); setMode(m); setOpen(false); }}>
              <Icon size={16} />{label}{mode === m && <Check size={15} className="tick" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
