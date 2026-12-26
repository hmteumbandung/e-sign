import { useRef, useState } from 'react';
import { FileUp, Save, Trash2, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { ErrorNote } from '../../components/StateBlocks';
import { CATEGORIES, MAX_PDF_MB, validatePdf, type CatKey, type Guide } from './pedomanData';
import Portal from '../../components/Portal';

type Props = { guide: Guide | null; defaultCat: CatKey; userId: string; onClose: () => void; onSaved: (g: Guide) => void };

const fmtSize = (n?: number | null) => (!n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Dialog tambah/ubah pedoman: judul, kategori, ringkasan, isi, PDF, status terbit. */
export default function GuideEditor({ guide, defaultCat, userId, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(guide?.title || '');
  const [category, setCategory] = useState<CatKey>(guide?.category || defaultCat);
  const [summary, setSummary] = useState(guide?.summary || '');
  const [body, setBody] = useState(guide?.body || '');
  const [published, setPublished] = useState(guide?.published ?? false);
  const [file, setFile] = useState<File | null>(null);
  const [dropPdf, setDropPdf] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function pick(f: File | null) {
    setErr('');
    if (!f) { setFile(null); return; }
    const m = await validatePdf(f);
    if (m) { setErr(m); if (fileRef.current) fileRef.current.value = ''; return; }
    setFile(f); setDropPdf(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    const t = title.trim();
    if (t.length < 3) { setErr('Judul minimal 3 karakter.'); return; }
    if (!body.trim() && !guide?.pdf_path && !file) { setErr('Isi pedoman atau unggah PDF.'); return; }
    setBusy(true); setErr('');
    let pdf_path = guide?.pdf_path ?? null, pdf_name = guide?.pdf_name ?? null, pdf_size = guide?.pdf_size ?? null;
    const oldPath = guide?.pdf_path || null;
    let uploaded = '';
    if (file) {
      const p = `${category}/${crypto.randomUUID()}.pdf`;
      const up = await supabase.storage.from('guides').upload(p, file, { contentType: 'application/pdf', upsert: false });
      if (up.error) { setBusy(false); setErr(`Gagal mengunggah PDF: ${up.error.message}`); return; }
      uploaded = p; pdf_path = p; pdf_name = file.name; pdf_size = file.size;
    } else if (dropPdf) { pdf_path = null; pdf_name = null; pdf_size = null; }
    const row = { category, title: t, summary: summary.trim() || null, body: body.trim(), published, pdf_path, pdf_name, pdf_size, updated_by: userId };
    const r = guide
      ? await supabase.from('guide_articles').update(row).eq('id', guide.id).select('*').single()
      : await supabase.from('guide_articles').insert({ ...row, created_by: userId }).select('*').single();
    if (r.error || !r.data) {
      if (uploaded) await supabase.storage.from('guides').remove([uploaded]);
      setBusy(false); setErr(`Gagal menyimpan: ${r.error?.message || 'tidak ada data'}`); return;
    }
    if (oldPath && oldPath !== pdf_path) await supabase.storage.from('guides').remove([oldPath]);
    setBusy(false);
    onSaved(r.data as Guide);
  }

  const hasPdf = Boolean(file) || (Boolean(guide?.pdf_path) && !dropPdf);
  return (
    <Portal><div className="dlg-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="dlg wide gd-editor" role="dialog" aria-modal="true" aria-labelledby="ge-title" onSubmit={save}>
        <div className="dlg-head"><h3 id="ge-title">{guide ? 'Ubah pedoman' : 'Tambah pedoman'}</h3><button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose} disabled={busy}><X size={17} /></button></div>
        <div className="gd-grid">
          <label>Judul<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus /></label>
          <label>Kategori
            <select value={category} onChange={(e) => setCategory(e.target.value as CatKey)}>
              {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.code}. {c.label}</option>)}
            </select>
          </label>
        </div>
        <label>Ringkasan<input value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={240} placeholder="Satu kalimat yang tampil di kartu" /></label>
        <label>Isi pedoman
          <textarea rows={12} value={body} onChange={(e) => setBody(e.target.value)} placeholder={'## Judul bagian\nParagraf biasa.\n- butir daftar\n1. langkah bernomor\n**tebal**'} />
          <small className="muted">Format: <b>## Judul bagian</b> (muncul di daftar isi), <b>- butir</b>, <b>1. langkah</b>, <b>**tebal**</b>.</small>
        </label>
        <div className="gd-file">
          <b>Dokumen PDF <small className="muted">(opsional, maks. {MAX_PDF_MB} MB)</small></b>
          {hasPdf ? (
            <div className="gd-filerow"><FileUp size={16} /><span>{file ? file.name : guide?.pdf_name}</span><small>{fmtSize(file ? file.size : guide?.pdf_size)}</small>
              <button type="button" className="button ghost sm" onClick={() => { if (file) { setFile(null); if (fileRef.current) fileRef.current.value = ''; } else setDropPdf(true); }}><Trash2 size={14} />Lepas</button>
            </div>
          ) : <p className="muted small">{dropPdf ? 'PDF lama akan dihapus saat disimpan.' : 'Belum ada PDF.'}</p>}
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" onChange={(e) => pick(e.target.files?.[0] || null)} aria-label={guide?.pdf_path ? 'Ganti PDF' : 'Unggah PDF'} />
        </div>
        <label className="check"><input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />Terbitkan (terlihat oleh semua pengguna aktif)</label>
        {err && <ErrorNote>{err}</ErrorNote>}
        <div className="dlg-actions"><button type="button" className="button ghost" onClick={onClose} disabled={busy}>Batal</button><button className="button primary" disabled={busy}><Save size={15} />{busy ? 'Menyimpan…' : 'Simpan'}</button></div>
      </form>
    </div></Portal>
  );
}
