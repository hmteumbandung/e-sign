import { useEffect, useMemo, useRef, useState, Fragment } from 'react';
import GroupIcon from '../../components/GroupIcon';
import { ChevronsDownUp, ChevronsUpDown, Download, Eye, FileDown, FileText, LayoutGrid, List, ListChecks, Pencil, Plus, Power, Search, Settings2, Trash2, Upload, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { JENIS_SURAT, jenisLabel, sortGroups } from '../../lib/instansi';
import type { DocGroup } from '../../types';
import { safeName } from '../../lib/fileName';
import { makeZip } from '../../lib/zip';
import { extractZipEntry, readZipEntries } from '../../lib/zipRead';
import { parseTemplateName } from '../../lib/templateImport';
import TemplatePreview from './TemplatePreview';
import { matchPdf, type PdfTarget } from './matchPdf';
import BulkEditDialog from './BulkEditDialog';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/useConfirm';
import { ErrorNote, Loading, EmptyBox } from '../../components/StateBlocks';
import Portal from '../../components/Portal';

type Tpl = {
  id: string; title: string; group_id: string | null; letter_type: string | null; description: string | null; file_path: string; file_name: string;
  file_size: number | null; version: number; active: boolean; updated_at: string;
};

type Props = { user: any; role: string | null; groups: DocGroup[] };

const MAX_BYTES = 5 * 1024 * 1024;
const fmtSize = (n?: number | null) => (!n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const fmtDate = (s: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(s));
const dlName = (t: Tpl) => `${safeName(t.title) || 'template-surat'}.docx`;

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Memeriksa berkas .docx: ekstensi, ukuran, dan penanda ZIP ("PK"). Mengembalikan pesan galat atau ''. */
async function checkDocx(file: File): Promise<string> {
  if (!/\.docx$/i.test(file.name)) return 'Berkas harus berformat .docx (Word).';
  if (file.size > MAX_BYTES) return 'Ukuran berkas maksimal 5 MB.';
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x50 || head[1] !== 0x4b) return 'Berkas bukan dokumen Word (.docx) yang valid.';
  return '';
}

const notReady = (m: string) => /relation|schema cache|bucket|not found/i.test(m);
const READY_MSG = 'Fitur template surat belum aktif di database. Jalankan supabase/update-v9.sql lalu supabase/update-v10.sql di Supabase SQL Editor.';
const UMUM = '__umum';

/** Database template surat (.docx): semua pengguna aktif dapat mengunduh; hanya Super Admin yang mengelola. */
export default function TemplatesPage({ user, role, groups }: Props) {
  const isSuper = role === 'super_admin';
  const canSee = isSuper || role === 'admin' || role === 'secretary' || role === 'signer';
  const { notify } = useToast();
  const { ask, dialog } = useConfirm();
  const [rows, setRows] = useState<Tpl[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [typeF, setTypeF] = useState('');
  const [groupF, setGroupF] = useState('');
  const [edit, setEdit] = useState<Tpl | 'new' | null>(null);
  const [busyId, setBusyId] = useState('');
  const [preview, setPreview] = useState<Tpl | null>(null);
  const [view, setView] = useState<'list' | 'grid'>(() => { try { return localStorage.getItem('sh-tpl-view') === 'grid' ? 'grid' : 'list'; } catch { return 'list'; } });
  const pickView = (v: 'list' | 'grid') => { setView(v); try { localStorage.setItem('sh-tpl-view', v); } catch { /* abaikan */ } };
  const [bulk, setBulk] = useState('');
  const [bulkSec, setBulkSec] = useState<{ gid: string | null; items: Tpl[] } | null>(null);
  /** buka/tutup semua bagian: n berubah = bagian dibangun ulang dengan keadaan baru */
  const [exp, setExp] = useState<{ mode: 'open' | 'close' | null; n: number }>({ mode: null, n: 0 });

  async function load() {
    if (!supabase || !user || !canSee) return;
    setLoading(true);
    const r = await supabase.from('letter_templates').select('*').order('letter_type', { ascending: true, nullsFirst: false }).order('title');
    setLoading(false);
    if (r.error) { setError(notReady(r.error.message) ? READY_MSG : r.error.message); return; }
    setError('');
    setRows((r.data || []) as Tpl[]);
  }
  useEffect(() => { load(); }, [user?.id, role]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => {
    const k = q.trim().toLowerCase();
    return rows.filter((t) => {
      if (typeF && t.letter_type !== typeF) return false;
      if (groupF === UMUM ? t.group_id : groupF && t.group_id !== groupF) return false;
      if (!k) return true;
      return [t.title, t.description || '', jenisLabel(t.letter_type)].join(' ').toLowerCase().includes(k);
    });
  }, [rows, q, typeF, groupF]);

  const sortedGroups = useMemo(() => sortGroups(groups), [groups]);
  const groupName = (id: string | null) => (id && groups.find((g) => g.id === id)?.name) || 'Umum (semua badan/departemen)';
  /** Klasifikasi: badan/departemen (Umum lebih dulu), lalu jenis surat berurutan kode 01-20. */
  const sections = useMemo(() => {
    const known = new Set(groups.map((g) => g.id));
    const order: (string | null)[] = [null, ...sortedGroups.map((g) => g.id)];
    return order.map((gid) => {
      const items = visible.filter((t) => (t.group_id && known.has(t.group_id) ? t.group_id : null) === gid);
      const types = [...JENIS_SURAT.map((j) => ({ code: j.code, label: `${j.code} · ${j.name}` })), { code: '', label: 'Tanpa jenis tertentu' }]
        .map((ty) => ({ ...ty, items: items.filter((t) => (t.letter_type || '') === ty.code) })).filter((ty) => ty.items.length);
      const mine = rows.filter((t) => (t.group_id && known.has(t.group_id) ? t.group_id : null) === gid);
      const have = new Set(mine.filter((t) => t.letter_type).map((t) => t.letter_type as string));
      const missing = JENIS_SURAT.filter((j) => !have.has(j.code));
      return { gid, count: items.length, items, total: mine.length, inactive: mine.filter((t) => !t.active).length, covered: have.size, missing, types, color: gid ? groups.find((g) => g.id === gid)?.color : undefined };
    }).filter((sec) => sec.count > 0);
  }, [visible, rows, groups, sortedGroups]);

  const narrowed = Boolean(q.trim() || typeF || groupF);

  async function download(t: Tpl) {
    if (!supabase) return;
    setBusyId(t.id);
    const r = await supabase.storage.from('templates').download(t.file_path);
    setBusyId('');
    if (r.error || !r.data) { notify(`Gagal mengunduh template: ${r.error?.message || 'berkas tidak ditemukan'}`, 'error'); return; }
    saveBlob(new Blob([r.data], { type: DOCX_MIME }), dlName(t));
  }

  async function downloadAll() {
    if (!supabase) return;
    const list = visible.filter((t) => t.active || isSuper);
    if (!list.length) return;
    setBulk(`Menyiapkan 0/${list.length}…`);
    const entries: { name: string; data: Uint8Array }[] = [];
    const used = new Set<string>();
    let fail = 0;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      setBulk(`Menyiapkan ${i + 1}/${list.length}…`);
      const r = await supabase.storage.from('templates').download(t.file_path);
      if (r.error || !r.data) { fail++; continue; }
      const jn = JENIS_SURAT.find((j) => j.code === t.letter_type);
      let name = `${safeName(groupName(t.group_id), 60)}/${jn ? safeName(`${jn.code} - ${jn.name}`, 60) : 'Tanpa jenis'}/${dlName(t)}`;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = name.replace(/(\.docx)?$/i, ` (${n}).docx`);
      used.add(name.toLowerCase());
      entries.push({ name, data: new Uint8Array(await r.data.arrayBuffer()) });
    }
    setBulk('');
    if (!entries.length) { notify('Gagal mengunduh template.', 'error'); return; }
    saveBlob(new Blob([makeZip(entries) as BlobPart], { type: 'application/zip' }), 'Template Surat HMTE.zip');
    notify(fail ? `${entries.length} template diunduh, ${fail} gagal.` : `${entries.length} template diunduh dalam satu ZIP.`, fail ? 'warn' : 'success');
  }

  // Template bawaan lama (belum pernah diganti berkasnya) dikenali dari deskripsi & versi.
  const builtin = useMemo(() => rows.filter((t) => t.version === 1 && t.description?.startsWith('Template dasar.')), [rows]);

  async function removeBuiltin() {
    if (!supabase || !builtin.length) return;
    const ok = await ask({ title: 'Hapus template bawaan?', confirmLabel: 'Hapus', danger: true, body: <><b>{builtin.length}</b> template bawaan akan dihapus permanen. Template yang Anda unggah tidak ikut terhapus.</> });
    if (!ok) return;
    setBulk('Menghapus…');
    const r = await supabase.from('letter_templates').delete().in('id', builtin.map((t) => t.id)).select('file_path');
    if (r.error) notify(`Gagal menghapus: ${r.error.message}`, 'error');
    else {
      if (r.data?.length) await supabase.storage.from('templates').remove(r.data.flatMap((x: any) => [x.file_path, `${x.file_path}.pdf`]));
      notify(`${r.data?.length || 0} template bawaan dihapus.`, 'success');
    }
    setBulk('');
    await load();
  }

  /**
   * Impor massal dari berkas ZIP/.docx resmi (mis. Template_Surat_BPH.zip). Nama berkas "NN_..._KODE.docx":
   * NN = jenis surat (01-20), KODE = kode badan/departemen. Template yang sudah ada (badan/departemen + jenis sama)
   * diperbarui (versi naik); yang belum ada ditambahkan.
   */
  async function importPdfs(files: File[]) {
    if (!supabase || !files.length) return;
    setBulk('Membaca PDF…');
    const targets: PdfTarget[] = rows.map((t) => {
      const jn = JENIS_SURAT.find((j) => j.code === t.letter_type);
      return { id: t.id, path: t.file_path, names: [`${safeName(groupName(t.group_id), 60)}/${jn ? safeName(`${jn.code} - ${jn.name}`, 60) : 'Tanpa jenis'}/${dlName(t)}`, t.file_name || dlName(t)] };
    });
    const found = new Map<string, Uint8Array>(); // path template → isi PDF
    let unknown = 0, double = 0;
    const take = (name: string, data: Uint8Array) => {
      if (String.fromCharCode(...data.slice(0, 5)) !== '%PDF-') { unknown++; return; }
      const m = matchPdf(name, targets);
      if (m === 'ganda') double++; else if (!m) unknown++; else found.set(m.path, data);
    };
    try {
      for (const file of files) {
        if (/\.zip$/i.test(file.name)) {
          const buf = await file.arrayBuffer();
          for (const e of readZipEntries(buf)) if (/\.pdf$/i.test(e.name) && !e.name.startsWith('__MACOSX')) take(e.name, await extractZipEntry(buf, e));
        } else take(file.name, new Uint8Array(await file.arrayBuffer()));
      }
    } catch (e: any) { setBulk(''); notify(String(e?.message || 'Gagal membaca berkas.'), 'error'); return; }
    setBulk('');
    const skipped = [unknown && `${unknown} tidak cocok`, double && `${double} namanya dipakai lebih dari satu template`].filter(Boolean).join(', ');
    if (!found.size) { notify(`Tidak ada PDF yang cocok${skipped ? ` (${skipped})` : ''}. Samakan folder dan nama dengan hasil "Unduh semua (ZIP)".`, 'warn'); return; }
    const go = await ask({ title: 'Impor PDF pratinjau?', confirmLabel: 'Impor', danger: false, body: <><b>{found.size}</b> PDF cocok dengan template.{skipped && <> Dilewati: {skipped}.</>} PDF pratinjau yang sudah ada akan diganti.</> });
    if (!go) return;
    let done = 0, failed = '';
    for (const [path, data] of found) {
      setBulk(`Mengunggah ${done + 1}/${found.size}…`);
      const r = await supabase.storage.from('templates').upload(`${path}.pdf`, new Blob([data as BlobPart], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: true, cacheControl: '0' });
      if (r.error) { failed = /mime|type/i.test(r.error.message) ? 'Database menolak PDF. Jalankan supabase/update-v13.sql.' : r.error.message; break; }
      done++;
    }
    setBulk(''); setPreview(null);
    notify(failed ? `${done} PDF diimpor, lalu gagal: ${failed}` : `${done} PDF pratinjau diimpor.`, failed ? 'error' : 'success');
  }

  async function importFiles(files: File[]) {
    if (!supabase || !user || !files.length) return;
    setBulk('Membaca berkas…');
    const items: { p: NonNullable<ReturnType<typeof parseTemplateName>>; data: Uint8Array }[] = [];
    try {
      for (const f of files) {
        if (/\.zip$/i.test(f.name)) {
          const buf = await f.arrayBuffer();
          for (const e of readZipEntries(buf)) { const p = parseTemplateName(e.name); if (p) items.push({ p, data: await extractZipEntry(buf, e) }); }
        } else if (/\.docx$/i.test(f.name)) {
          const p = parseTemplateName(f.name);
          if (p) items.push({ p, data: new Uint8Array(await f.arrayBuffer()) });
        }
      }
    } catch (e: any) { setBulk(''); notify(String(e?.message || 'Gagal membaca berkas.'), 'error'); return; }
    if (!items.length) { setBulk(''); notify('Tidak ada template yang dikenali. Nama berkas harus seperti 02_Surat_Keputusan_Skep_BPH.docx.', 'warn'); return; }

    const byCode = new Map(groups.map((g) => [(g.code || '').trim().toUpperCase(), g]));
    const ok = items.filter((i) => byCode.has(i.p.group));
    const missingGroups = [...new Set(items.filter((i) => !byCode.has(i.p.group)).map((i) => i.p.group))];
    if (!ok.length) { setBulk(''); notify(`Badan/departemen ${missingGroups.join(', ')} belum ada. Tambahkan dulu di Kelola Badan/Departemen (kode harus sama dengan akhiran nama berkas).`, 'error'); return; }
    const perGroup = new Map<string, number>();
    ok.forEach((i) => perGroup.set(i.p.group, (perGroup.get(i.p.group) || 0) + 1));
    setBulk('');
    const go = await ask({
      title: 'Impor template?', confirmLabel: 'Impor', danger: false,
      body: <>Akan mengimpor <b>{ok.length}</b> template: {[...perGroup].map(([k, n]) => `${k} (${n})`).join(', ')}. Template yang sudah ada untuk badan/departemen dan jenis yang sama akan <b>diperbarui</b> (versi naik).{missingGroups.length > 0 && <> <b>Dilewati</b> karena badan/departemen belum ada: {missingGroups.join(', ')}.</>}</>,
    });
    if (!go) return;

    const known = new Map(rows.map((t) => [`${t.group_id || ''}|${t.letter_type || ''}`, { id: t.id, version: t.version, path: t.file_path }]));
    let added = 0, updated = 0, invalid = 0, failed = 0, lastErr = '';
    for (let n = 0; n < ok.length; n++) {
      const { p, data } = ok[n];
      setBulk(`Mengunggah ${n + 1}/${ok.length}…`);
      if (data.length > MAX_BYTES || data[0] !== 0x50 || data[1] !== 0x4b) { invalid++; continue; }
      const g = byCode.get(p.group)!;
      const key = `${g.id}|${p.code}`;
      const cur = known.get(key);
      const blob = new Blob([data as BlobPart], { type: DOCX_MIME });
      const now = new Date().toISOString();
      const title = `${p.jenisName} ${p.group}`;
      if (cur) {
        const version = cur.version + 1, path = `${cur.id}/v${version}.docx`;
        const up = await supabase.storage.from('templates').upload(path, blob, { contentType: DOCX_MIME, upsert: false });
        if (up.error) { failed++; lastErr = up.error.message; if (notReady(lastErr)) break; continue; }
        const r = await supabase.from('letter_templates').update({ file_path: path, file_name: p.file, file_size: data.length, version, updated_by: user.id, updated_at: now }).eq('id', cur.id);
        if (r.error) { await supabase.storage.from('templates').remove([path]); failed++; lastErr = r.error.message; continue; }
        await supabase.storage.from('templates').remove([cur.path, `${cur.path}.pdf`]);
        known.set(key, { id: cur.id, version, path });
        updated++;
      } else {
        const id = crypto.randomUUID(), path = `${id}/v1.docx`;
        const up = await supabase.storage.from('templates').upload(path, blob, { contentType: DOCX_MIME, upsert: false });
        if (up.error) { failed++; lastErr = up.error.message; if (notReady(lastErr)) break; continue; }
        const r = await supabase.from('letter_templates').insert({ id, title, group_id: g.id, letter_type: p.code, description: `Format resmi ${g.name}.`, file_path: path, file_name: p.file, file_size: data.length, version: 1, active: true, created_by: user.id, updated_by: user.id });
        if (r.error) { await supabase.storage.from('templates').remove([path]); failed++; lastErr = r.error.message; if (notReady(lastErr)) break; continue; }
        known.set(key, { id, version: 1, path });
        added++;
      }
    }
    setBulk('');
    await load();
    const parts = [`${added} ditambahkan`, `${updated} diperbarui`];
    if (invalid) parts.push(`${invalid} berkas tidak valid`);
    if (missingGroups.length) parts.push(`dilewati: ${missingGroups.join(', ')}`);
    if (failed) parts.push(`${failed} gagal${lastErr ? ` (${notReady(lastErr) ? READY_MSG : lastErr})` : ''}`);
    notify(`Impor selesai: ${parts.join(', ')}.`, failed || invalid ? 'warn' : 'success');
  }

  async function toggleActive(t: Tpl) {
    if (!supabase || !user) return;
    const r = await supabase.from('letter_templates').update({ active: !t.active, updated_by: user.id, updated_at: new Date().toISOString() }).eq('id', t.id);
    if (r.error) { notify(`Gagal mengubah status: ${r.error.message}`, 'error'); return; }
    notify(t.active ? 'Template dinonaktifkan (tidak terlihat oleh pengguna lain).' : 'Template diaktifkan.', 'success');
    await load();
  }

  async function remove(t: Tpl) {
    if (!supabase) return;
    const ok = await ask({ title: 'Hapus template?', confirmLabel: 'Hapus', body: <>Template <b>{t.title}</b> beserta filenya akan dihapus permanen. Untuk menyembunyikan sementara, gunakan <b>Nonaktifkan</b>.</> });
    if (!ok) return;
    const r = await supabase.from('letter_templates').delete().eq('id', t.id);
    if (r.error) { notify(`Gagal menghapus: ${r.error.message}`, 'error'); return; }
    await supabase.storage.from('templates').remove([t.file_path, `${t.file_path}.pdf`]); // baris sudah terhapus; gagal hapus file tidak fatal
    notify('Template dihapus.', 'success');
    await load();
  }


  if (!user) return <section className="panel"><h3>Template surat</h3><p className="muted">Login terlebih dahulu.</p></section>;
  if (!canSee) return <section className="panel"><h3>Template surat</h3><p className="muted">Menu ini hanya untuk pengguna yang sudah diaktifkan.</p></section>;

  return (
    <>
      <section className="panel">
        <div className="panel-head">
          <div><h3><FileDown size={17} className="ico" />Template surat</h3><p>Unduh format surat (.docx), isi di Word, lalu unggah sebagai dokumen untuk ditandatangani.</p></div>
          <div className="head-actions">
            <span className="badge">{visible.length} template</span>
            <button type="button" className="button ghost sm" disabled={!visible.length || !!bulk} onClick={downloadAll}><Download size={14} />{bulk && bulk.startsWith('Menyiapkan') ? bulk : narrowed ? `Unduh hasil (ZIP · ${visible.length})` : 'Unduh semua (ZIP)'}</button>
            {isSuper && !error && <details className="tpl-admin"><summary className="button ghost sm"><Settings2 size={14} />Alat admin</summary><div className="tpl-admin-menu">
            {isSuper && builtin.length > 0 && <button type="button" className="button ghost sm" disabled={!!bulk} onClick={removeBuiltin}><Trash2 size={14} />Hapus template bawaan ({builtin.length})</button>}
            {isSuper && !error && <label className={`button ghost sm${bulk ? ' disabled' : ''}`} title="PDF atau ZIP berisi PDF; nama sama dengan template"><Upload size={14} />Impor ZIP/PDF pratinjau<input type="file" accept=".zip,.pdf,application/pdf" multiple hidden disabled={!!bulk} onChange={(e) => { const list = Array.from(e.target.files || []); e.target.value = ''; void importPdfs(list); }} /></label>}
            {isSuper && !error && <label className={`button ghost sm${bulk ? ' disabled' : ''}`} title="Pilih berkas ZIP (mis. Template_Surat_BPH.zip) atau .docx; nama berkas: NN_..._KODE.docx"><Upload size={14} />{bulk && /^(Membaca|Mengunggah)/.test(bulk) ? bulk : 'Impor ZIP/DOCX'}<input type="file" hidden multiple accept=".zip,.docx,application/zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={!!bulk} onChange={(e) => { const fl = Array.from((e.target.files || []) as ArrayLike<File>); e.target.value = ''; importFiles(fl); }} /></label>}
            </div></details>}
            {isSuper && !error && <button type="button" className="button primary sm" onClick={() => setEdit('new')}><Plus size={14} />Tambah template</button>}
          </div>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="tpl-toolbar">
          <div className="searchbox"><Search size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari template, mis. undangan, peminjaman, SK…" aria-label="Cari template" />{q && <button type="button" className="icon-btn sm" aria-label="Hapus pencarian" onClick={() => setQ('')}><X size={15} /></button>}</div>
          <label className="tpl-type-sel"><span className="sr-only">Badan/departemen</span><select value={groupF} onChange={(e) => setGroupF(e.target.value)} aria-label="Badan/departemen"><option value="">Semua badan/departemen</option><option value={UMUM}>Umum (semua badan/departemen)</option>{sortedGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label className="tpl-type-sel"><span className="sr-only">Jenis surat</span><select value={typeF} onChange={(e) => setTypeF(e.target.value)} aria-label="Jenis surat"><option value="">Semua jenis surat</option>{JENIS_SURAT.map((j) => <option key={j.code} value={j.code}>{j.code} · {j.name}</option>)}</select></label>
          <div className="tpl-viewtoggle" role="group" aria-label="Tampilan"><button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} title="Daftar ringkas" onClick={() => pickView('list')}><List size={16} /></button><button type="button" className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} title="Kartu" onClick={() => pickView('grid')}><LayoutGrid size={16} /></button></div>
          {sections.length > 1 && <div className="tpl-expand" role="group" aria-label="Buka atau tutup semua bagian"><button type="button" className="icon-btn" title="Buka semua bagian" aria-label="Buka semua bagian" onClick={() => setExp((x) => ({ mode: 'open', n: x.n + 1 }))}><ChevronsUpDown size={17} /></button><button type="button" className="icon-btn" title="Tutup semua bagian" aria-label="Tutup semua bagian" onClick={() => setExp((x) => ({ mode: 'close', n: x.n + 1 }))}><ChevronsDownUp size={17} /></button></div>}
        </div>

        {sections.map((sec) => (
          <details key={`${sec.gid || UMUM}-${narrowed}-${exp.n}`} className="tpl-sec" open={exp.mode === 'open' ? true : exp.mode === 'close' ? undefined : narrowed || undefined} style={{ ['--gc' as any]: sec.color || '#64748B' }}>
            <summary>
              <span className="tpl-gicon"><GroupIcon group={groups.find((g) => g.id === sec.gid) || null} size={16} /></span>
              <span className="tpl-sec-name"><b>{groupName(sec.gid)}</b>
                {sec.gid && <small className="tpl-cover" title={`${sec.covered} dari ${JENIS_SURAT.length} jenis surat sudah punya template`}><i style={{ width: `${Math.round((sec.covered / JENIS_SURAT.length) * 100)}%` }} /><span>{sec.covered}/{JENIS_SURAT.length} jenis</span></small>}
              </span>
              {sec.inactive > 0 && isSuper && <span className="status bad" title="Template nonaktif">{sec.inactive} nonaktif</span>}
              <span className="badge">{sec.count}</span>
              {isSuper && <button type="button" className="button ghost sm tpl-bulk-btn" title="Edit sekaligus template badan/departemen ini" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setBulkSec({ gid: sec.gid, items: sec.items }); }}><ListChecks size={14} /><span>Edit sekaligus</span></button>}
            </summary>
            {isSuper && sec.gid && sec.missing.length > 0 && !narrowed && <p className="tpl-missing"><b>Belum ada template:</b> {sec.missing.map((j) => j.code).join(', ')}<small> — {sec.missing.slice(0, 4).map((j) => j.name).join(', ')}{sec.missing.length > 4 ? ', …' : ''}</small></p>}
            {sec.types.map((ty) => (
              <div key={ty.code || 'none'} className="tpl-type">
                <h5>{ty.label}<span>{ty.items.length}</span></h5>
                <div className={`tpl-grid ${view}`}>
                  {ty.items.map((t) => (
                    <Fragment key={t.id}>
                    <article className={`tpl-card${t.active ? '' : ' off'}`}>
                      <div className="tpl-top">
                        <span className="tpl-ico"><FileText size={20} /></span>
                        <div className="tpl-title"><b>{t.title}</b></div>
                        {!t.active && <span className="status bad">Nonaktif</span>}
                      </div>
                      {t.description && <p className="tpl-desc">{t.description}</p>}
                      <small className="tpl-meta">v{t.version} · {fmtSize(t.file_size) || '.docx'} · {fmtDate(t.updated_at)}</small>
                      <div className="row-actions">
                        <button type="button" className="button ghost sm" onClick={() => setPreview(preview?.id === t.id ? null : t)} aria-expanded={preview?.id === t.id} aria-label={`Pratinjau ${t.title}`}><Eye size={14} />{preview?.id === t.id ? 'Tutup' : 'Pratinjau'}</button>
                        <button type="button" className="button primary sm" disabled={busyId === t.id} onClick={() => download(t)}><Download size={14} />{busyId === t.id ? 'Mengunduh…' : 'Unduh'}</button>
                        {isSuper && <span className="tpl-adm">
                          <button type="button" className="icon-btn sm" title="Ubah / ganti file" aria-label={`Ubah ${t.title}`} onClick={() => setEdit(t)}><Pencil size={14} /></button>
                          <button type="button" className="icon-btn sm" title={t.active ? 'Nonaktifkan' : 'Aktifkan'} aria-label={`${t.active ? 'Nonaktifkan' : 'Aktifkan'} ${t.title}`} onClick={() => toggleActive(t)}><Power size={14} /></button>
                          <button type="button" className="icon-btn sm danger" title="Hapus" aria-label={`Hapus ${t.title}`} onClick={() => remove(t)}><Trash2 size={14} /></button>
                        </span>}
                      </div>
                    </article>
                    {preview?.id === t.id && <TemplatePreview canUpload={isSuper} tpl={t} subtitle={`${groupName(t.group_id)} · ${jenisLabel(t.letter_type) || 'Umum'}`} onClose={() => setPreview(null)} onDownload={() => download(t)} />}
                    </Fragment>
                  ))}
                </div>
              </div>
            ))}
          </details>
        ))}
        {!visible.length && !error && (
          loading ? <Loading /> : <EmptyBox title={rows.length ? 'Tidak ada template yang cocok.' : isSuper ? 'Belum ada template. Klik “Tambah template” untuk mengunggah format Anda, atau impor ZIP lewat Alat admin.' : 'Belum ada template. Super Admin dapat menambahkannya.'} />
        )}
      </section>

      {bulkSec && user && <BulkEditDialog userId={user.id} scopeName={groupName(bulkSec.gid)} items={bulkSec.items} allRows={rows} groups={sortedGroups} onClose={() => setBulkSec(null)} onDone={async (msg, kind) => { setBulkSec(null); notify(msg, kind); await load(); }} />}
      {edit && user && <TemplateForm userId={user.id} groups={sortedGroups} tpl={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={async (msg) => { setEdit(null); notify(msg, 'success'); await load(); }} />}
      {dialog}
    </>
  );
}

function TemplateForm({ userId, groups, tpl, onClose, onSaved }: { userId: string; groups: DocGroup[]; tpl: Tpl | null; onClose: () => void; onSaved: (msg: string) => void | Promise<void> }) {
  const [title, setTitle] = useState(tpl?.title || '');
  const [type, setType] = useState(tpl?.letter_type || '');
  const [group, setGroup] = useState(tpl?.group_id || '');
  const [desc, setDesc] = useState(tpl?.description || '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setError('');
    if (!tpl && !file) { setError('Pilih berkas .docx untuk template baru.'); return; }
    setBusy(true);
    let newPath = '';
    try {
      if (file) { const m = await checkDocx(file); if (m) throw new Error(m); }
      const meta = { title: title.trim(), group_id: group || null, letter_type: type || null, description: desc.trim() || null, updated_by: userId, updated_at: new Date().toISOString() };
      if (!tpl) {
        const id = crypto.randomUUID();
        newPath = `${id}/v1.docx`;
        const up = await supabase.storage.from('templates').upload(newPath, file as File, { contentType: DOCX_MIME, upsert: false });
        if (up.error) throw up.error;
        const r = await supabase.from('letter_templates').insert({ id, ...meta, file_path: newPath, file_name: (file as File).name, file_size: (file as File).size, version: 1, active: true, created_by: userId });
        if (r.error) throw r.error;
        await onSaved('Template ditambahkan.');
      } else if (file) {
        const version = tpl.version + 1;
        newPath = `${tpl.id}/v${version}.docx`;
        const up = await supabase.storage.from('templates').upload(newPath, file, { contentType: DOCX_MIME, upsert: false });
        if (up.error) throw up.error;
        const r = await supabase.from('letter_templates').update({ ...meta, file_path: newPath, file_name: file.name, file_size: file.size, version }).eq('id', tpl.id);
        if (r.error) throw r.error;
        await supabase.storage.from('templates').remove([tpl.file_path, `${tpl.file_path}.pdf`]); // versi lama; gagal hapus tidak fatal
        await onSaved(`Template diperbarui ke versi ${version}.`);
      } else {
        const r = await supabase.from('letter_templates').update(meta).eq('id', tpl.id);
        if (r.error) throw r.error;
        await onSaved('Template diperbarui.');
      }
    } catch (err: any) {
      if (newPath) await supabase.storage.from('templates').remove([newPath]);
      const m = String(err?.message || 'Gagal menyimpan.');
      setError(notReady(m) ? READY_MSG : m);
    } finally { setBusy(false); }
  }

  return (
    <Portal><div className="dlg-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="dlg wide" role="dialog" aria-modal="true" aria-labelledby="tp-title" onSubmit={save}>
        <div className="dlg-head"><h3 id="tp-title">{tpl ? 'Ubah template' : 'Tambah template'}</h3><button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose} disabled={busy}><X size={17} /></button></div>
        <div className="dlg-fields two">
          <label className="dlg-field">Nama template<input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contoh: Surat Undangan Rapat" /></label>
          <label className="dlg-field">Badan/departemen<select value={group} onChange={(e) => setGroup(e.target.value)}><option value="">— Umum (semua badan/departemen) —</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label className="dlg-field">Jenis surat<select value={type} onChange={(e) => setType(e.target.value)}><option value="">— Umum / tidak spesifik —</option>{JENIS_SURAT.map((j) => <option key={j.code} value={j.code}>{j.code} · {j.name} ({j.abbr})</option>)}</select></label>
          <label className="dlg-field full">Keterangan (opsional)<textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Kapan template ini dipakai, bagian yang wajib diisi, dsb." /></label>
          <label className="dlg-field full">{tpl ? 'Ganti file .docx (opsional)' : 'File .docx'}<input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
        </div>
        <p className="muted small">{tpl ? `Versi sekarang: ${tpl.version}. Mengunggah file baru menggantikan file lama (versi naik, nomor ${tpl.version + 1}). ` : ''}Format .docx, maksimal 5 MB. Tandai bagian yang harus diisi dengan [kurung siku] agar mudah dikenali pengguna.</p>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="dlg-actions"><button type="button" className="button ghost" onClick={onClose} disabled={busy}>Batal</button><button className="button primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan'}</button></div>
      </form>
    </div></Portal>
  );
}

/** Pratinjau isi template (.docx) di dalam aplikasi: perkiraan tampilan; hasil akhir dilihat di Word. */
