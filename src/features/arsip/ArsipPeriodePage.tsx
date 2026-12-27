import { useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Archive, ArrowLeft, CalendarRange, ChevronRight, Download, FileSpreadsheet, Search, Upload, X } from 'lucide-react';
import GroupIcon from '../../components/GroupIcon';
import ImportArsipDialog from './ImportArsipDialog';
import ImportSignersDialog from '../signers/ImportSignersDialog';
import { peopleForPeriod, roleLabel } from '../../lib/bulkCert';
import { sortByJabatan } from '../../lib/jabatan';
import { Award, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../components/Toast';
import { EmptyBox } from '../../components/StateBlocks';
import DocTable, { statusLabel } from '../documents/DocTable';
import { downloadXlsx, downloadZip, stamp, type Cell } from '../../lib/exporter';
import { docFileName, safeName } from '../../lib/fileName';
import { JENIS_SURAT, jenisLabel, jenisOf } from '../../lib/instansi';
import { parsePeriods, periodOf, type Periode } from '../../lib/periode';
import PeriodeEditor from './PeriodeEditor';
import { Pencil, Plus } from 'lucide-react';
import type { Doc, DocCc, DocGroup, Signer } from '../../types';

type Props = { signers?: Signer[]; docs: Doc[]; groups: DocGroup[]; docCc: DocCc[]; periodsRaw: string; user: any; isSuperAdmin: boolean; canImport?: boolean; reload?: () => void | Promise<void> };
const docDate = (d: Doc) => d.issued_at || (d.created_at || '').slice(0, 10);
const OUT = '__out';
const MAX_ZIP = 60;

/** Arsip surat lintas periode kabinet: telusuri, ekspor Excel, dan unduh ZIP PDF per periode. */
export default function ArsipPeriodePage({ signers = [], docs, groups, docCc, periodsRaw, user, isSuperAdmin, canImport = false, reload }: Props) {
  const [importing, setImporting] = useState(false);
  const [importingPeople, setImportingPeople] = useState(false);
  const { notify } = useToast();
  const periods = useMemo(() => parsePeriods(periodsRaw), [periodsRaw]);
  const [editing, setEditing] = useState<Periode | 'new' | null>(null);
  const [tab, setTab] = useState<string | null>(null); // null = daftar periode; selain itu = folder periode
  const [q, setQ] = useState('');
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
      if (tab !== null && (p || OUT) !== tab) return false;
      if (statusF && d.status !== statusF) return false;
      if (!k) return true;
      return [d.document_number, d.title, d.signer_name || '', d.short_code || ''].join(' ').toLowerCase().includes(k);
    }).map((x) => x.d);
  }, [withP, tab, q, statusF]);

  const locked = useMemo(() => {
    const m = new Map<string, { t: number; a: number }>();
    docCc.forEach((c) => { const x = m.get(c.document_id) || { t: 0, a: 0 }; x.t++; if (c.status === 'approved') x.a++; m.set(c.document_id, x); });
    return (d: Doc) => { const x = m.get(d.id); return d.status === 'verified' && Boolean(x && x.a < x.t); };
  }, [docCc]);

  const gName = (d: Doc) => groups.find((g) => g.id === d.group_id)?.name || '';
  const tabName = tab === OUT ? 'Di luar periode' : tab || 'Semua periode';
  const curPeriod = periods.find((x) => x.name === tab);
  const sections = useMemo(() => {
    const out = groups.map((g) => ({ id: g.id, group: g as DocGroup | null, list: visible.filter((d) => d.group_id === g.id) }));
    const known = new Set(groups.map((g) => g.id));
    const rest = visible.filter((d) => !d.group_id || !known.has(d.group_id));
    if (rest.length) out.push({ id: '__none', group: null, list: rest });
    return out.filter((x) => x.list.length > 0);
  }, [visible, groups]);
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
  const filtersOn = Boolean(q || statusF);
  const total = docs.length || 1;
  const palette = ['#1d4ed8', '#7c3aed', '#059669', '#d97706', '#dc2626', '#0891b2', '#be185d'];
  const cards = [...periods.map((x, i) => ({ key: x.name, name: x.name, range: `${x.start} s.d. ${x.end}`, color: x.color || palette[i % palette.length], period: x as Periode | undefined })), ...((counts.get(OUT) || 0) > 0 || !periods.length ? [{ period: undefined as Periode | undefined, key: OUT, name: 'Di luar periode', range: periods.length ? 'Tanggal surat tidak masuk periode mana pun' : 'Periode belum diatur', color: '#64748b' }] : [])];

  const importBtn = canImport && <button type="button" className="button ghost sm" onClick={() => setImporting(true)}><Upload size={15} />Impor ZIP</button>;
  const people = curPeriod ? sortByJabatan(peopleForPeriod(signers, curPeriod)) : [];
  const ended = curPeriod ? curPeriod.end < new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) : false;
  const peopleDialog = importingPeople && curPeriod && <ImportSignersDialog existing={people} defaultPeriod={curPeriod.name} defaultStatus={ended ? 'archived' : 'active'} title={`Impor pengurus periode ${curPeriod.name}`} onClose={() => setImportingPeople(false)} onDone={async () => { setImportingPeople(false); notify('Pengurus periode diimpor.', 'success'); await reload?.(); }} />;
  const dialog = importing && <ImportArsipDialog groups={groups} periods={periods} docs={docs} userId={user.id} onClose={() => setImporting(false)} onDone={() => { reload?.(); }} />;

  // ===== Daftar periode =====
  if (tab === null) {
    return (
      <section className="panel">
        {dialog}
        <div className="panel-head">
          <div><h3>Arsip Surat Lintas Periode</h3><p>Pilih periode kepengurusan untuk membuka arsip suratnya; periode ditentukan dari tanggal surat.</p></div>
          <div className="head-actions">{isSuperAdmin && <button type="button" className="button primary sm" onClick={() => setEditing('new')}><Plus size={15} />Tambah periode</button>}{importBtn}</div>
        </div>
        {editing && <PeriodeEditor key={editing === 'new' ? 'new' : editing.name} periods={periods} target={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={async () => { await reload?.(); }} />}
        {!periods.length && (
          <p className="notice">Periode kabinet belum diatur, sehingga semua surat berada di "Di luar periode". {isSuperAdmin ? <NavLink to="/pengaturan" className="text-link">Atur periode di Pengaturan →</NavLink> : 'Hubungi Super Admin untuk mengaturnya.'}</p>
        )}
        <div className="per-cards">
          {cards.map((c) => {
            const n = counts.get(c.key) || 0;
            const ok = withP.filter((x) => (x.p || OUT) === c.key && x.d.status === 'verified').length;
            return (
              <div className="per-row" key={c.key}>
              <button type="button" className="per-card" style={{ ['--gc' as string]: c.color }} onClick={() => { setTab(c.key); setQ(''); setStatusF(''); }}>
                <span className={c.period?.logo ? 'per-ico has-logo' : 'per-ico'}>{c.period?.logo ? <img src={c.period.logo} alt="" /> : <CalendarRange size={18} />}</span>
                <span className="per-name"><b>{c.name}</b>{c.period?.jargon && <small className="per-jargon">{c.period.jargon}</small>}<small className="per-range">{c.range}</small>{c.period?.note && <small>{c.period.note}</small>}
                  <small className="per-cover" title={`${n} dari ${docs.length} surat`}><i style={{ width: `${Math.round((n / total) * 100)}%` }} /><span>{ok} terverifikasi</span></small>
                </span>
                <span className="badge">{n}</span>
                <ChevronRight size={18} className="per-go" />
              </button>
              {isSuperAdmin && c.period && <button type="button" className="icon-btn" aria-label={`Ubah ${c.name}`} onClick={() => setEditing(c.period!)}><Pencil size={16} /></button>}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // ===== Folder satu periode =====
  return (
    <section className="panel">
      {dialog}{peopleDialog}
      <div className="panel-head">
        <div>
          <button type="button" className="button ghost sm per-back" onClick={() => setTab(null)}><ArrowLeft size={15} />Semua periode</button>
          <h3>{tabName}</h3>
          <p>{curPeriod ? `${curPeriod.start} s.d. ${curPeriod.end}` : tab === OUT ? 'Surat yang tanggalnya tidak masuk periode mana pun.' : ''}</p>
        </div>
        <div className="head-actions">
          {importBtn}
          <button type="button" className="button ghost sm" disabled={!visible.length} onClick={exportXlsx}><FileSpreadsheet size={15} />Ekspor Excel</button>
          {busy
            ? <button type="button" className="button ghost sm" onClick={() => { cancel.current = true; }}><X size={15} />{busy} Batal</button>
            : <button type="button" className="button primary sm" disabled={!visible.length} onClick={zip}><Archive size={15} />Unduh PDF (ZIP)</button>}
        </div>
      </div>

      {curPeriod && (
        <details className="inst-section" style={{ ['--gc' as string]: curPeriod.color || '#1d4ed8' }}>
          <summary><span className="gchip" style={{ ['--gc' as string]: curPeriod.color || '#1d4ed8' }}><Users size={15} />Pengurus periode ini</span><b className="inst-count">{people.length} orang</b></summary>
          <div className="head-actions" style={{ padding: '8px 4px' }}>
            {canImport && <button type="button" className="button ghost sm" onClick={() => setImportingPeople(true)}><FileSpreadsheet size={15} />Impor pengurus (Excel)</button>}
            {canImport && <NavLink className={`button primary sm ${people.length ? '' : 'disabled'}`} to={`/sertifikat-pengurus?periode=${encodeURIComponent(curPeriod.name)}`} aria-disabled={!people.length}><Award size={15} />Cetak sertifikat pengurus</NavLink>}
          </div>
          {!people.length ? <EmptyBox title="Belum ada pengurus" hint="Impor daftar pengurus periode ini dari Excel (kolom Nama, Jabatan, NIM, Departemen)." /> : (
            <div className="table-wrap"><table><thead><tr><th>Nama</th><th>NIM</th><th>Jabatan</th><th>Status</th></tr></thead>
              <tbody>{people.map((s) => <tr key={s.id}><td>{s.full_name}</td><td>{s.student_id || '—'}</td><td>{roleLabel(s.position, s.department)}</td><td>{s.status === 'archived' ? 'Diarsipkan' : 'Aktif'}</td></tr>)}</tbody></table></div>
          )}
        </details>
      )}

      <div className="stats arsip-stats">
        <div className="stat"><span>Surat</span><strong>{visible.length}</strong></div>
        <div className="stat"><span>Terverifikasi</span><strong>{verified}</strong></div>
        <div className="stat"><span>Menunggu TTE</span><strong>{pending}</strong></div>
      </div>

      <div className="tpl-toolbar">
        <div className="searchbox"><Search size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nomor, perihal, atau penandatangan…" aria-label="Cari surat" />{q && <button type="button" className="icon-btn" aria-label="Hapus pencarian" onClick={() => setQ('')}><X size={15} /></button>}</div>
        <label className="tpl-type-sel"><span className="sr-only">Status</span>
          <select value={statusF} onChange={(e) => setStatusF(e.target.value)} aria-label="Status"><option value="">Semua status</option>{Object.entries(statusLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        {filtersOn && <button type="button" className="button ghost sm" onClick={() => { setQ(''); setStatusF(''); }}>Reset</button>}
      </div>

      {!sections.length && <EmptyBox title="Tidak ada surat" hint={filtersOn ? 'Ubah pencarian atau filter.' : 'Belum ada surat pada periode ini.'} />}
      <div className="inst-sections">
        {sections.map((sec) => (
          <details className="inst-section" key={`${sec.id}-${filtersOn}`} open={filtersOn || sections.length === 1 || undefined} style={{ ['--gc' as string]: sec.group?.color || '#64748B' }}>
            <summary>
              {sec.group
                ? <span className="gchip" style={{ ['--gc' as string]: sec.group.color }}><GroupIcon group={sec.group} />{sec.group.name}</span>
                : <span className="gchip" style={{ ['--gc' as string]: '#64748B' }}><GroupIcon />Belum ada badan/departemen</span>}
              {sec.group?.code && <small className="mono code-sm">{sec.group.code}</small>}
              <b className="inst-count">{sec.list.length} surat</b>
            </summary>
            <div className="jenis-sections">
              {[...JENIS_SURAT.map((j) => ({ code: j.code as string, label: `${j.code} · ${j.name} (${j.abbr})` })), { code: '', label: 'Tanpa jenis surat' }]
                .map((j) => ({ ...j, list: sec.list.filter((d) => (jenisOf(d.letter_type)?.code || '') === j.code) }))
                .filter((j) => j.list.length > 0)
                .map((j) => (
                  <details className="jenis-section" key={`${sec.id}-${j.code || 'none'}-${filtersOn}`} open={filtersOn || undefined}>
                    <summary><span className="jenis-tag">{j.label}</span><b className="inst-count">{j.list.length} surat</b></summary>
                    <DocTable docs={j.list}
                      actions={(d) => d.file_path ? <button type="button" className="button ghost sm" disabled={locked(d)} title={locked(d) ? 'Menunggu ACC tembusan' : 'Buka PDF'} onClick={() => openFile(d)}><Download size={14} />PDF</button> : null} />
                  </details>
                ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
