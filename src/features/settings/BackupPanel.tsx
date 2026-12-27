import { useMemo, useState } from 'react';
import { Download, DatabaseBackup } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { fetchAll } from '../../lib/fetchAll';
import { makeZip, type ZipEntry } from '../../lib/zip';
import { parsePeriods } from '../../lib/periode';
import { BACKUP_TABLES, backupName, docInRange, filePaths, inRange, zipSafe, type Range } from '../../lib/backup';
import { ErrorNote, ResultNote } from '../../components/StateBlocks';
import type { AppSettings } from '../../types';

const enc = new TextEncoder();
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // WIB

/** Cadangan menyeluruh: seluruh tabel (JSON) + berkas PDF, dalam satu ZIP untuk serah terima periode. Hanya membaca data. */
export default function BackupPanel({ settings }: { settings: AppSettings }) {
  const periods = useMemo(() => parsePeriods(settings.periods), [settings.periods]);
  const [scope, setScope] = useState('');
  const [files, setFiles] = useState(true);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  async function run() {
    if (!supabase) return;
    setErr(''); setOk('');
    const p = periods.find((x) => x.name === scope);
    const range: Range = p ? { from: p.start, to: p.end } : null;
    const sb = supabase;
    const entries: ZipEntry[] = [];
    const skipped: string[] = [];
    const counts: string[] = [];
    try {
      let docIds: Set<string> | null = null;
      let docRows: any[] = [], incRows: any[] = [];
      for (const t of BACKUP_TABLES) {
        setBusy(`Mengambil ${t.label}…`);
        const r = await fetchAll(() => sb.from(t.table).select(t.select || '*').order(t.table === 'app_settings' ? 'key' : 'id'));
        if (r.error) { skipped.push(`${t.table} (${r.error.message})`); continue; }
        let rows = r.data || [];
        if (range) {
          if (t.table === 'documents') rows = rows.filter((d) => docInRange(d, range));
          else if (t.scope === 'range') rows = rows.filter((x) => inRange(x[t.dateCol!], range));
          else if (t.scope === 'byDoc' && docIds) rows = rows.filter((x) => docIds!.has(x.document_id));
        }
        if (t.table === 'documents') { docRows = rows; docIds = new Set(rows.map((d) => d.id)); }
        if (t.table === 'incoming_letters') incRows = rows;
        entries.push({ name: `data/${t.table}.json`, data: enc.encode(JSON.stringify(rows, null, 1)) });
        counts.push(`${t.label}: ${rows.length}`);
      }
      let fileCount = 0, fileFail = 0;
      if (files) {
        const list = filePaths(docRows, incRows);
        for (let i = 0; i < list.length; i++) {
          setBusy(`Mengunduh berkas ${i + 1} dari ${list.length}…`);
          const f = list[i];
          const r = await sb.storage.from(f.bucket).download(f.path);
          if (r.error || !r.data) { fileFail++; continue; }
          entries.push({ name: `berkas/${zipSafe(f.path)}`, data: new Uint8Array(await r.data.arrayBuffer()) });
          fileCount++;
        }
      }
      const info = [
        'CADANGAN DATA — SISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG',
        `Dibuat: ${new Date().toISOString()}`,
        `Cakupan: ${p ? `Periode ${p.name} (${p.start} s.d. ${p.end})` : 'Semua periode'}`,
        '', ...counts, `Berkas PDF: ${files ? `${fileCount} terunduh${fileFail ? `, ${fileFail} gagal` : ''}` : 'tidak disertakan'}`,
        ...(skipped.length ? ['', 'Tabel dilewati: ' + skipped.join('; ')] : []),
        '', 'Folder data/ berisi JSON per tabel; folder berkas/ berisi PDF menurut jalurnya di penyimpanan.',
        'Cadangan ini bersifat baca-saja; memulihkan ke database dilakukan manual oleh pengelola.',
      ].join('\n');
      entries.unshift({ name: 'BACA-SAYA.txt', data: enc.encode(info) });
      setBusy('Menyusun ZIP…');
      const zip = makeZip(entries);
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }));
      const a = document.createElement('a'); a.href = url; a.download = backupName(p?.name || '', today()); a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setOk(`Cadangan selesai: ${counts.length} tabel${files ? `, ${fileCount} berkas` : ''}${fileFail ? ` (${fileFail} berkas gagal diunduh)` : ''}${skipped.length ? `. Dilewati: ${skipped.length} tabel` : ''}.`);
    } catch (e: any) { setErr(e?.message || 'Cadangan gagal.'); }
    setBusy('');
  }

  return (
    <section className="panel">
      <div className="panel-head"><div><h3><DatabaseBackup size={18} style={{ verticalAlign: '-3px' }} /> Cadangan data</h3><p>Unduh seluruh data (database + berkas PDF) dalam satu ZIP, misalnya untuk serah terima periode.</p></div></div>
      <div className="size-grid">
        <label className="field">Cakupan<select value={scope} disabled={Boolean(busy)} onChange={(e) => setScope(e.target.value)}>
          <option value="">Semua periode</option>{periods.map((p) => <option key={p.name} value={p.name}>Periode {p.name}</option>)}
        </select></label>
        <label className="field check"><input type="checkbox" checked={files} disabled={Boolean(busy)} onChange={(e) => setFiles(e.target.checked)} /> Sertakan berkas PDF</label>
      </div>
      <p className="muted small">Tabel pengaturan, pengurus, dan template selalu lengkap; dokumen, surat masuk, dan riwayat disaring menurut periode. Berkas dimuat ke memori peramban, jadi untuk data besar pilih satu periode atau matikan berkas. Kata sandi akun tidak pernah ikut.</p>
      <button type="button" className="button primary" disabled={Boolean(busy)} onClick={run}><Download size={16} />{busy || 'Unduh cadangan'}</button>
      {err && <ErrorNote>{err}</ErrorNote>}
      {ok && <ResultNote kind="ok">{ok}</ResultNote>}
    </section>
  );
}
