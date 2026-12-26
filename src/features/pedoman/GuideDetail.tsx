import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bookmark, ExternalLink, BookmarkCheck, ChevronLeft, ChevronRight, Download, Eye, FileText, Pencil, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { safeName } from '../../lib/fileName';
import PdfViewer from '../esign/PdfViewer';
import { ErrorNote, Loading } from '../../components/StateBlocks';
import { catOf, isNewGuide, type Guide } from './pedomanData';
import { parseBody } from './richBody';

type Props = {
  guide: Guide; marked: boolean; canManage: boolean;
  onBack: () => void; onToggleMark: () => void; onEdit: () => void; onDelete: () => void;
  onNavigate: (id: string) => void; siblings: Guide[];
};
const fmtDate = (s: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(s));

export default function GuideDetail({ guide, marked, canManage, onBack, onToggleMark, onEdit, onDelete, onNavigate, siblings }: Props) {
  const cat = catOf(guide.category);
  const { toc, nodes } = useMemo(() => parseBody(guide.body), [guide.body]);
  const [viewer, setViewer] = useState(false);
  const [data, setData] = useState<Uint8Array | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [pdfErr, setPdfErr] = useState('');
  const [busy, setBusy] = useState(false);
  const idx = siblings.findIndex((g) => g.id === guide.id);
  const prev = idx > 0 ? siblings[idx - 1] : null;
  const next = idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null;

  useEffect(() => { setViewer(false); setData(null); setPage(1); setPages(0); setPdfErr(''); }, [guide.id, guide.pdf_path]);

  async function loadPdf(): Promise<Blob | null> {
    if (!supabase || !guide.pdf_path) return null;
    const r = await supabase.storage.from('guides').download(guide.pdf_path);
    if (r.error || !r.data) { setPdfErr(`Gagal membuka PDF: ${r.error?.message || 'berkas tidak ditemukan'}`); return null; }
    return r.data;
  }
  async function openViewer() {
    setViewer(true); setPdfErr('');
    if (data) return;
    setBusy(true);
    const b = await loadPdf();
    setBusy(false);
    if (b) setData(new Uint8Array(await b.arrayBuffer()));
    else setViewer(false);
  }
  async function openTab() {
    setBusy(true); setPdfErr('');
    // Tab dibuka saat klik agar tidak diblokir peramban; diarahkan ke PDF setelah terunduh.
    const w = window.open('about:blank', '_blank');
    const b = data ? new Blob([data as BlobPart], { type: 'application/pdf' }) : await loadPdf();
    setBusy(false);
    if (!b) { w?.close(); return; }
    const url = URL.createObjectURL(b);
    if (w) w.location.href = url; else window.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function download() {
    setBusy(true); setPdfErr('');
    const b = await loadPdf();
    setBusy(false);
    if (!b) return;
    const url = URL.createObjectURL(b);
    const a = document.createElement('a');
    a.href = url; a.download = `${safeName(guide.title) || 'pedoman'}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return (
    <article className="gd-detail" style={{ ['--gc' as string]: cat.color }}>
      <div className="gd-bar">
        <button type="button" className="button ghost sm" onClick={onBack}><ArrowLeft size={15} />Semua pedoman</button>
        <div className="gd-bar-r">
          <button type="button" className={`button ghost sm ${marked ? 'on' : ''}`} aria-pressed={marked} onClick={onToggleMark}>{marked ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}{marked ? 'Difavoritkan' : 'Favorit'}</button>
          {canManage && <><button type="button" className="button ghost sm" onClick={onEdit}><Pencil size={15} />Ubah</button><button type="button" className="button ghost sm danger" onClick={onDelete}><Trash2 size={15} />Hapus</button></>}
        </div>
      </div>
      <header className="gd-head">
        <span className="gd-cat"><cat.icon size={15} />{cat.code}. {cat.label}</span>
        <h2>{guide.title}{isNewGuide(guide) && <span className="gd-new">Terbaru</span>}{!guide.published && <span className="gd-draft">Draf</span>}</h2>
        {guide.summary && <p className="gd-sum">{guide.summary}</p>}
        <small className="muted">Diperbarui {fmtDate(guide.updated_at)}</small>
      </header>

      {guide.pdf_path && (
        <div className="gd-pdfbar">
          <FileText size={18} /><span><b>{guide.pdf_name || 'Dokumen PDF'}</b></span>
          <button type="button" className="button ghost sm" disabled={busy} onClick={viewer ? () => setViewer(false) : openViewer}><Eye size={15} />{viewer ? 'Tutup tampilan' : 'Lihat PDF'}</button>
          <button type="button" className="button ghost sm" disabled={busy} onClick={openTab}><ExternalLink size={15} />Layar penuh</button>
          <button type="button" className="button primary sm" disabled={busy} onClick={download}><Download size={15} />Unduh PDF</button>
        </div>
      )}
      {pdfErr && <ErrorNote>{pdfErr}</ErrorNote>}
      {viewer && (
        <div className="gd-viewer">
          {busy && !data ? <Loading text="Memuat PDF…" /> : (
            <>
              <div className="gd-vnav">
                <button type="button" className="icon-btn" aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={16} /></button>
                <span>Halaman {page}{pages ? ` / ${pages}` : ''}</span>
                <button type="button" className="icon-btn" aria-label="Halaman berikutnya" disabled={pages > 0 && page >= pages} onClick={() => setPage((p) => p + 1)}><ChevronRight size={16} /></button>
              </div>
              <PdfViewer data={data} page={page} onPageChange={setPage} onLoaded={setPages} />
            </>
          )}
        </div>
      )}

      <div className={`gd-cols ${toc.length > 1 ? 'has-toc' : ''}`}>
        {toc.length > 1 && (
          <nav className="gd-toc" aria-label="Daftar isi">
            <b>Daftar isi</b>
            <ol>{toc.map((t) => <li key={t.id}><a href={`#${t.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(t.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{t.text}</a></li>)}</ol>
          </nav>
        )}
        <div className="gd-body">{nodes.length ? nodes : <p className="muted">Pedoman ini hanya berisi dokumen PDF.</p>}</div>
      </div>

      {(prev || next) && (
        <div className="gd-pn">
          {prev ? <button type="button" onClick={() => onNavigate(prev.id)}><ChevronLeft size={16} /><span><small>Sebelumnya</small>{prev.title}</span></button> : <i />}
          {next ? <button type="button" className="r" onClick={() => onNavigate(next.id)}><span><small>Berikutnya</small>{next.title}</span><ChevronRight size={16} /></button> : <i />}
        </div>
      )}
    </article>
  );
}
