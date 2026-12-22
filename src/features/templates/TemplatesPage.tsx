import { useEffect, useMemo, useRef, useState } from 'react';
import GroupIcon from '../../components/GroupIcon';
import { Download, Eye, FileDown, FileText, LayoutGrid, List, Pencil, Plus, Power, Search, Settings2, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { JENIS_SURAT, jenisLabel, sortGroups } from '../../lib/instansi';
import type { DocGroup } from '../../types';
import { safeName } from '../../lib/fileName';
import { makeZip } from '../../lib/zip';
import { extractZipEntry, readZipEntries } from '../../lib/zipRead';
import { parseTemplateName } from '../../lib/templateImport';
import { buildTemplateDocx, DOCX_MIME } from '../../lib/docxTemplate';
import { docxToHtml } from '../../lib/docxPreview';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/useConfirm';

type Tpl = {
  id: string; title: string; group_id: string | null; letter_type: string | null; description: string | null; file_path: string; file_name: string;
  file_size: number | null; version: number; active: boolean; updated_at: string;
};

type Props = { user: any; role: string | null; groups: DocGroup[] };

const MAX_BYTES = 5 * 1024 * 1024;
const fmtSize = (n?: number | null) => (!n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const fmtDate = (s: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(s));
const dlName = (t: Tpl) => `${safeName(t.title) || 'template-surat'}.docx`;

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
      return { gid, count: items.length, types, color: gid ? groups.find((g) => g.id === gid)?.color : undefined };
    }).filter((sec) => sec.count > 0);
  }, [visible, groups, sortedGroups]);

  const narrowed = Boolean(q.trim() || typeF || groupF);
  const missing = useMemo(() => JENIS_SURAT.filter((j) => !rows.some((t) => t.letter_type === j.code)), [rows]);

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

  /** Membuat template dasar (kerangka isi) untuk jenis surat yang belum punya template. */
  async function seed() {
    if (!supabase || !user || !missing.length) return;
    const ok = await ask({
      title: 'Buat template awal?', confirmLabel: 'Buat template', danger: false,
      body: <>Akan dibuat <b>{missing.length}</b> template dasar (.docx) untuk jenis surat yang belum punya template. Isinya hanya kerangka dengan isian berwarna kuning; ganti dengan format resmi (kop, tata letak) lewat tombol <b>Ubah</b>.</>,
    });
    if (!ok) return;
    let done = 0;
    for (const j of missing) {
      setBulk(`Membuat ${done + 1}/${missing.length}…`);
      const id = crypto.randomUUID();
      const path = `${id}/v1.docx`;
      const bytes = buildTemplateDocx(j.code, j.name);
      const up = await supabase.storage.from('templates').upload(path, new Blob([bytes as BlobPart], { type: DOCX_MIME }), { contentType: DOCX_MIME, upsert: false });
      if (up.error) { setBulk(''); notify(notReady(up.error.message) ? READY_MSG : `Gagal membuat template: ${up.error.message}`, 'error'); await load(); return; }
      const title = `Template ${j.name}`;
      const ins = await supabase.from('letter_templates').insert({
        id, title, letter_type: j.code, description: 'Template dasar. Ganti dengan format resmi bila perlu.', file_path: path, file_name: `${safeName(title)}.docx`,
        file_size: bytes.length, version: 1, active: true, created_by: user.id, updated_by: user.id,
      });
      if (ins.error) { await supabase.storage.from('templates').remove([path]); setBulk(''); notify(`Gagal menyimpan template: ${ins.error.message}`, 'error'); await load(); return; }
      done++;
    }
    setBulk('');
    notify(`${done} template awal dibuat.`, 'success');
    await load();
  }

  /**
   * Impor massal dari berkas ZIP/.docx resmi (mis. Template_Surat_BPH.zip). Nama berkas "NN_..._KODE.docx":
   * NN = jenis surat (01-20), KODE = kode badan/departemen. Template yang sudah ada (badan/departemen + jenis sama)
   * diperbarui (versi naik); yang belum ada ditambahkan.
   */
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
        await supabase.storage.from('templates').remove([cur.path]);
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
    await supabase.storage.from('templates').remove([t.file_path]); // baris sudah terhapus; gagal hapus file tidak fatal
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
            {isSuper && missing.length > 0 && !error && <button type="button" className="button ghost sm" disabled={!!bulk} onClick={seed}><Sparkles size={14} />{bulk && bulk.startsWith('Membuat') ? bulk : `Buat template awal (${missing.length})`}</button>}
            {isSuper && !error && <label className={`button ghost sm${bulk ? ' disabled' : ''}`} title="Pilih berkas ZIP (mis. Template_Surat_BPH.zip) atau .docx; nama berkas: NN_..._KODE.docx"><Upload size={14} />{bulk && /^(Membaca|Mengunggah)/.test(bulk) ? bulk : 'Impor ZIP/DOCX'}<input type="file" hidden multiple accept=".zip,.docx,application/zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={!!bulk} onChange={(e) => { const fl = Array.from((e.target.files || []) as ArrayLike<File>); e.target.value = ''; importFiles(fl); }} /></label>}
            </div></details>}
            {isSuper && !error && <button type="button" className="button primary sm" onClick={() => setEdit('new')}><Plus size={14} />Tambah template</button>}
          </div>
        </div>
        {error && <p className="notice">{error}</p>}
        <div className="tpl-toolbar">
          <div className="searchbox"><Search size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari template, mis. undangan, peminjaman, SK…" aria-label="Cari template" />{q && <button type="button" className="icon-btn sm" aria-label="Hapus pencarian" onClick={() => setQ('')}><X size={15} /></button>}</div>
          <label className="tpl-type-sel"><span className="sr-only">Badan/departemen</span><select value={groupF} onChange={(e) => setGroupF(e.target.value)} aria-label="Badan/departemen"><option value="">Semua badan/departemen</option><option value={UMUM}>Umum (semua badan/departemen)</option>{sortedGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label className="tpl-type-sel"><span className="sr-only">Jenis surat</span><select value={typeF} onChange={(e) => setTypeF(e.target.value)} aria-label="Jenis surat"><option value="">Semua jenis surat</option>{JENIS_SURAT.map((j) => <option key={j.code} value={j.code}>{j.code} · {j.name}</option>)}</select></label>
          <div className="tpl-viewtoggle" role="group" aria-label="Tampilan"><button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} title="Daftar ringkas" onClick={() => pickView('list')}><List size={16} /></button><button type="button" className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} title="Kartu" onClick={() => pickView('grid')}><LayoutGrid size={16} /></button></div>
        </div>

        {sections.map((sec) => (
          <details key={`${sec.gid || UMUM}-${narrowed}`} className="tpl-sec" open={narrowed || undefined} style={{ ['--gc' as any]: sec.color || '#64748B' }}>
            <summary><span className="tpl-gicon"><GroupIcon group={groups.find((g) => g.id === sec.gid) || null} size={16} /></span><b>{groupName(sec.gid)}</b><span className="badge">{sec.count}</span></summary>
            {sec.types.map((ty) => (
              <div key={ty.code || 'none'} className="tpl-type">
                <h5>{ty.label}<span>{ty.items.length}</span></h5>
                <div className={`tpl-grid ${view}`}>
                  {ty.items.map((t) => (
                    <article key={t.id} className={`tpl-card${t.active ? '' : ' off'}`}>
                      <div className="tpl-top">
                        <span className="tpl-ico"><FileText size={20} /></span>
                        <div className="tpl-title"><b>{t.title}</b></div>
                        {!t.active && <span className="status bad">Nonaktif</span>}
                      </div>
                      {t.description && <p className="tpl-desc">{t.description}</p>}
                      <small className="tpl-meta">v{t.version} · {fmtSize(t.file_size) || '.docx'} · {fmtDate(t.updated_at)}</small>
                      <div className="row-actions">
                        <button type="button" className="button ghost sm" onClick={() => setPreview(t)} aria-label={`Pratinjau ${t.title}`}><Eye size={14} />Pratinjau</button>
                        <button type="button" className="button primary sm" disabled={busyId === t.id} onClick={() => download(t)}><Download size={14} />{busyId === t.id ? 'Mengunduh…' : 'Unduh'}</button>
                        {isSuper && <span className="tpl-adm">
                          <button type="button" className="icon-btn sm" title="Ubah / ganti file" aria-label={`Ubah ${t.title}`} onClick={() => setEdit(t)}><Pencil size={14} /></button>
                          <button type="button" className="icon-btn sm" title={t.active ? 'Nonaktifkan' : 'Aktifkan'} aria-label={`${t.active ? 'Nonaktifkan' : 'Aktifkan'} ${t.title}`} onClick={() => toggleActive(t)}><Power size={14} /></button>
                          <button type="button" className="icon-btn sm danger" title="Hapus" aria-label={`Hapus ${t.title}`} onClick={() => remove(t)}><Trash2 size={14} /></button>
                        </span>}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </details>
        ))}
        {!visible.length && !error && (
          <p className="empty">{loading ? 'Memuat…' : rows.length ? 'Tidak ada template yang cocok.' : isSuper ? 'Belum ada template. Klik “Buat template awal” untuk membuat kerangka 20 jenis surat, atau “Tambah template” untuk mengunggah format Anda.' : 'Belum ada template. Super Admin dapat menambahkannya.'}</p>
        )}
      </section>

      {edit && user && <TemplateForm userId={user.id} groups={sortedGroups} tpl={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={async (msg) => { setEdit(null); notify(msg, 'success'); await load(); }} />}
      {preview && <TemplatePreview tpl={preview} onClose={() => setPreview(null)} onDownload={() => download(preview)} />}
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
        await supabase.storage.from('templates').remove([tpl.file_path]); // versi lama; gagal hapus tidak fatal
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
    <div className="dlg-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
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
        {error && <p className="error">{error}</p>}
        <div className="dlg-actions"><button type="button" className="button ghost" onClick={onClose} disabled={busy}>Batal</button><button className="button primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan'}</button></div>
      </form>
    </div>
  );
}

/** Pratinjau isi template (.docx) di dalam aplikasi: perkiraan tampilan; hasil akhir dilihat di Word. */
function TemplatePreview({ tpl, onClose, onDownload }: { tpl: Tpl; onClose: () => void; onDownload: () => void }) {
  const [html, setHtml] = useState('');
  const [pageW, setPageW] = useState(794);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let off = false; let release: (() => void) | undefined;
    (async () => {
      if (!supabase) return;
      const r = await supabase.storage.from('templates').download(tpl.file_path);
      if (off) return;
      if (r.error || !r.data) { setError(`Gagal memuat template: ${r.error?.message || 'berkas tidak ditemukan'}`); return; }
      try {
        const out = await docxToHtml(await r.data.arrayBuffer());
        if (off) { out.release(); return; }
        release = out.release; setPageW(out.pageWidth); setHtml(out.html);
      } catch (e: any) { if (!off) setError(e?.message || 'Pratinjau tidak dapat dibuat untuk berkas ini. Silakan unduh.'); }
    })();
    return () => { off = true; release?.(); };
  }, [tpl.file_path]);

  useEffect(() => {
    const fit = () => { const w = box.current?.clientWidth || 0; if (w) setZoom(Math.min(1, (w - 24) / pageW)); };
    fit(); window.addEventListener('resize', fit);
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('keydown', k); };
  }, [pageW, html, onClose]);

  return (
    <div className="dlg-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlg tpl-preview" role="dialog" aria-modal="true" aria-labelledby="tpv-title">
        <div className="dlg-head"><h3 id="tpv-title">{tpl.title}</h3><button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={17} /></button></div>
        <div className="tpv-body" ref={box}>
          {!html && !error && <p className="muted tpv-msg">Memuat pratinjau…</p>}
          {error && <p className="notice tpv-msg">{error}</p>}
          {html && <div className="tpv-sheet" style={{ zoom }} dangerouslySetInnerHTML={{ __html: html }} />}
        </div>
        <div className="dlg-actions"><small className="muted tpv-note">Perkiraan tampilan; hasil akhir sesuai di Microsoft Word.</small><button type="button" className="button ghost" onClick={onClose}>Tutup</button><button type="button" className="button primary" onClick={onDownload}><Download size={15} />Unduh .docx</button></div>
      </div>
    </div>
  );
}
