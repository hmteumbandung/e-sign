import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Search, Users, ChevronRight, X } from 'lucide-react';
import Portal from './Portal';
import type { Doc, Signer } from '../types';
import { searchAll, type SearchHit } from '../lib/globalSearch';

/** Ikon pencarian di bilah atas: cari nomor surat, perihal, atau nama dari halaman mana pun. Pintasan: Ctrl/⌘+K atau "/". */
export default function GlobalSearch({ docs, signers, menus }: { docs: Doc[]; signers: Signer[]; menus: { label: string; path: string }[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [cur, setCur] = useState(0);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); }
      else if (e.key === '/' && !typing) { e.preventDefault(); setOpen(true); }
      else if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => { if (open) { setQ(''); setCur(0); window.setTimeout(() => input.current?.focus(), 30); } }, [open]);

  const res = useMemo(() => searchAll(q, docs, signers, menus), [q, docs, signers, menus]);
  const flat: SearchHit[] = [...res.dokumen, ...res.pengurus, ...res.menu];
  useEffect(() => setCur(0), [q]);

  function go(h: SearchHit) { setOpen(false); navigate(h.to); }
  function key(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCur((c) => Math.min(c + 1, flat.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCur((c) => Math.max(c - 1, 0)); }
    else if (e.key === 'Enter' && flat[cur]) { e.preventDefault(); go(flat[cur]); }
  }
  let n = -1;
  const group = (label: string, list: SearchHit[], icon: React.ReactNode) => list.length > 0 && (
    <div className="gs-group" key={label}>
      <div className="gs-label">{label}</div>
      {list.map((h) => { n += 1; const i = n; return (
        <button key={h.kind + h.id} type="button" className={`gs-item ${i === cur ? 'on' : ''}`} onMouseEnter={() => setCur(i)} onClick={() => go(h)}>
          <span className="gs-ic">{icon}</span><span className="gs-tx"><b>{h.title}</b><small>{h.sub}</small></span><ChevronRight size={15} />
        </button>
      ); })}
    </div>
  );

  return (
    <>
      <button type="button" className="icon-btn" title="Cari (Ctrl+K)" aria-label="Pencarian global" onClick={() => setOpen(true)}><Search size={18} /></button>
      {open && <Portal>
        <div className="dlg-backdrop gs-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="dlg gs-dlg" role="dialog" aria-modal="true" aria-label="Pencarian global">
            <div className="gs-input"><Search size={18} /><input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} placeholder="Cari nomor surat, perihal, atau nama…" aria-label="Kata kunci" /><button type="button" className="icon-btn" aria-label="Tutup" onClick={() => setOpen(false)}><X size={17} /></button></div>
            <div className="gs-body">
              {q.trim().length < 2 && <p className="muted small gs-hint">Ketik minimal 2 huruf. Hasil memuat dokumen, pengurus, dan halaman.</p>}
              {q.trim().length >= 2 && !flat.length && <p className="muted small gs-hint">Tidak ada hasil untuk “{q.trim()}”.</p>}
              {group('Dokumen', res.dokumen, <FileText size={16} />)}
              {group('Pengurus', res.pengurus, <Users size={16} />)}
              {group('Halaman', res.menu, <ChevronRight size={16} />)}
            </div>
            <p className="muted small gs-foot">↑↓ pilih · Enter buka · Esc tutup</p>
          </div>
        </div>
      </Portal>}
    </>
  );
}
