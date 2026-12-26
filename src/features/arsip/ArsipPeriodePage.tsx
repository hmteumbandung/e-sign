import { useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Archive, Download, FileSpreadsheet, Search, Upload, X } from 'lucide-react';
import ImportArsipDialog from './ImportArsipDialog';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../components/Toast';
import { EmptyBox } from '../../components/StateBlocks';
import DocTable, { statusLabel } from '../documents/DocTable';
import { downloadXlsx, downloadZip, stamp, type Cell } from '../../lib/exporter';
import { docFileName, safeName } from '../../lib/fileName';
import { jenisLabel } from '../../lib/instansi';
import { parsePeriods, periodOf } from '../../lib/periode';
import type { Doc, DocCc, DocGroup } from '../../types';

type Props = { docs: Doc[]; groups: DocGroup[]; docCc: DocCc[]; periodsRaw: string; user: any; isSuperAdmin: boolean; canImport?: boolean; reload?: () => void | Promise<void> };
const docDate = (d: Doc) => d.issued_at || (d.created_at || '').slice(0, 10);
const OUT = '__out';
const MAX_ZIP = 60;

/** Arsip surat lintas periode kabinet: telusuri, ekspor Excel, dan unduh ZIP PDF per periode. */
export default function ArsipPeriodePage({ docs, groups, docCc, periodsRaw, user, isSuperAdmin, canImport = false, reload }: Props) {
  const [importing, setImporting] = useState(false);
  const { notify } = useToast();
  const periods = useMemo(() => parsePeriods(periodsRaw), [periodsRaw]);
  const [tab, setTab] = useState('');
  const [q, setQ] = useState('');
  const [groupF, setGroupF] = useState('');
  const [statusF, setStatusF] = useState('');
  const [busy, setBusy] = useState('');
  const cancel = useRef(false);

  const withP = useMemo(() => docs.map((d) => ({ d, p: periodOf(docDate(d), periods) })), [docs, periods]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    withP.forEach(({ p }) => m.set(p || OUT, (m.get(p || OUT) || 0) + 1));
    return m;
  }, [withP]);

  const visible = useMemo(() => {
    const k = q.trim().toLowerCase();
    return withP.filter(({ d, p }) => {
      if (tab && (p || OUT) !== tab) return false;
      if (groupF && d.group_id !== groupF) return false;
      if (statusF && d.status !== statusF) return false;
      if (!k) return true;
      return [d.document_number, d.title, d.signer_name || '', d.short_code || ''].join(' ').toLowerCase().includes(k);
    }).map((x) => x.d);
  }, [withP, tab, q, groupF, statusF]);

  const locked = useMemo(() => {
    const m = new Map<string, { t: number; a: number }>();
    docCc.forEach((c) => { const x = m.get(c.document_id) || { t: 0, a: 0 }; x.t++; if (c.status === 'approved') x.a++; m.set(c.document_id, x); });
    return (d: Doc) => { const x = m.get(d.id); return d.status === 'verified' && Boolean(x && x.a < x.t); };
  }, [docCc]);

  const gName = (d: Doc) => groups.find((g) => g.id === d.group_id)?.name || '';
  const tabName = tab === OUT ? 'Di luar periode' : tab || 'Semua periode';
  const verified = visible.filter((d) => d.status === 'verified').length;
  const pending = visible.filter((d) => d.status === 'pending').length;

  function exportXlsx() {
    const head = ['Periode', 'Nomor surat', 'Perihal', 'Badan/Departemen', 'Jenis surat', 'Penandatangan', 'Status', 'Tanggal surat'];
    const rows: Cell[][] = [head, ...visible.map((d) => [periodOf(docDate(d), periods) || 'Di luar periode', d.document_number, d.title, gName(d), jenisLabel(d.letter_type), d.signer_name || '', statusLabel[d.status] || d.status, docDate(d)])];
    downloadXlsx(`arsip-${safeName(tabName)}-${stamp()}.xlsx`, [{ name: 'Arsip', rows }]);
  }

  async function openFile(d: Doc) {
    if (!supabase || !d.file_path) return;
    if (locked(d)) { notify('Dokumen belum dapat diunduh: menunggu ACC tembusan.'); return; }
    const r = await supabase.storage.from('documents').createSignedUrl(d.file_path, 120);
    if (r.error) { notify(r.error.message, 'error'); return; }
    window.open(r.data.signedUrl, '_blank', 'noopener');
  }

  async function zip() {
    if (!supabase) return;
    const withFile = visible.filter((d) => d.file_path);
    const list = withFile.filter((d) => !locked(d));
    if (!list.length) { notify(withFile.length ? 'Surat masih menunggu ACC tembusan, belum dapat diunduh.' : 'Tidak ada surat ber-PDF pada daftar ini.', 'warn'); return; }
    if (list.length > MAX_ZIP) { notify(`Maksimal ${MAX_ZIP} PDF sekali unduh (ada ${list.length}). Persempit dengan filter badan/departemen atau status.`, 'warn'); return; }
    cancel.current = false;
    const entries: { name: string; data: Uint8Array }[] = [];
    const used = new Set<string>();
    try {
      for (let i = 0; i < list.length; i++) {
        setBusy(`Mengunduh ${i + 1}/${list.length}…`);
        if (cancel.current) { notify('Unduhan dibatalkan.', 'info'); return; }
        const d = list[i];
        const r = await supabase.storage.from('documents').download(d.file_path!);
        if (r.error || !r.data) throw new Error(`${d.document_number}: ${r.error?.message || 'gagal'}`);
        const per = safeName(periodOf(docDate(d), periods) || 'Di luar periode');
        const grp = safeName(gName(d) || 'Tanpa badan');
        let name = `${per}/${grp}/${docFileName(d.title, d.document_number).replace(/\.pdf$/, '')}`;
        while (used.has(name.toLowerCase())) name += ' - 2';
        used.add(name.toLowerCase());
        entries.push({ name: `${name}.pdf`, data: new Uint8Array(await r.data.arrayBuffer()) });
      }
      downloadZip(`arsip-${safeName(tabName)}-${stamp()}.zip`, entries);
      notify(`${list.length} PDF diunduh${list.length < withFile.length ? `, ${withFile.length - list.length} dilewati (menunggu ACC tembusan)` : ''}.`, 'success');
    } catch (e: any) { notify(e?.message || 'Gagal mengunduh.', 'error'); } finally { setBusy(''); }
  }

  if (!user) return <section className="panel"><EmptyBox title="Perlu login" hint="Arsip surat tersedia untuk pengguna yang sudah login." /></section>;
  const filtersOn = Boolean(q || groupF || statusF);

  return (
    <section className="panel">
      {importing && <ImportArsipDialog groups={groups} periods={periods} docs={docs} userId={user.id} onClose={() => setImporting(false)} onDone={() => { reload?.(); }} />}
      <div className="panel-head">
        <div><h3>Arsip Surat Lintas Periode</h3><p>Telusuri surat dari seluruh periode kepengurusan; periode ditentukan dari tanggal surat.</p></div>
        <div className="head-actions">
          {canImport && <button type="button" className="button ghost sm" onClick={() => setImporting(true)}><Upload size={15} />Impor ZIP</button>}
          <button type="button" className="button ghost sm" disabled={!visible.length} onClick={exportXlsx}><FileSpreadsheet size={15} />Ekspor Excel</button>
          {busy
            ? <button type="button" className="button ghost sm" onClick={() => { cancel.current = true; }}><X size={15} />{busy} Batal</button>
            : <button type="button" className="button primary sm" disabled={!visible.length} onClick={zip}><Archive size={15} />Unduh PDF (ZIP)</button>}
        </div>
      </div>

      {!periods.length && (
        <p className="notice">Periode kabinet belum diatur, sehingga semua surat berada di "Di luar periode". {isSuperAdmin ? <NavLink to="/pengaturan" className="text-link">Atur periode di Pengaturan →</NavLink> : 'Hubungi Super Admin untuk mengaturnya.'}</p>
      )}

      <div className="gbar" role="tablist" aria-label="Periode">
        <button type="button" role="tab" aria-selected={!tab} className={`gtab ${!tab ? 'on' : ''}`} onClick={() => setTab('')}>Semua <b>{docs.length}</b></button>
        {periods.map((p) => (
          <button type="button" role="tab" key={p.name} aria-selected={tab === p.name} className={`gtab ${tab === p.name ? 'on' : ''}`} onClick={() => setTab(p.name)}>{p.name} <b>{counts.get(p.name) || 0}</b></button>
        ))}
        {periods.length > 0 && (counts.get(OUT) || 0) > 0 && <button type="button" role="tab" aria-selected={tab === OUT} className={`gtab ${tab === OUT ? 'on' : ''}`} onClick={() => setTab(OUT)}>Di luar periode <b>{counts.get(OUT)}</b></button>}
      </div>

      <div className="stats arsip-stats">
        <div className="stat"><span>Surat ({tabName})</span><strong>{visible.length}</strong></div>
        <div className="stat"><span>Terverifikasi</span><strong>{verified}</strong></div>
        <div className="stat"><span>Menunggu TTE</span><strong>{pending}</strong></div>
      </div>

      <div className="tpl-toolbar">
        <div className="searchbox"><Search size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nomor, perihal, atau penandatangan…" aria-label="Cari surat" />{q && <button type="button" className="icon-btn" aria-label="Hapus pencarian" onClick={() => setQ('')}><X size={15} /></button>}</div>
        <label className="tpl-type-sel"><span className="sr-only">Badan/departemen</span>
          <select value={groupF} onChange={(e) => setGroupF(e.target.value)} aria-label="Badan/departemen"><option value="">Semua badan/departemen</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        </label>
        <label className="tpl-type-sel"><span className="sr-only">Status</span>
          <select value={statusF} onChange={(e) => setStatusF(e.target.value)} aria-label="Status"><option value="">Semua status</option>{Object.entries(statusLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        {filtersOn && <button type="button" className="button ghost sm" onClick={() => { setQ(''); setGroupF(''); setStatusF(''); }}>Reset</button>}
      </div>

      <DocTable docs={visible} groups={groups} emptyText="Tidak ada surat pada periode atau filter ini."
        actions={(d) => d.file_path ? <button type="button" className="button ghost sm" disabled={locked(d)} title={locked(d) ? 'Menunggu ACC tembusan' : 'Buka PDF'} onClick={() => openFile(d)}><Download size={14} />PDF</button> : null} />
    </section>
  );
}
