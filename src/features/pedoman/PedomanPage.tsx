import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Bookmark, BookmarkCheck, BookOpen, FileText, Plus, Search, Sparkles, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/useConfirm';
import { EmptyBox, ErrorNote, Loading } from '../../components/StateBlocks';
import GuideDetail from './GuideDetail';
import GuideEditor from './GuideEditor';
import { CATEGORIES, SEED, catOf, isNewGuide, type CatKey, type Guide } from './pedomanData';
import { plainBody } from './richBody';

type Props = { user: any; canManage: boolean };
const BASE = '/pedoman-administrasi';
const fmtShort = (s: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(s));
const READY_MSG = 'Fitur Pedoman Administrasi belum aktif di database. Jalankan supabase/update-v12-pedoman.sql di Supabase SQL Editor.';
const notReady = (m: string) => /relation|schema cache|bucket|does not exist|function/i.test(m);

export default function PedomanPage({ user, canManage }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { ask, dialog } = useConfirm();
  const [rows, setRows] = useState<Guide[]>([]);
  const [marks, setMarks] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<CatKey | ''>('');
  const [onlyMarked, setOnlyMarked] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false);
  const [editing, setEditing] = useState<{ guide: Guide | null } | null>(null);
  const [seedBusy, setSeedBusy] = useState(false);

  async function load() {
    if (!supabase || !user) { setLoading(false); return; }
    setLoading(true);
    const [g, b] = await Promise.all([
      supabase.from('guide_articles').select('*').in('category', CATEGORIES.map((c) => c.key)).order('sort_order').order('title'),
      supabase.from('guide_bookmarks').select('article_id').eq('user_id', user.id),
    ]);
    setLoading(false);
    if (g.error) { setError(notReady(g.error.message) ? READY_MSG : g.error.message); return; }
    setError('');
    setRows(((g.data || []) as Guide[]).filter((x) => CATEGORIES.some((c) => c.key === x.category)));
    if (!b.error) setMarks(new Set((b.data || []).map((x: any) => x.article_id as string)));
  }
  useEffect(() => { load(); }, [user?.id, canManage]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((g) => m.set(g.category, (m.get(g.category) || 0) + 1));
    return m;
  }, [rows]);

  const visible = useMemo(() => {
    const k = q.trim().toLowerCase();
    return rows.filter((g) => {
      if (cat && g.category !== cat) return false;
      if (onlyMarked && !marks.has(g.id)) return false;
      if (onlyNew && !isNewGuide(g)) return false;
      if (!k) return true;
      return `${g.title} ${g.summary || ''} ${plainBody(g.body)}`.toLowerCase().includes(k);
    });
  }, [rows, q, cat, onlyMarked, onlyNew, marks]);

  async function toggleMark(gid: string) {
    if (!supabase || !user) return;
    const on = marks.has(gid);
    setMarks((s) => { const n = new Set(s); if (on) n.delete(gid); else n.add(gid); return n; });
    const r = on
      ? await supabase.from('guide_bookmarks').delete().eq('user_id', user.id).eq('article_id', gid)
      : await supabase.from('guide_bookmarks').insert({ user_id: user.id, article_id: gid });
    if (r.error) {
      setMarks((s) => { const n = new Set(s); if (on) n.add(gid); else n.delete(gid); return n; });
      notify(`Gagal mengubah favorit: ${r.error.message}`, 'error');
    }
  }

  async function remove(g: Guide) {
    if (!supabase) return;
    const ok = await ask({ title: 'Hapus pedoman?', confirmLabel: 'Hapus', danger: true, body: <><b>{g.title}</b> akan dihapus permanen{g.pdf_path ? ' beserta berkas PDF-nya' : ''}. Favorit pengguna untuk pedoman ini ikut terhapus.</> });
    if (!ok) return;
    const r = await supabase.from('guide_articles').delete().eq('id', g.id);
    if (r.error) { notify(`Gagal menghapus: ${r.error.message}`, 'error'); return; }
    if (g.pdf_path) await supabase.storage.from('guides').remove([g.pdf_path]);
    setRows((l) => l.filter((x) => x.id !== g.id));
    notify('Pedoman dihapus.', 'success');
    if (id === g.id) navigate(BASE);
  }

  async function seed() {
    if (!supabase || !user) return;
    setSeedBusy(true);
    const have = new Set(rows.map((g) => `${g.category}|${g.title.toLowerCase()}`));
    const todo = SEED.filter((s) => !have.has(`${s.c}|${s.t.toLowerCase()}`)).map((s, i) => ({
      category: s.c, title: s.t, summary: s.s, body: s.b, published: true, sort_order: i, created_by: user.id, updated_by: user.id,
    }));
    if (!todo.length) { setSeedBusy(false); notify('Semua pedoman awal sudah ada.', 'info'); return; }
    const r = await supabase.from('guide_articles').insert(todo);
    setSeedBusy(false);
    if (r.error) { notify(`Gagal mengisi pedoman awal: ${r.error.message}`, 'error'); return; }
    notify(`${todo.length} pedoman awal ditambahkan.`, 'success');
    load();
  }

  if (!user) return <section className="panel"><EmptyBox title="Perlu login" hint="Pedoman Administrasi tersedia untuk pengguna yang sudah login." /></section>;

  const current = id ? rows.find((g) => g.id === id) : null;
  const siblings = current ? rows.filter((g) => g.category === current.category) : [];

  return (
    <div className="gd-page">
      {dialog}
      {editing && user && (
        <GuideEditor guide={editing.guide} defaultCat={cat || 'kesekretariatan'} userId={user.id} onClose={() => setEditing(null)}
          onSaved={(g) => { setEditing(null); setRows((l) => { const has = l.some((x) => x.id === g.id); return has ? l.map((x) => (x.id === g.id ? g : x)) : [...l, g]; }); notify('Pedoman disimpan.', 'success'); navigate(`${BASE}/${g.id}`); }} />
      )}

      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !rows.length && !error && <Loading text="Memuat pedoman…" />}

      {id && !loading && !current && !error && (
        <section className="panel"><EmptyBox title="Pedoman tidak ditemukan" hint={<button type="button" className="button ghost sm" onClick={() => navigate(BASE)}>Kembali ke daftar</button>} /></section>
      )}

      {current && (
        <section className="panel">
          <GuideDetail guide={current} siblings={siblings} marked={marks.has(current.id)} canManage={canManage}
            onBack={() => navigate(BASE)} onToggleMark={() => toggleMark(current.id)} onEdit={() => setEditing({ guide: current })} onDelete={() => remove(current)}
            onNavigate={(gid) => { navigate(`${BASE}/${gid}`); window.scrollTo({ top: 0 }); }} />
        </section>
      )}

      {!id && !error && (
        <section className="panel">
          <div className="panel-head">
            <div><h3>Pedoman Administrasi</h3><p>Panduan kesekretariatan, persuratan, keuangan, kegiatan, dan organisasi.</p></div>
            {canManage && <div className="head-actions"><button type="button" className="button primary sm" onClick={() => setEditing({ guide: null })}><Plus size={15} />Tambah pedoman</button></div>}
          </div>

          <div className="gbar" role="tablist" aria-label="Kategori">
            <button type="button" role="tab" aria-selected={!cat} className={`gtab ${!cat ? 'on' : ''}`} onClick={() => setCat('')}>Semua <b>{rows.length}</b></button>
            {CATEGORIES.map((c) => (
              <button type="button" role="tab" key={c.key} aria-selected={cat === c.key} className={`gtab gcolor ${cat === c.key ? 'on' : ''}`} style={{ ['--gc' as string]: c.color }} onClick={() => setCat(cat === c.key ? '' : c.key)}>
                <c.icon size={15} />{c.code}. {c.label.replace('Administrasi ', '')} <b>{counts.get(c.key) || 0}</b>
              </button>
            ))}
          </div>

          <div className="tpl-toolbar">
            <div className="searchbox"><Search size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari judul atau isi pedoman…" aria-label="Cari pedoman" />{q && <button type="button" className="icon-btn" aria-label="Hapus pencarian" onClick={() => setQ('')}><X size={15} /></button>}</div>
            <button type="button" className={`button ghost sm ${onlyNew ? 'on' : ''}`} aria-pressed={onlyNew} onClick={() => setOnlyNew((v) => !v)}><Sparkles size={14} />Terbaru</button>
            <button type="button" className={`button ghost sm ${onlyMarked ? 'on' : ''}`} aria-pressed={onlyMarked} onClick={() => setOnlyMarked((v) => !v)}><BookmarkCheck size={14} />Favorit{marks.size ? ` (${marks.size})` : ''}</button>
          </div>

          {!loading && !rows.length && (
            <EmptyBox title="Belum ada pedoman" hint={canManage ? <>Isi dengan pedoman awal (38 topik di 5 kategori) atau tambahkan sendiri.<br /><button type="button" className="button primary sm" disabled={seedBusy} onClick={seed}><Sparkles size={14} />{seedBusy ? 'Mengisi…' : 'Isi pedoman awal'}</button></> : 'Pedoman akan tampil setelah dipublikasikan pengelola.'} />
          )}
          {rows.length > 0 && canManage && rows.length < SEED.length && !q && !cat && (
            <p className="notice seed-notice"><span>Beberapa topik pedoman awal belum ada.</span><button type="button" className="button ghost sm" disabled={seedBusy} onClick={seed}><Sparkles size={14} />{seedBusy ? 'Mengisi…' : 'Lengkapi pedoman awal'}</button></p>
          )}

          {rows.length > 0 && (
            <div className="table-wrap">
              <table className="resp">
                <thead><tr><th>Pedoman</th><th>Kategori</th><th>Diperbarui</th><th>PDF</th><th></th></tr></thead>
                <tbody>
                  {visible.map((g) => {
                    const c = catOf(g.category);
                    return (
                      <tr key={g.id}>
                        <td data-label="Pedoman" className="cell-title">
                          <button type="button" className="linklike gd-link" onClick={() => navigate(`${BASE}/${g.id}`)}>{g.title}</button>
                          {isNewGuide(g) && <span className="gd-new">Terbaru</span>}{!g.published && <span className="gd-draft">Draf</span>}
                          {g.summary && <small className="muted gd-sum-s">{g.summary}</small>}
                        </td>
                        <td data-label="Kategori"><span className="gchip" style={{ ['--gc' as string]: c.color }}><c.icon size={14} />{c.code}. {c.label.replace('Administrasi ', '')}</span></td>
                        <td data-label="Diperbarui">{fmtShort(g.updated_at)}</td>
                        <td data-label="PDF">{g.pdf_path ? <span className="gd-pdf"><FileText size={13} />PDF</span> : <span className="muted">—</span>}</td>
                        <td className="cell-actions">
                          <button type="button" className={`icon-btn gd-mark ${marks.has(g.id) ? 'on' : ''}`} aria-pressed={marks.has(g.id)} aria-label={marks.has(g.id) ? 'Hapus dari favorit' : 'Tambah ke favorit'} onClick={() => toggleMark(g.id)}>{marks.has(g.id) ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}</button>
                          <button type="button" className="button ghost sm" onClick={() => navigate(`${BASE}/${g.id}`)}><BookOpen size={14} />Buka</button>
                        </td>
                      </tr>
                    );
                  })}
                  {!visible.length && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 18 }}>Tidak ada pedoman yang cocok dengan pencarian atau filter.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
