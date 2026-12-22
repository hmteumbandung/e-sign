import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Minus, Plus, X } from 'lucide-react';
import PdfViewer from '../esign/PdfViewer';
import { paginate } from './paginate';
import { supabase } from '../../lib/supabase';
import { ErrorNote, Loading } from '../../components/StateBlocks';

type Item = { id: string; title: string; file_path: string; version: number };
type Props = { tpl: Item; subtitle: string; index: number; total: number; onStep: (d: number) => void; onClose: () => void; onDownload: () => void; canUpload?: boolean };

/** Pratinjau berkas .docx yang diunggah: halaman, kop, dan tata letak mengikuti isi berkas. */
export default function TemplatePreview({ tpl, subtitle, index, total, onStep, onClose, onDownload, canUpload }: Props) {
  const [pdf, setPdf] = useState<Uint8Array | null>(null); // PDF ekspor dari Word = tampilan persis aslinya
  const [pdfPage, setPdfPage] = useState(1);
  const [upload, setUpload] = useState('');
  const [reload, setReload] = useState(0);
  const pdfPath = `${tpl.file_path}.pdf`;

  async function uploadPdf(file?: File) {
    if (!file || !supabase) return;
    if (String.fromCharCode(...new Uint8Array(await file.slice(0, 5).arrayBuffer())) !== '%PDF-') { setUpload('Berkas bukan PDF.'); return; }
    setUpload('Mengunggah…');
    const r = await supabase.storage.from('templates').upload(pdfPath, file, { contentType: 'application/pdf', upsert: true, cacheControl: '0' });
    if (r.error) { setUpload(/mime|type/i.test(r.error.message) ? 'PDF ditolak database. Jalankan supabase/update-v13.sql.' : `Gagal: ${r.error.message}`); return; }
    setUpload(''); setReload((n) => n + 1);
  }
  const stage = useRef<HTMLDivElement>(null);
  const doc = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'load' | 'ok' | 'error'>('load');
  const [error, setError] = useState('');
  const [pages, setPages] = useState(0);
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState<number | null>(null); // null = pas lebar layar
  const scale = zoom ?? fit;
  const step = (d: number) => setZoom(Math.min(2, Math.max(0.3, Math.round((scale + d) * 10) / 10)));

  const measure = useCallback(() => {
    const page = doc.current?.querySelector<HTMLElement>('section.tpv');
    const w = stage.current?.clientWidth || 0;
    if (page?.offsetWidth && w) setFit(Math.min(1, (w - 32) / page.offsetWidth));
  }, []);

  useEffect(() => {
    let off = false;
    const host = doc.current!;
    host.innerHTML = '';
    setState('load'); setError(''); setPages(0); setZoom(null); setPdf(null); setPdfPage(1); setUpload('');
    stage.current?.scrollTo(0, 0);
    (async () => {
      try {
        if (!supabase) throw new Error('Database belum terhubung.');
        const p = await supabase.storage.from('templates').download(pdfPath);
        if (off) return;
        if (p.data) {
          const bytes = new Uint8Array(await p.data.arrayBuffer());
          if (off) return;
          setPdf(bytes); setState('ok'); return;
        }
        const r = await supabase.storage.from('templates').download(tpl.file_path);
        if (r.error || !r.data) throw new Error(r.error?.message || 'berkas tidak ditemukan');
        const { renderAsync } = await import('docx-preview');
        const box = document.createElement('div'); // render terpisah agar berkas lama tidak menimpa yang baru
        await renderAsync(r.data, box, undefined, { className: 'tpv', experimental: true, ignoreLastRenderedPageBreak: false, renderAltChunks: false, useBase64URL: true });
        if (off) return;
        box.querySelectorAll('a[href]').forEach((a) => { if (!/^(https?:|mailto:|#)/i.test(a.getAttribute('href') || '')) a.removeAttribute('href'); else a.setAttribute('target', '_blank'); });
        host.append(...Array.from(box.childNodes));
        await new Promise((ok) => setTimeout(ok, 600)); // tunggu posisi tab dihitung (pada skala 100%)
        if (off) return;
        paginate(host);
        setPages(host.querySelectorAll('section.tpv').length);
        setState('ok');
        requestAnimationFrame(measure);
      } catch (e: any) {
        if (!off) { setError(e?.message || 'format tidak didukung'); setState('error'); }
      }
    })();
    return () => { off = true; };
  }, [tpl.file_path, pdfPath, reload, measure]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && index > 0) onStep(-1);
      else if (e.key === 'ArrowRight' && index < total - 1) onStep(1);
    };
    window.addEventListener('keydown', k);
    window.addEventListener('resize', measure);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('resize', measure); };
  }, [index, total, onStep, onClose, measure]);

  return (
    <div className="dlg-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="tpv-dlg" role="dialog" aria-modal="true" aria-labelledby="tpv-title">
        <header className="tpv-bar">
          <div className="tpv-name"><h3 id="tpv-title">{tpl.title}</h3><small>{subtitle} · v{tpl.version}{pdf ? ' · PDF asli' : pages > 0 && ` · ${pages} halaman · perkiraan`}</small></div>
          {canUpload && <label className="button ghost sm" title="Di Word: Simpan Sebagai → PDF, lalu unggah di sini">{pdf ? 'Ganti PDF' : 'Unggah PDF asli'}<input type="file" accept="application/pdf" hidden onChange={(e) => { void uploadPdf(e.target.files?.[0]); e.target.value = ''; }} /></label>}
          <button type="button" className="button primary sm" onClick={onDownload}><Download size={14} />Unduh</button>
          <button type="button" className="icon-btn" aria-label="Tutup pratinjau" autoFocus onClick={onClose}><X size={18} /></button>
        </header>
        <div className="tpv-stage" ref={stage}>
          {state === 'load' && <div className="tpv-msg"><Loading text="Memuat pratinjau…" /></div>}
          {state === 'error' && <ErrorNote>Pratinjau gagal dimuat: {error}. Unduh berkas untuk membukanya di Word.</ErrorNote>}
          {upload && <p className="tpv-msg" role="status">{upload}</p>}
          {pdf && <div className="tpv-pdf"><PdfViewer data={pdf} page={pdfPage} onPageChange={setPdfPage} /></div>}
          <div ref={doc} style={{ zoom: state === 'ok' ? scale : 1, visibility: state === 'ok' ? 'visible' : 'hidden' }} />
        </div>
        <footer className="tpv-bar tpv-foot">
          <div className="tpv-group">
            <button type="button" className="icon-btn" aria-label="Template sebelumnya" disabled={index <= 0} onClick={() => onStep(-1)}><ChevronLeft size={18} /></button>
            <span>{index + 1} / {total}</span>
            <button type="button" className="icon-btn" aria-label="Template berikutnya" disabled={index >= total - 1} onClick={() => onStep(1)}><ChevronRight size={18} /></button>
          </div>
          <div className="tpv-group" hidden={Boolean(pdf)}>
            <button type="button" className="icon-btn" aria-label="Perkecil" onClick={() => step(-0.1)}><Minus size={16} /></button>
            <button type="button" className="button ghost sm" title="Pas lebar layar" onClick={() => setZoom(null)}>{Math.round(scale * 100)}%</button>
            <button type="button" className="icon-btn" aria-label="Perbesar" onClick={() => step(0.1)}><Plus size={16} /></button>
          </div>
        </footer>
      </div>
    </div>
  );
}
