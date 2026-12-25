import { useEffect, useState } from 'react';
import { ChevronDown, Download, FileText, Pencil, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../components/Toast';
import { EmptyBox, ErrorNote, Loading } from '../../components/StateBlocks';
import PdfViewer from '../esign/PdfViewer';
import { parseBody } from './richBody';
import { validatePdf, type Guide } from './pedomanData';

const DOCS = [
  { key: 'adart', label: 'AD/ART', desc: 'Anggaran Dasar dan Anggaran Rumah Tangga', color: '#1d4ed8' },
  { key: 'gbho', label: 'GBHO', desc: 'Garis-Garis Besar Haluan Organisasi', color: '#0f766e' },
  { key: 'mko', label: 'MKO', desc: '', color: '#b45309' },
  { key: 'pao', label: 'PAO', desc: '', color: '#7c3aed' },
  { key: 'pko', label: 'PKO', desc: '', color: '#be123c' },
] as const;
type Row = Omit<Guide, 'category'> & { category: string };
const notReady = (m: string) => /relation|schema cache|bucket|check constraint|row-level|does not exist/i.test(m);
const SQL_MSG = 'Jalankan supabase/update-v16-pedoman-organisasi.sql di Supabase SQL Editor (setelah update-v12-pedoman.sql).';

export default function OrganisasiPage({ user, canManage }: { user: any; canManage: boolean }) {
  const { notify } = useToast();
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState('');
  const [draft, setDraft] = useState<{ summary: string; body: string } | null>(null);
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const row = rows[open];

  useEffect(() => {
    if (!supabase || !user) { setLoading(false); return; }
    supabase.from('guide_articles').select('*').in('category', DOCS.map((d) => d.key)).order('updated_at').then((r) => {
      setLoading(false);
      if (r.error) { setError(r.error.message); return; }
      setRows(Object.fromEntries((r.data as Row[]).map((x) => [x.category, x])));
    });
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let off = false;
    setPdf(null); setPage(1);
    if (supabase && row?.pdf_path) supabase.storage.from('guides').download(row.pdf_path).then(async (r) => {
      if (off) return;
      if (!r.data) { notify('PDF gagal dimuat.', 'error'); return; }
      const bytes = new Uint8Array(await r.data.arrayBuffer());
      if (!off) setPdf(bytes);
    });
    return () => { off = true; };
  }, [row?.pdf_path]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(d: (typeof DOCS)[number], patch: Partial<Row>) {
    if (!supabase || !user) return false;
    const old = rows[d.key];
    const values = { ...patch, updated_by: user.id };
    const r = old
      ? await supabase.from('guide_articles').update(values).eq('id', old.id).select('*').single()
      : await supabase.from('guide_articles').insert({ category: d.key, title: d.label, published: true, created_by: user.id, ...values }).select('*').single();
    if (r.error) { notify(notReady(r.error.message) ? SQL_MSG : `Gagal menyimpan: ${r.error.message}`, 'error'); return false; }
    setRows((m) => ({ ...m, [d.key]: r.data as Row }));
    notify(`${d.label} disimpan.`, 'success');
    return true;
  }

  async function upload(d: (typeof DOCS)[number], file?: File) {
    if (!file || !supabase) return;
    const bad = await validatePdf(file);
    if (bad) { notify(bad, 'error'); return; }
    setBusy(true);
    const path = `organisasi/${d.key}-${Date.now()}.pdf`;
    const up = await supabase.storage.from('guides').upload(path, file, { contentType: 'application/pdf' });
    if (up.error) notify(notReady(up.error.message) ? SQL_MSG : `Gagal mengunggah: ${up.error.message}`, 'error');
    else {
      const old = rows[d.key]?.pdf_path;
      const ok = await save(d, { pdf_path: path, pdf_name: file.name, pdf_size: file.size });
      const trash = ok ? old : path;
      if (trash) await supabase.storage.from('guides').remove([trash]);
    }
    setBusy(false);
  }

  function download(d: (typeof DOCS)[number]) {
    if (!pdf) return;
    const url = URL.createObjectURL(new Blob([pdf.slice() as BlobPart], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${d.label.replace('/', '-')} HMTE.pdf`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!user) return <section className="panel"><EmptyBox title="Perlu login" hint="Pedoman Organisasi tersedia untuk pengguna yang sudah login." /></section>;
  if (loading) return <Loading text="Memuat pedoman…" />;

  return (
    <div className="org-page">
      {error && <ErrorNote>{error}</ErrorNote>}
      {DOCS.map((d, i) => {
        const r = rows[d.key]; const on = open === d.key;
        return (
          <section key={d.key} className="panel org-doc" style={{ ['--gc' as string]: d.color }}>
            <button type="button" className="org-head" aria-expanded={on} onClick={() => { setOpen(on ? '' : d.key); setDraft(null); }}>
              <span><b>{i + 1}. {d.label}</b><small>{r?.summary || d.desc || 'Belum ada keterangan'}</small></span>
              <em>{r?.pdf_path ? <><FileText size={13} />PDF</> : 'Belum ada PDF'}</em>
              <ChevronDown size={18} className="org-chev" />
            </button>
            {on && (
              <div className="org-body">
                <div className="org-actions">
                  {pdf && <button type="button" className="button primary sm" onClick={() => download(d)}><Download size={14} />Unduh PDF</button>}
                  {canManage && !draft && <button type="button" className="button ghost sm" onClick={() => setDraft({ summary: r?.summary || d.desc, body: r?.body || '' })}><Pencil size={14} />Ubah isi</button>}
                  {canManage && <label className="button ghost sm"><Upload size={14} />{busy ? 'Mengunggah…' : r?.pdf_path ? 'Ganti PDF' : 'Unggah PDF'}<input type="file" accept="application/pdf,.pdf" hidden disabled={busy} onChange={(e) => { void upload(d, e.target.files?.[0]); e.target.value = ''; }} /></label>}
                </div>
                {draft ? (
                  <div className="org-edit">
                    <label className="field">Keterangan<input value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} /></label>
                    <label className="field">Isi (## untuk judul bagian, - untuk butir)<textarea rows={14} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></label>
                    <div className="org-actions">
                      <button type="button" className="button primary sm" onClick={async () => { if (await save(d, { summary: draft.summary.trim(), body: draft.body })) setDraft(null); }}>Simpan</button>
                      <button type="button" className="button ghost sm" onClick={() => setDraft(null)}>Batal</button>
                    </div>
                  </div>
                ) : r?.body ? <div className="gd-body">{parseBody(r.body).nodes}</div> : <p className="muted">Isi belum diisi.</p>}
                {pdf && <PdfViewer data={pdf} page={page} onPageChange={setPage} />}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
