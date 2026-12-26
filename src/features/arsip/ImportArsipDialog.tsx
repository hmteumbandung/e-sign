import { useMemo, useRef, useState } from 'react';
import { FileArchive, Upload, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { extractZipEntry, readZipEntries } from '../../lib/zipRead';
import { hashFile } from '../documents/DocTable';
import { ErrorNote, ResultNote } from '../../components/StateBlocks';
import { periodOf, type Periode } from '../../lib/periode';
import type { Doc, DocGroup } from '../../types';
import Portal from '../../components/Portal';

type Row = { key: string; name: string; data: Uint8Array; number: string; title: string; date: string; groupId: string; on: boolean; err: string; state: '' | 'ok' | 'fail' | 'dup' };
type Props = { groups: DocGroup[]; periods: Periode[]; docs: Doc[]; userId: string; onClose: () => void; onDone: () => void };

const MAX_FILES = 100;
const MAX_MB = 10;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const isPdf = (b: Uint8Array) => b.length > 5 && String.fromCharCode(...b.slice(0, 5)) === '%PDF-';
/** "No Surat - Perihal.pdf" (format ekspor aplikasi) -> {number,title}; selain itu seluruh nama menjadi perihal. */
function splitName(base: string) {
  const m = base.match(/^(.+?)\s+-\s+(.+)$/);
  return m && /\d/.test(m[1]) ? { number: m[1].trim(), title: m[2].trim() } : { number: '', title: base.trim() };
}

/** Impor ZIP berisi PDF lama (mis. hasil "Unduh PDF (ZIP)") ke arsip, dengan periode dan badan/departemen. */
export default function ImportArsipDialog({ groups, periods, docs, userId, onClose, onDone }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [period, setPeriod] = useState('');
  const [group, setGroup] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const existing = useMemo(() => new Set(docs.map((d) => d.document_number.trim().toLowerCase())), [docs]);
  const today = new Date().toISOString().slice(0, 10);

  async function pick(f: File | null) {
    setMsg(null); setRows([]);
    if (!f) return;
    if (!/\.zip$/i.test(f.name)) { setMsg({ kind: 'error', text: 'Pilih berkas berformat .zip.' }); return; }
    setBusy('Membaca ZIP…');
    try {
      const buf = await f.arrayBuffer();
      const list = readZipEntries(buf).filter((e) => /\.pdf$/i.test(e.name) && !/(^|\/)(__MACOSX|\.)/.test(e.name));
      if (!list.length) { setMsg({ kind: 'error', text: 'Tidak ada berkas PDF di dalam ZIP.' }); setBusy(''); return; }
      if (list.length > MAX_FILES) { setMsg({ kind: 'error', text: `Maksimal ${MAX_FILES} PDF per impor (ada ${list.length}). Pecah ZIP-nya.` }); setBusy(''); return; }
      const out: Row[] = [];
      for (const e of list) {
        const parts = e.name.split('/').filter(Boolean);
        const base = parts[parts.length - 1].replace(/\.pdf$/i, '');
        const folders = parts.slice(0, -1);
        const data = await extractZipEntry(buf, e);
        const per = periods.find((p) => folders.some((x) => norm(x) === norm(p.name)));
        const grp = groups.find((g) => folders.some((x) => norm(x) === norm(g.name)));
        const { number, title } = splitName(base);
        let err = '';
        if (!isPdf(data)) err = 'Isi bukan PDF yang valid.';
        else if (data.length > MAX_MB * 1024 * 1024) err = `Lebih dari ${MAX_MB} MB.`;
        out.push({ key: e.name, name: e.name, data, number, title, date: per ? per.start : '', groupId: grp?.id || '', on: !err, err, state: '' });
      }
      setRows(out);
    } catch (e: any) { setMsg({ kind: 'error', text: e?.message || 'Gagal membaca ZIP.' }); }
    setBusy('');
  }

  const patch = (key: string, p: Partial<Row>) => setRows((l) => l.map((r) => (r.key === key ? { ...r, ...p } : r)));
  function applyAll() {
    const per = periods.find((p) => p.name === period);
    setRows((l) => l.map((r) => ({ ...r, ...(per ? { date: per.start } : {}), ...(group ? { groupId: group } : {}) })));
  }

  const problem = (r: Row) => {
    if (r.err) return r.err;
    if (!r.number.trim()) return 'Nomor surat wajib diisi.';
    if (r.title.trim().length < 3) return 'Perihal minimal 3 karakter.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return 'Tanggal surat wajib diisi.';
    if (r.date > today) return 'Tanggal di masa depan.';
    if (groups.length && !r.groupId) return 'Pilih badan/departemen.';
    if (existing.has(r.number.trim().toLowerCase())) return 'Nomor sudah ada di arsip.';
    return '';
  };
  const dupInBatch = useMemo(() => {
    const seen = new Map<string, number>();
    rows.filter((r) => r.on).forEach((r) => seen.set(r.number.trim().toLowerCase(), (seen.get(r.number.trim().toLowerCase()) || 0) + 1));
    return (r: Row) => (seen.get(r.number.trim().toLowerCase()) || 0) > 1;
  }, [rows]);
  const ready = rows.filter((r) => r.on && r.state !== 'ok' && !problem(r) && !dupInBatch(r));

  async function run() {
    if (!supabase || !ready.length) return;
    let ok = 0, fail = 0;
    for (let i = 0; i < ready.length; i++) {
      const r = ready[i];
      setBusy(`Mengimpor ${i + 1}/${ready.length}…`);
      const vid = crypto.randomUUID();
      const path = `${vid}-arsip.pdf`;
      try {
        const file = new File([r.data as BlobPart], `${vid}.pdf`, { type: 'application/pdf' });
        const sha = await hashFile(file);
        const up = await supabase.storage.from('documents').upload(path, file, { contentType: 'application/pdf', upsert: false });
        if (up.error) throw up.error;
        const ins = await supabase.from('documents').insert({
          document_number: r.number.trim(), title: r.title.trim(), status: 'archived', issued_at: r.date, verification_id: vid,
          sha256: sha, file_path: path, created_by: userId, ...(r.groupId ? { group_id: r.groupId } : {}),
        }).select('id').single();
        if (ins.error) { await supabase.storage.from('documents').remove([path]); throw ins.error; }
        ok++; patch(r.key, { state: 'ok', err: '' });
      } catch (e: any) { fail++; patch(r.key, { state: 'fail', err: e?.message || 'Gagal' }); }
    }
    setBusy('');
    setMsg({ kind: fail ? 'error' : 'ok', text: `${ok} PDF diimpor sebagai arsip${fail ? `, ${fail} gagal (lihat keterangan di tabel)` : ''}.` });
    if (ok) onDone();
  }

  return (
    <Portal><div className="dlg-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="dlg wide imp-arsip" role="dialog" aria-modal="true" aria-labelledby="ia-t">
        <div className="dlg-head"><h3 id="ia-t">Impor ZIP PDF ke arsip</h3><button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose} disabled={Boolean(busy)}><X size={17} /></button></div>
        <p className="muted small">Pilih ZIP berisi PDF surat lama, mis. hasil <b>Unduh PDF (ZIP)</b> (folder <span className="mono">Periode/Badan</span>, nama <span className="mono">Nomor - Perihal.pdf</span> dikenali otomatis). Surat disimpan berstatus <b>Diarsipkan</b>; periodenya mengikuti tanggal surat.</p>
        <label className="uf-file imp-pick"><FileArchive size={22} /><span>{rows.length ? `${rows.length} PDF terbaca` : 'Pilih berkas .zip'}</span>
          <input ref={fileRef} type="file" accept=".zip,application/zip" onChange={(e) => pick(e.target.files?.[0] || null)} disabled={Boolean(busy)} /></label>

        {rows.length > 0 && (
          <>
            <div className="imp-bulk">
              <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Periode untuk semua"><option value="">Periode (semua)…</option>{periods.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</select>
              <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Badan/departemen untuk semua"><option value="">Badan/departemen (semua)…</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
              <button type="button" className="button ghost sm" onClick={applyAll} disabled={!period && !group}>Terapkan ke semua</button>
            </div>
            <p className="muted small">Periode dipilih → tanggal surat diisi awal periode; ubah per baris bila perlu.</p>
            <div className="table-wrap imp-wrap">
              <table className="imp-table">
                <thead><tr><th></th><th>Berkas</th><th>Nomor surat</th><th>Perihal</th><th>Tanggal</th><th>Periode</th><th>Badan/Dept.</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const pr = r.state === 'ok' ? 'Terimpor' : problem(r) || (dupInBatch(r) && r.on ? 'Nomor ganda di ZIP.' : '');
                    return (
                      <tr key={r.key} className={r.state === 'ok' ? 'row-skip' : pr && r.on ? 'row-bad' : ''}>
                        <td><input type="checkbox" aria-label={`Impor ${r.name}`} checked={r.on} disabled={r.state === 'ok' || Boolean(busy)} onChange={(e) => patch(r.key, { on: e.target.checked })} /></td>
                        <td className="imp-name" title={r.name}>{r.name.split('/').pop()}</td>
                        <td><input value={r.number} onChange={(e) => patch(r.key, { number: e.target.value })} disabled={r.state === 'ok'} aria-label="Nomor surat" /></td>
                        <td><input value={r.title} onChange={(e) => patch(r.key, { title: e.target.value })} disabled={r.state === 'ok'} aria-label="Perihal" /></td>
                        <td><input type="date" value={r.date} max={today} onChange={(e) => patch(r.key, { date: e.target.value })} disabled={r.state === 'ok'} aria-label="Tanggal surat" /></td>
                        <td>{r.date ? periodOf(r.date, periods) || 'Di luar periode' : '—'}</td>
                        <td><select value={r.groupId} onChange={(e) => patch(r.key, { groupId: e.target.value })} disabled={r.state === 'ok'} aria-label="Badan/departemen"><option value="">—</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></td>
                        <td className="imp-st">{r.state === 'ok' ? <span className="status good">{pr}</span> : r.on ? (pr ? <span className="status bad">{pr}</span> : <span className="status pending">Siap</span>) : <span className="muted">Dilewati</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        {msg && (msg.kind === 'error' ? <ErrorNote>{msg.text}</ErrorNote> : <ResultNote kind="ok">{msg.text}</ResultNote>)}
        <div className="dlg-actions">
          <button type="button" className="button ghost" onClick={onClose} disabled={Boolean(busy)}>Tutup</button>
          <button type="button" className="button primary" onClick={run} disabled={Boolean(busy) || !ready.length}><Upload size={15} />{busy || `Impor ${ready.length} PDF`}</button>
        </div>
      </div>
    </div></Portal>
  );
}
