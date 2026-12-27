import { useEffect, useMemo, useRef, useState } from 'react';
import { useUrlQuery } from '../../lib/useUrlQuery';
import GroupIcon from '../../components/GroupIcon';
import { X, ChevronDown, Archive, Building2, Eye, FileSpreadsheet, FileText, FileUp, FolderCog, Hash, PenLine, Tag, Type, FolderInput, List, Lock, MessageCircle, Search, Trash2, UploadCloud } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useToast } from '../../components/Toast';
import { docFileName } from '../../lib/fileName';
import SignerWhatsApp from '../../components/SignerWhatsApp';
import { signLink, signMessage, waLink, waValid } from '../../lib/appUrl';
import { useConfirm } from '../../components/useConfirm';
import DocTable, { GroupChip, hashFile, statusLabel } from './DocTable';
import EditDocumentPanel, { EDITABLE_STATUSES } from './EditDocumentPanel';
import DocumentDetail from './DocumentDetail';
import GroupManager from './GroupManager';
import SignerListEditor, { type SignMode } from './SignerListEditor';
import { INSTANSI, JENIS_SURAT, groupShort, inkOn, jenisLabel, jenisOf } from '../../lib/instansi';
import { defaultPlan, fetchDocNumber, type NumberPlan } from '../../lib/numberPlan';
import NumberPlanner from './NumberPlanner';
import { downloadCsv, downloadXlsx, downloadZip, stamp, type Cell } from '../../lib/exporter';
import type { AppSettings, CcRecipient, Doc, DocCc, DocGroup, DocSigner, Signer } from '../../types';
import { ResultNote } from '../../components/StateBlocks';
import type { DocScope } from '../../lib/jabatan';
import { parsePeriods, periodOf } from '../../lib/periode';

type Props = {
  docs: Doc[];
  steps: DocSigner[];
  signers: Signer[];
  groups: DocGroup[];
  /** false bila tabel document_groups belum ada di database */
  groupsReady: boolean;
  settings: AppSettings;
  reload: () => void | Promise<void>;
  /** akun yang boleh mengelola dokumen (admin / sekretaris aktif); null bila tidak */
  user: any;
  isAdmin?: boolean;
  /** Admin atau sekretaris aktif: boleh hapus permanen surat (dijaga juga di database). */
  canPurge?: boolean;
  /** Batas Sekretaris Departemen: hanya mengelola dokumen di folder departemennya. */
  scope?: DocScope;
  /** hanya Super Admin yang mengelola daftar badan/departemen */
  isSuperAdmin?: boolean;
  docCc?: DocCc[];
  ccRecipients?: CcRecipient[];
};

type Filter = 'all' | 'none' | string;
const dayMs = 86400000;
const docDate = (d: Doc) => d.issued_at || (d.created_at || '').slice(0, 10);
const fmtDT = (s?: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : '');

export default function DocumentsPage({ docs, steps, signers, groups, groupsReady, settings, reload, user, isAdmin = false, canPurge = isAdmin, scope, isSuperAdmin = false, docCc = [], ccRecipients = [] }: Props) {
  const [number, setNumber] = useState('');
  const [numTouched, setNumTouched] = useState(false);
  const [plan, setPlan] = useState<NumberPlan>(defaultPlan);
  const autoNum = useRef('');
  const [title, setTitle] = useState('');
  const [ownerIds, setOwnerIds] = useState<string[]>(['']);
  const [mode, setMode] = useState<SignMode>('sequential');
  const [upGroup, setUpGroup] = useState('');
  const [upType, setUpType] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoWa, setAutoWa] = useState(settings?.wa_auto.request ?? true);
  useEffect(() => { setAutoWa(settings?.wa_auto.request ?? true); }, [settings?.wa_auto.request]);
  const [signNotify, setSignNotify] = useState<{ number: string; title: string; mode: SignMode; items: DocSigner[]; docId: string; group: string } | null>(null);
  const [upMsg, setUpMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [editing, setEditing] = useState<Doc | null>(null);
  const [detail, setDetail] = useState<Doc | null>(null);

  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  useUrlQuery(setQ);
  const [statusF, setStatusF] = useState('');
  const [signerF, setSignerF] = useState('');
  const [typeF, setTypeF] = useState('');
  const [periodF, setPeriodF] = useState('');
  const periods = useMemo(() => parsePeriods(settings?.periods), [settings?.periods]);
  const periodName = (d: Doc) => periodOf(docDate(d), periods);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [manageGroups, setManageGroups] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkGroup, setBulkGroup] = useState('');
  const { notify } = useToast();
  const { ask, dialog: confirmDialog } = useConfirm();
  const setBulkMsg = (t: string) => { if (t) notify(t); };
  const cancelZip = useRef(false);
  const [zipPct, setZipPct] = useState(0);
  const [zipBusy, setZipBusy] = useState('');
  const [onlyVerified, setOnlyVerified] = useState(true);
  const [purging, setPurging] = useState<Doc | null>(null);
  const [view, setView] = useState<'grouped' | 'list'>('grouped');
  const [bulkType, setBulkType] = useState('');
  const [seedBusy, setSeedBusy] = useState(false);
  const [seedMsg, setSeedMsg] = useState('');

  const canManage = Boolean(user);
  const scoped = Boolean(scope?.scoped);
  /** Boleh mengelola (edit/hapus/pindah) dokumen ini? Sekdep hanya untuk folder departemennya. */
  const own = (d: { group_id?: string | null }) => !scoped || (scope!.groupId !== null && d.group_id === scope!.groupId);
  const uploadGroups = scoped ? groups.filter((g) => g.id === scope!.groupId) : groups;
  useEffect(() => { if (scoped && scope!.groupId) setUpGroup(scope!.groupId); }, [scoped, scope?.groupId]); // eslint-disable-line react-hooks/exhaustive-deps
  /** progres ACC tembusan per dokumen; dokumen terverifikasi dengan tembusan belum ACC = terkunci (tidak bisa diunduh) */
  const ccOf = useMemo(() => {
    const m = new Map<string, { total: number; approved: number }>();
    for (const c of docCc) { const x = m.get(c.document_id) || { total: 0, approved: 0 }; x.total++; if (c.status === 'approved') x.approved++; m.set(c.document_id, x); }
    return m;
  }, [docCc]);
  const isLocked = (d: Doc) => { const x = ccOf.get(d.id); return d.status === 'verified' && Boolean(x && x.approved < x.total); };
  const owners = signers;
  const activeOwners = useMemo(() => signers.filter((s) => (s.status ?? 'active') === 'active'), [signers]);

  const stepsOf = useMemo(() => {
    const m = new Map<string, DocSigner[]>();
    for (const s of steps) { const l = m.get(s.document_id) || []; l.push(s); m.set(s.document_id, l); }
    m.forEach((l) => l.sort((a, b) => a.step - b.step));
    return m;
  }, [steps]);
  const signerNames = useMemo(() => [...new Set(steps.map((s) => s.signer_name))].sort(), [steps]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    let none = 0;
    for (const d of docs) { if (d.group_id && groups.some((g) => g.id === d.group_id)) m.set(d.group_id, (m.get(d.group_id) || 0) + 1); else none++; }
    return { m, none };
  }, [docs, groups]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return docs.filter((d) => {
      if (filter === 'none' && d.group_id && groups.some((g) => g.id === d.group_id)) return false;
      if (filter !== 'all' && filter !== 'none' && d.group_id !== filter) return false;
      if (statusF && d.status !== statusF) return false;
      if (typeF && d.letter_type !== typeF) return false;
      if (periodF && periodName(d) !== (periodF === '__out' ? '' : periodF)) return false;
      if (signerF && !(stepsOf.get(d.id) || []).some((s) => s.signer_name === signerF) && d.signer_name !== signerF) return false;
      const dd = docDate(d);
      if (from && dd < from) return false;
      if (to && dd > to) return false;
      if (!needle) return true;
      const sg = (stepsOf.get(d.id) || []).map((s) => s.signer_name).join(' ');
      return [d.document_number, d.title, d.signer_name || '', sg, d.short_code || '', statusLabel[d.status] || d.status, jenisLabel(d.letter_type)].join(' ').toLowerCase().includes(needle);
    });
  }, [docs, groups, filter, q, statusF, typeF, signerF, periodF, periods, from, to, stepsOf]);

  const selectedVisible = visible.filter((d) => selected.has(d.id));
  const filtersOn = Boolean(q || statusF || typeF || periodF || signerF || from || to || filter !== 'all');

  // Nomor surat otomatis (dapat diubah manual); mengikuti kelompok yang dipilih
  useEffect(() => {
    if (!supabase || !canManage || numTouched) return;
    let off = false;
    fetchDocNumber('preview', { p_group: upGroup || null, p_type: upType || null }, plan).then(({ data, error }) => {
      if (off || error || !data) return;
      autoNum.current = data;
      setNumber(data);
    });
    return () => { off = true; };
  }, [upGroup, upType, plan, canManage, numTouched, docs.length]);

  /** Super Admin: isi daftar badan/departemen dengan contoh awal bila masih kosong (selanjutnya dapat diubah/dihapus bebas). */
  async function seedInstansi() {
    if (!supabase || !user || !isSuperAdmin || groups.length) return;
    setSeedBusy(true); setSeedMsg('');
    const r = await supabase.from('document_groups').insert(INSTANSI.map((i) => ({ name: i.name, color: i.color, code: i.code, description: `Surat ${i.name}`, created_by: user.id }))).select('id');
    setSeedBusy(false);
    if (r.error) { setSeedMsg(/duplicate|unique/i.test(r.error.message) ? 'Sebagian badan/departemen sudah ada. Muat ulang halaman.' : r.error.message); return; }
    await reload();
  }

  // ---- aksi ----
  async function removeUnsigned(d: Doc) {
    if (!supabase) return;
    if (!(await ask({ title: 'Hapus dokumen?', confirmLabel: 'Hapus', body: <p><b>{d.document_number}</b> — {d.title}<br />File PDF-nya juga akan dihapus. Tindakan ini tidak dapat dibatalkan.</p> }))) return;
    const r = await supabase.from('documents').delete().eq('id', d.id).in('status', EDITABLE_STATUSES).select('id');
    if (r.error) { notify(r.error.message); return; }
    if (!r.data?.length) { notify('Dokumen tidak dapat dihapus. Dokumen yang sudah ditandatangani dihapus lewat "Hapus permanen" (admin atau sekretaris).'); return; }
    const paths = [d.file_path, d.original_file_path, ...(stepsOf.get(d.id) || []).map((s) => (s as any).file_path)].filter(Boolean) as string[];
    if (paths.length) await supabase.storage.from('documents').remove([...new Set(paths)]);
    if (editing?.id === d.id) setEditing(null);
    await reload();
  }

  /** Hapus permanen dokumen terverifikasi/dicabut (admin dan sekretaris aktif). Alasan tercatat di Riwayat Aktivitas. */
  async function purge({ reason }: { reason: string }) {
    if (!supabase || !purging) return;
    const r = await supabase.rpc('delete_document', { p_id: purging.id, p_reason: reason });
    if (r.error) {
      const m = r.error.message || '';
      throw new Error(/function|schema cache/i.test(m) ? 'Fitur belum aktif di database. Jalankan supabase/esign-setup.sql, features-setup.sql, workflow-setup.sql, lalu update-v12-hapus-sekretaris.sql.' : m);
    }
    const d: any = r.data || {};
    const paths = [d.file_path, d.original_file_path, ...(d.extra_paths || [])].filter(Boolean) as string[];
    if (paths.length) await supabase.storage.from('documents').remove([...new Set(paths)]); // gagal pun tidak masalah: barisnya sudah terhapus
    setSelected((s) => { const n = new Set(s); n.delete(purging.id); return n; });
    setPurging(null);
    await reload();
  }

  async function openFile(d: Doc) {
    if (!supabase || !d.file_path) return;
    if (isLocked(d)) { notify('Dokumen belum dapat diunduh: menunggu ACC tembusan.'); return; }
    const r = await supabase.storage.from('documents').createSignedUrl(d.file_path, 120);
    if (r.error) { notify(r.error.message); return; }
    window.open(r.data.signedUrl, '_blank', 'noopener');
  }

  const [revoking, setRevoking] = useState<Doc | null>(null);
  async function revoke(d: Doc, reason: string) {
    if (!supabase) return;
    setRevoking(null);
    const r = await supabase.from('documents').update({ status: 'revoked', revoked_reason: reason.trim() }).eq('id', d.id).select('id');
    if (r.error) { notify(r.error.message); return; }
    if (!r.data?.length) { notify('Dokumen tidak dapat dicabut.'); return; }
    await reload();
  }

  async function setGroup(ids: string[], groupId: string | null) {
    if (!supabase || !ids.length) return false;
    const r = await supabase.from('documents').update({ group_id: groupId }).in('id', ids).select('id');
    if (r.error) { notify(/group_id|schema cache/i.test(r.error.message) ? 'Fitur kelompok belum aktif di database. Jalankan supabase/features-setup.sql.' : r.error.message); return false; }
    if ((r.data?.length || 0) < ids.length) setBulkMsg(`${r.data?.length || 0} dari ${ids.length} surat diperbarui; sisanya tidak dapat diubah oleh akun Anda.`); else setBulkMsg('');
    await reload();
    return true;
  }

  /** Ubah jenis surat (hanya admin/super admin; dijaga juga di database). */
  async function setLetterType(ids: string[], code: string | null) {
    if (!supabase || !isAdmin || !ids.length) return false;
    const r = await supabase.from('documents').update({ letter_type: code }).in('id', ids).select('id');
    if (r.error) { notify(/letter_type|schema cache/i.test(r.error.message) ? 'Fitur jenis surat belum aktif di database. Jalankan supabase/instansi-setup.sql.' : r.error.message); return false; }
    setBulkMsg((r.data?.length || 0) < ids.length ? `${r.data?.length || 0} dari ${ids.length} surat diperbarui.` : '');
    await reload();
    return true;
  }

  async function applyBulkType() {
    if (!bulkType) return;
    const ok = await setLetterType(selectedVisible.map((d) => d.id), bulkType === '__none' ? null : bulkType);
    if (ok) { setSelected(new Set()); setBulkType(''); }
  }

  async function applyBulk() {
    if (!bulkGroup) return;
    const ok = await setGroup(selectedVisible.map((d) => d.id), bulkGroup === '__none' ? null : bulkGroup);
    if (ok) setSelected(new Set());
  }

  // ---- ekspor & unduh massal ----
  const groupName = (d: Doc) => groups.find((g) => g.id === d.group_id)?.name || '';
  function exportRows(list: Doc[]): Cell[][] {
    const head = ['Nomor surat', 'Perihal', 'Periode', 'Badan/Departemen', 'Jenis surat', 'Penandatangan', 'Status', 'Tanggal surat', 'Waktu tanda tangan', 'Kode singkat', 'Verification ID', 'SHA-256', 'Revisi', 'Catatan penolakan'];
    return [head, ...list.map((d) => {
      const sg = (stepsOf.get(d.id) || []).map((s) => `${s.step}. ${s.signer_name}${s.status === 'signed' ? ' ✓' : ''}`).join('; ') || d.signer_name || '';
      return [d.document_number, d.title, periodName(d), groupName(d), jenisLabel(d.letter_type), sg, statusLabel[d.status] || d.status, docDate(d), fmtDT(d.signed_at), d.short_code || '', d.verification_id, d.sha256 || '', d.revision || 1, d.reject_reason || ''];
    })];
  }
  const exportList = selectedVisible.length ? selectedVisible : visible;
  const exportXlsx = () => downloadXlsx(`dokumen-${stamp()}.xlsx`, [{ name: 'Dokumen', rows: exportRows(exportList) }]);
  const exportCsv = () => downloadCsv(`dokumen-${stamp()}.csv`, exportRows(exportList));

  /**
   * Unduh semua dokumen (sesuai filter/pencarian yang sedang aktif) sebagai satu ZIP dengan folder:
   *   <Badan/Departemen>/<kode - Jenis surat>/<nomor surat>.pdf   (+ daftar-dokumen.csv)
   * Dokumen yang masih terkunci menunggu ACC tembusan dilewati.
   */
  async function downloadAllZip() {
    if (!supabase || zipBusy) return;
    const safe = (t: string, max = 80) => t.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').replace(/^[.\s-]+|[.\s]+$/g, '').slice(0, max) || 'tanpa-nama';
    const pool = visible.filter((d) => d.file_path && (!onlyVerified || d.status === 'verified'));
    const list = pool.filter((d) => !isLocked(d));
    const locked = pool.length - list.length;
    if (!list.length) { setBulkMsg(pool.length ? 'Semua dokumen yang dipilih masih menunggu ACC tembusan.' : 'Tidak ada dokumen ber-PDF yang cocok dengan filter saat ini.'); return; }
    if (list.length > 300) { setBulkMsg(`Maksimal 300 PDF sekali unduh (ada ${list.length}). Persempit dengan filter badan/departemen, jenis, atau tanggal.`); return; }
    setBulkMsg('');
    const used = new Set<string>();
    const entries: { name: string; data: Uint8Array }[] = [];
    const failed: string[] = [];
    const idx: string[][] = [['Periode', 'Badan/Departemen', 'Jenis surat', 'Nomor surat', 'Perihal', 'Status', 'Tanggal surat', 'Berkas di ZIP']];
    const folderOf = (d: Doc) => {
      const g = groups.find((x) => x.id === d.group_id);
      const j = jenisOf(d.letter_type);
      const per = periods.length ? `${safe(periodName(d) || 'Di luar periode')}/` : '';
      return `${per}${safe(g?.name || 'Tanpa Badan-Departemen')}/${safe(j ? `${j.code} - ${j.name}` : 'Tanpa Jenis Surat')}`;
    };
    const paths = list.map((d) => {
      const base = `${folderOf(d)}/${docFileName(d.title || d.id, d.document_number).replace(/\.pdf$/, '')}`;
      let path = `${base}.pdf`, n = 2;
      while (used.has(path.toLowerCase())) path = `${base} (${n++}).pdf`;
      used.add(path.toLowerCase());
      return path;
    });
    const results: (Uint8Array | null)[] = new Array(list.length).fill(null);
    let next = 0, done = 0;
    cancelZip.current = false; setZipPct(0);
    setZipBusy(`Mengunduh 0/${list.length}…`);
    const worker = async () => {
      while (next < list.length && !cancelZip.current) {
        const i = next++;
        const r = await supabase!.storage.from('documents').download(list[i].file_path!);
        if (r.error) failed.push(`${list[i].document_number}: ${r.error.message}`);
        else results[i] = new Uint8Array(await r.data.arrayBuffer());
        setZipBusy(`Mengunduh ${++done}/${list.length}…`); setZipPct(Math.round((done / list.length) * 100));
      }
    };
    try {
      await Promise.all([worker(), worker(), worker(), worker()]);
      if (cancelZip.current) { notify('Unduhan dibatalkan.', 'info'); return; }
      list.forEach((d, i) => {
        const data = results[i];
        if (!data) return;
        entries.push({ name: paths[i], data });
        const g = groups.find((x) => x.id === d.group_id);
        idx.push([periodName(d), g?.name || 'Tanpa Badan-Departemen', jenisLabel(d.letter_type) || 'Tanpa jenis surat', d.document_number, d.title, statusLabel[d.status] || d.status, docDate(d), paths[i]]);
      });
      if (!entries.length) throw new Error(failed[0] || 'Tidak ada file yang berhasil diunduh.');
      const csv = '\ufeff' + idx.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
      entries.push({ name: 'daftar-dokumen.csv', data: new TextEncoder().encode(csv) });
      downloadZip(`dokumen-per-badan-departemen-${stamp()}.zip`, entries);
      const notes = [`${entries.length - 1} PDF diunduh.`];
      if (locked) notes.push(`${locked} dilewati (menunggu ACC tembusan).`);
      if (failed.length) notes.push(`${failed.length} gagal: ${failed.slice(0, 2).join('; ')}${failed.length > 2 ? '…' : ''}`);
      setBulkMsg(notes.join(' '));
    } catch (e: any) { setBulkMsg(e?.message || 'Gagal mengunduh.'); } finally { setZipBusy(''); }
  }

  async function downloadZipSelected() {
    if (!supabase) return;
    const withFile = selectedVisible.filter((d) => d.file_path);
    const list = withFile.filter((d) => !isLocked(d));
    if (!list.length) { setBulkMsg(withFile.length ? 'Surat terpilih masih menunggu ACC tembusan, belum dapat diunduh.' : 'Surat terpilih tidak memiliki file PDF.'); return; }
    if (list.length > 60) { setBulkMsg('Maksimal 60 PDF sekali unduh. Kurangi pilihan.'); return; }
    setBulkMsg('');
    const entries: { name: string; data: Uint8Array }[] = [];
    const used = new Set<string>();
    cancelZip.current = false; setZipPct(0);
    try {
      for (let i = 0; i < list.length; i++) {
        setZipBusy(`Mengunduh ${i + 1}/${list.length}…`); setZipPct(Math.round((i / list.length) * 100));
        if (cancelZip.current) { notify('Unduhan dibatalkan.', 'info'); return; }
        const d = list[i];
        const r = await supabase.storage.from('documents').download(d.file_path!);
        if (r.error) throw new Error(`${d.document_number}: ${r.error.message}`);
        let name = docFileName(d.title, d.document_number).replace(/\.pdf$/, '');
        while (used.has(name.toLowerCase())) name += ' - 2';
        used.add(name.toLowerCase());
        entries.push({ name: `${name}.pdf`, data: new Uint8Array(await r.data.arrayBuffer()) });
      }
      downloadZip(`dokumen-${stamp()}.zip`, entries);
      setBulkMsg(list.length < withFile.length ? `${list.length} PDF diunduh, ${withFile.length - list.length} dilewati karena menunggu ACC tembusan.` : `${list.length} PDF diunduh.`);
    } catch (e: any) { setBulkMsg(e?.message || 'Gagal mengunduh.'); } finally { setZipBusy(''); }
  }

  // ---- unggah ----
  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !user || !file) return;
    const chosen = ownerIds.filter(Boolean);
    if (!chosen.length || chosen.length !== ownerIds.length) { setUpMsg({ kind: 'error', text: 'Pilih penandatangan pada semua baris, atau hapus baris yang kosong.' }); return; }
    setBusy(true);
    setUpMsg(null);
    setSignNotify(null);
    // Tab dibuka saat klik (agar tidak diblokir peramban); diarahkan ke WhatsApp penandatangan setelah unggah berhasil.
    let waTab: Window | null = null;
    if (autoWa) { try { waTab = window.open('about:blank', '_blank'); if (waTab) waTab.document.title = 'Membuka WhatsApp…'; } catch { waTab = null; } }
    let path: string | null = null;
    let docId: string | null = null;
    try {
      const hash = await hashFile(file);
      const id = crypto.randomUUID();
      path = `${id}.pdf`;
      const up = await supabase.storage.from('documents').upload(path, file, { contentType: 'application/pdf', upsert: false });
      if (up.error) throw up.error;

      let num = number.trim();
      if (!num || num === autoNum.current) { // ambil nomor resmi secara atomik (menghindari nomor ganda)
        const rr = await fetchDocNumber('next', { p_group: upGroup || null, p_type: upType || null }, plan);
        if (rr.error) { if (!num) throw rr.error; } else if (rr.data) num = rr.data;
      }
      const first = owners.find((o) => o.id === chosen[0]);
      const ins = await supabase.from('documents').insert({
        document_number: num, title, signer_name: first?.full_name || null, signer_user_id: first?.user_id ?? null,
        issued_at: new Date().toISOString().slice(0, 10), status: 'pending', verification_id: id, sha256: hash, file_path: path, sign_mode: mode,
        ...(groupsReady && upGroup ? { group_id: upGroup } : {}), ...(upType ? { letter_type: upType } : {}),
      }).select('id').single();
      if (ins.error) throw ins.error;
      docId = ins.data.id;
      const sg = await supabase.rpc('set_document_signers', { p_doc: docId, p_signers: chosen.map((o) => ({ owner_id: o })), p_mode: mode });
      if (sg.error) throw sg.error;

      // Beri tahu penandatangan lewat WhatsApp (nomor dari Database Pengurus)
      const fresh = await supabase.from('document_signers').select('*').eq('document_id', docId).order('step');
      const items = ((fresh.data || []) as DocSigner[]).filter((s) => s.status === 'pending');
      const gname = groups.find((g) => g.id === upGroup)?.name || '';
      const phoneOf = (s: DocSigner) => owners.find((o) => o.id === s.owner_id)?.phone;
      let opened = false;
      let why = '';
      if (!items.length) why = ' Tidak ada penandatangan berstatus menunggu untuk diberi tahu.';
      if (items.length) {
        setSignNotify({ number: num, title, mode, items, docId: docId as string, group: gname });
        const firstOk = items.find((s) => waValid(phoneOf(s), settings?.wa_country_code));
        if (!firstOk) why = ` Nomor HP ${items.map((s) => s.signer_name).join(', ')} kosong/tidak valid. Isi di Database Pengurus.`;
        else if (!autoWa) why = ' (buka-otomatis dimatikan)';
        else if (!waTab) why = ' Peramban memblokir popup: izinkan popup untuk situs ini, atau pakai tombol WhatsApp di bawah.';
        if (firstOk && waTab) {
          waTab.location.href = waLink(phoneOf(firstOk), signMessage(settings?.wa_sign_template, { name: firstOk.signer_name, number: num, title, group: gname, url: signLink(docId!) }), settings?.wa_country_code);
          opened = true;
        }
      }
      if (waTab && !opened) { try { waTab.close(); } catch { /* abaikan */ } }

      setNumTouched(false); setTitle(''); setFile(null); setUpType(''); setOwnerIds(['']); setMode('sequential');
      setUpMsg({ kind: 'ok', text: `Dokumen ${num} diarsipkan dan menunggu tanda tangan.${opened ? ' WhatsApp penandatangan dibuka; kirim pesannya.' : `${why} Kirim pemberitahuan lewat tombol WhatsApp di bawah.`}` });
      await reload();
    } catch (e: any) {
      try { waTab?.close(); } catch { /* abaikan */ }
      if (docId) await supabase.from('documents').delete().eq('id', docId);
      if (path) await supabase.storage.from('documents').remove([path]);
      const m = String(e?.message || 'Upload gagal');
      setUpMsg({ kind: 'error', text: /function|schema cache|relation/i.test(m) ? 'Skema database belum diperbarui. Jalankan supabase/workflow-setup.sql.' : m });
    } finally { setBusy(false); }
  }

  const renderTable = (list: Doc[]) => (
  <DocTable
    docs={list}
    mineIds={new Set(steps.filter((x) => x.status === 'pending' && user && x.user_id === user.id).map((x) => x.document_id))}
    groups={groupsReady ? groups : undefined}
    selection={selection}
    renderSigner={(d) => {
      const st = stepsOf.get(d.id);
      if (!st?.length) return d.signer_name || '—';
      return <div className="schips">{st.map((s) => <span key={s.id} className={`schip ${s.status}`} title={s.signer_position || ''}>{s.step}. {s.signer_name}</span>)}</div>;
    }}
    expanded={(d) => detail?.id === d.id && (
        <DocumentDetail
          inline
          doc={docs.find((d) => d.id === detail.id) || detail}
          steps={stepsOf.get(detail.id) || []}
          owners={owners}
          canManage={canManage && own(detail)}
          isAdmin={isAdmin}
          isSuperAdmin={isSuperAdmin}
          groups={groups}
          settings={settings}
          docCc={docCc}
          ccRecipients={ccRecipients}
          locked={isLocked(detail)}
          onClose={() => setDetail(null)}
          onChanged={() => reload()}
        />
    )}
    statusExtra={(d) => {
      const cc = ccOf.get(d.id);
      if (isLocked(d) && cc) return <span className="status pending" title="Belum dapat diunduh sampai seluruh tembusan meng-ACC">Menunggu ACC tembusan {cc.approved}/{cc.total}</span>;
      if (d.status !== 'pending' || !d.created_at) return null;
      const age = Math.floor((Date.now() - new Date(d.created_at).getTime()) / dayMs);
      return age >= settings.reminder_days ? <span className="status attn" title="Menunggu tanda tangan cukup lama">Tertunda {age} hari</span> : null;
    }}
    renderJenis={isAdmin ? (d) => (
      <select className="group-select" aria-label={`Jenis surat untuk ${d.document_number}`} value={jenisOf(d.letter_type)?.code || ''} onChange={(e) => setLetterType([d.id], e.target.value || null)}>
        <option value="">—</option>
        {JENIS_SURAT.map((j) => <option key={j.code} value={j.code}>{j.code} · {j.abbr}</option>)}
      </select>
    ) : undefined}
    renderGroup={canManage && !scoped ? (d) => (
      <select className="group-select" aria-label={`Badan/Departemen untuk ${d.document_number}`} value={d.group_id && groups.some((g) => g.id === d.group_id) ? d.group_id : ''} onChange={(e) => setGroup([d.id], e.target.value || null)}>
        <option value="">—</option>
        {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    ) : (d) => <GroupChip group={groups.find((g) => g.id === d.group_id)} />}
    actions={user ? (d) => (
      <div className="row-actions">
        <button className="button ghost sm" aria-expanded={detail?.id === d.id} onClick={() => setDetail(detail?.id === d.id ? null : d)}><Eye size={13} />{detail?.id === d.id ? 'Tutup' : 'Detail'}</button>
        {d.file_path && (isLocked(d)
          ? <button className="button ghost sm" disabled title="Menunggu ACC tembusan"><Lock size={13} />Terkunci</button>
          : <button className="button ghost sm" onClick={() => openFile(d)}>Unduh</button>)}
        {own(d) && EDITABLE_STATUSES.includes(d.status) && <button className="button ghost sm" onClick={() => setEditing(d)}>{d.status === 'rejected' ? 'Revisi' : 'Edit'}</button>}
        {own(d) && EDITABLE_STATUSES.includes(d.status) && <button className="button danger sm" onClick={() => removeUnsigned(d)}>Hapus</button>}
        {isAdmin && d.status === 'verified' && <button className="button danger sm" onClick={() => setRevoking(d)}>Cabut</button>}
        {canPurge && own(d) && (d.status === 'verified' || d.status === 'revoked') && <button className="button danger sm" title="Hapus permanen dokumen bertanda tangan" onClick={() => setPurging(d)}><Trash2 size={13} />Hapus permanen</button>}
      </div>
    ) : undefined}
  />
  );

  const showGrouped = view === 'grouped' && groupsReady && groups.length > 0;
  const sections = useMemo(() => {
    const filtered = filtersOn || filter !== 'all';
    const secs = groups.map((g) => ({ id: g.id, group: g as DocGroup | null, list: visible.filter((d) => d.group_id === g.id) }));
    const none = visible.filter((d) => !d.group_id || !groups.some((g) => g.id === d.group_id));
    if (none.length && filter === 'none') secs.push({ id: '__none', group: null, list: none });
    return filtered ? secs.filter((x) => x.list.length > 0) : secs;
  }, [groups, visible, filtersOn, filter]);
  /** Daftar surat tersembunyi secara default; terbuka otomatis saat memilih tab instansi atau memakai pencarian/filter. */
  const narrowed = filtersOn || filter !== 'all';

  const selection = canManage ? {
    ids: selected,
    toggle: (id: string) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; }),
    toggleAll: (ids: string[], on: boolean) => setSelected((s) => { const n = new Set(s); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; }),
  } : undefined;

  return (
    <>
      <section className="panel">
        <div className="panel-head">
          <div><h3>Manajemen dokumen</h3><p>Unggah arsip PDF, atur penandatangan, kelompokkan surat per badan/departemen, dan pantau statusnya.</p></div>
          <div className="head-actions">
            <span className="badge">{filtersOn ? `${visible.length} dari ${docs.length}` : `${docs.length}`} dokumen</span>
            <details className="menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false; }}>
              <summary className="button ghost sm"><Archive size={14} />Ekspor / Unduh<ChevronDown size={14} /></summary>
              <div className="menu-pop" role="menu">
                <button type="button" role="menuitem" onClick={exportXlsx} disabled={!exportList.length}><FileSpreadsheet size={15} />Daftar surat (Excel)</button>
                <button type="button" role="menuitem" onClick={exportCsv} disabled={!exportList.length}><FileText size={15} />Daftar surat (CSV)</button>
                <button type="button" role="menuitem" onClick={downloadAllZip} disabled={Boolean(zipBusy)} title="Folder per badan/departemen dan jenis surat, mengikuti filter aktif"><Archive size={15} />Semua PDF (ZIP per folder)</button>
                <label className="menu-check"><input type="checkbox" checked={onlyVerified} onChange={(e) => setOnlyVerified(e.target.checked)} />ZIP: hanya yang terverifikasi</label>
              </div>
            </details>
            {isSuperAdmin && groupsReady && <button type="button" className="button ghost sm" onClick={() => setManageGroups((v) => !v)}><FolderCog size={14} />Kelola badan/departemen</button>}
          </div>
        </div>

        {!groupsReady && <p className="notice">Pengelompokan surat belum aktif. Jalankan <code>supabase/features-setup.sql</code> di Supabase SQL Editor.</p>}
        {groupsReady && isSuperAdmin && groups.length === 0 && (
          <div className="notice seed-notice">
            <span>Daftar badan/departemen masih kosong. Tambahkan lewat “Kelola badan/departemen”, atau isi dengan contoh awal.</span>
            <button type="button" className="button primary sm" disabled={seedBusy} onClick={seedInstansi}><Building2 size={14} />{seedBusy ? 'Membuat…' : 'Isi badan/departemen contoh'}</button>
            {seedMsg && <span className="error">{seedMsg}</span>}
          </div>
        )}
        {groupsReady && !isSuperAdmin && groups.length === 0 && <p className="notice">Daftar badan/departemen belum diatur. Hubungi Super Admin.</p>}

        {groupsReady && groups.length > 0 && counts.none > 0 && canManage && filter !== 'none' && (
          <p className="notice">{counts.none} dokumen lama belum memiliki badan/departemen. <button type="button" className="linklike" onClick={() => setFilter('none')}>Tampilkan</button> lalu pindahkan ke badan/departemen yang sesuai.</p>
        )}

        {groupsReady && (
          <div className="gbar" role="tablist" aria-label="Badan/Departemen">
            <button type="button" role="tab" aria-selected={filter === 'all'} className={`gtab ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>Semua <b>{docs.length}</b></button>
            {groups.map((g) => (
              <button type="button" role="tab" aria-selected={filter === g.id} key={g.id} className={`gtab gcolor ${filter === g.id ? 'on' : ''}`} style={{ ['--gc' as any]: g.color, ['--gi' as any]: inkOn(g.color) }} onClick={() => setFilter(g.id)} title={g.name}><GroupIcon group={g} />{groupShort(g)} <b>{counts.m.get(g.id) || 0}</b></button>
            ))}
          </div>
        )}

        {groupsReady && groups.length > 0 && (
          <div className="view-toggle" role="group" aria-label="Tampilan daftar surat">
            <button type="button" className={`button ghost sm ${view === 'grouped' ? 'on' : ''}`} aria-pressed={view === 'grouped'} onClick={() => setView('grouped')}><Building2 size={14} />Per badan/departemen</button>
            <button type="button" className={`button ghost sm ${view === 'list' ? 'on' : ''}`} aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={14} />Daftar biasa</button>
          </div>
        )}
        <div className="searchbox"><Search size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nomor surat, perihal, penandatangan, atau kode…" /></div>
        <div className="filter-row">
          <label>Status
            <select value={statusF} onChange={(e) => setStatusF(e.target.value)}>
              <option value="">Semua status</option>
              {Object.entries(statusLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {periods.length > 0 && (
            <label>Periode
              <select value={periodF} onChange={(e) => setPeriodF(e.target.value)}>
                <option value="">Semua periode</option>
                {periods.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                <option value="__out">Di luar periode</option>
              </select>
            </label>
          )}
          <label>Jenis surat
            <select value={typeF} onChange={(e) => setTypeF(e.target.value)}>
              <option value="">Semua jenis</option>
              {JENIS_SURAT.map((j) => <option key={j.code} value={j.code}>{j.code} · {j.name} ({j.abbr})</option>)}
            </select>
          </label>
          <label>Penandatangan
            <select value={signerF} onChange={(e) => setSignerF(e.target.value)}>
              <option value="">Semua</option>
              {signerNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label>Dari tanggal<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>Sampai tanggal<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          {filtersOn && <button type="button" className="button ghost sm" onClick={() => { setQ(''); setStatusF(''); setTypeF(''); setPeriodF(''); setSignerF(''); setFrom(''); setTo(''); setFilter('all'); }}>Reset filter</button>}
        </div>

        {canManage && selectedVisible.length > 0 && (
          <div className="bulkbar" role="region" aria-label="Aksi massal">
            <b>{selectedVisible.length} surat dipilih</b>
            {groupsReady && !scoped && (
              <>
                <select value={bulkGroup} onChange={(e) => setBulkGroup(e.target.value)} aria-label="Pindahkan ke badan/departemen">
                  <option value="">Pindahkan ke badan/departemen…</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <button type="button" className="button primary sm" disabled={!bulkGroup} onClick={applyBulk}><FolderInput size={14} />Terapkan</button>
              </>
            )}
            {isAdmin && (
              <>
                <select value={bulkType} onChange={(e) => setBulkType(e.target.value)} aria-label="Ubah jenis surat">
                  <option value="">Ubah jenis surat…</option>
                  {JENIS_SURAT.map((j) => <option key={j.code} value={j.code}>{j.code} · {j.name} ({j.abbr})</option>)}
                  <option value="__none">Tanpa jenis</option>
                </select>
                <button type="button" className="button primary sm" disabled={!bulkType} onClick={applyBulkType}>Terapkan jenis</button>
              </>
            )}
            <button type="button" className="button ghost sm" disabled={Boolean(zipBusy)} onClick={downloadZipSelected}><Archive size={14} />{zipBusy || 'Unduh PDF (ZIP)'}</button>
            <button type="button" className="button ghost sm" onClick={() => setSelected(new Set())}>Batal pilih</button>
          </div>
        )}
        {zipBusy && (
          <div className="zip-progress" role="status">
            <div className="zip-bar"><i style={{ width: `${zipPct}%` }} /></div>
            <span>{zipBusy}</span>
            <button type="button" className="button ghost sm" onClick={() => { cancelZip.current = true; }}>Batal</button>
          </div>
        )}
        {filtersOn && (
          <div className="chips" aria-label="Filter aktif">
            {q && <button type="button" className="chip" onClick={() => setQ('')}>Cari: “{q}” <X size={12} /></button>}
            {filter !== 'all' && <button type="button" className="chip" onClick={() => setFilter('all')}>Badan/Departemen: {filter === 'none' ? 'Belum ada badan/departemen' : groups.find((g) => g.id === filter)?.name || '—'} <X size={12} /></button>}
            {statusF && <button type="button" className="chip" onClick={() => setStatusF('')}>Status: {statusLabel[statusF] || statusF} <X size={12} /></button>}
            {periodF && <button type="button" className="chip" onClick={() => setPeriodF('')}>Periode: {periodF === '__out' ? 'Di luar periode' : periodF} <X size={12} /></button>}
            {typeF && <button type="button" className="chip" onClick={() => setTypeF('')}>Jenis: {jenisLabel(typeF)} <X size={12} /></button>}
            {signerF && <button type="button" className="chip" onClick={() => setSignerF('')}>TTE: {signerF} <X size={12} /></button>}
            {from && <button type="button" className="chip" onClick={() => setFrom('')}>Dari {from} <X size={12} /></button>}
            {to && <button type="button" className="chip" onClick={() => setTo('')}>Sampai {to} <X size={12} /></button>}
          </div>
        )}

        {showGrouped ? (
          <div className="inst-sections">
            {sections.map((sec) => (
              <details className="inst-section" key={`${sec.id}-${narrowed}`} open={narrowed || undefined} style={{ ['--gc' as any]: sec.group?.color || '#64748B' }}>
                <summary>
                  {sec.group ? <span className="gchip" style={{ ['--gc' as any]: sec.group.color }}><GroupIcon group={sec.group} />{sec.group.name}</span> : <span className="gchip" style={{ ['--gc' as any]: '#64748B' }}><GroupIcon />Tanpa badan/departemen</span>}
                  {sec.group?.code && <small className="mono code-sm">{sec.group.code}</small>}
                  <b className="inst-count">{sec.list.length} surat</b>
                </summary>
                {sec.list.length ? (
                  <div className="jenis-sections">
                    {[...JENIS_SURAT.map((j) => ({ code: j.code as string, label: `${j.code} · ${j.name} (${j.abbr})` })), { code: '', label: 'Tanpa jenis surat' }]
                      .map((j) => ({ ...j, list: sec.list.filter((d) => (jenisOf(d.letter_type)?.code || '') === j.code) }))
                      .filter((j) => j.list.length > 0)
                      .map((j) => (
                        <details className="jenis-section" key={`${j.code || 'none'}-${filtersOn}`} open={filtersOn || undefined}>
                          <summary><span className="jenis-tag">{j.label}</span><b className="inst-count">{j.list.length} surat</b></summary>
                          {renderTable(j.list)}
                        </details>
                      ))}
                  </div>
                ) : <p className="muted small inst-empty">Belum ada surat untuk badan/departemen ini.</p>}
              </details>
            ))}
          </div>
        ) : renderTable(visible)}
        {visible.length === 0 && docs.length > 0 && <p className="muted">Tidak ada surat yang cocok dengan filter.</p>}
      </section>

      {manageGroups && isSuperAdmin && groupsReady && (
        <GroupManager groups={groups} docs={docs} userId={user.id} onChanged={() => reload()} onClose={() => setManageGroups(false)} />
      )}

      {editing && user && (
        <EditDocumentPanel key={editing.id} doc={editing as any} steps={stepsOf.get(editing.id) || []} signers={signers} groups={groupsReady ? groups : []} isAdmin={isAdmin} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} />
      )}

      <section className="panel">
        <h3>Unggah dokumen PDF</h3>
        {!user ? <p className="notice">Login admin diperlukan untuk mengunggah dokumen.</p> : (
          <form className="form-grid upload-form" onSubmit={upload}>
            <h4 className="uf-sec full"><FileText size={16} />Identitas surat</h4>
            <label className="uf"><span className="uf-l"><Hash size={15} />Nomor surat</span>
              <input required value={number} onChange={(e) => { setNumTouched(true); setNumber(e.target.value); }} placeholder="001.02/BPH-HMTE/IN/XII/2026" />
              <small className="uf-hint">{numTouched ? 'Diubah manual.' : 'Otomatis dari pengaturan penomoran di bawah; dapat diubah.'}{numTouched && <> <button type="button" className="linklike" onClick={() => setNumTouched(false)}>Kembali ke otomatis</button></>}</small>
            </label>
            <label className="uf"><span className="uf-l"><Type size={15} />Perihal / nama dokumen</span>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Surat Undangan Rapat" />
              <small className="uf-hint">Judul yang tampil di daftar dan halaman verifikasi.</small>
            </label>
            <label className="uf"><span className="uf-l"><Tag size={15} />Jenis surat</span>
              <select required value={upType} onChange={(e) => setUpType(e.target.value)}>
                <option value="">Pilih jenis surat…</option>
                {JENIS_SURAT.map((j) => <option key={j.code} value={j.code}>{j.code} · {j.name} ({j.abbr})</option>)}
              </select>
            </label>
            {groupsReady && (
              <label className="uf"><span className="uf-l"><Building2 size={15} />Badan/Departemen</span>
                <select required value={upGroup} onChange={(e) => setUpGroup(e.target.value)}>
                  <option value="">Pilih badan/departemen…</option>
                  {uploadGroups.map((g) => <option value={g.id} key={g.id}>{g.name}</option>)}
                </select>
                {scoped && <small className="uf-hint">{scope!.groupId ? 'Sekretaris departemen hanya dapat mengunggah ke folder departemennya.' : 'Departemen akun Anda belum dikenali. Minta admin mengisi kolom Departemen pada Database Pengurus.'}</small>}
              </label>
            )}
            <div className="full"><NumberPlanner plan={plan} onChange={(p) => { setPlan(p); setNumTouched(false); }} /></div>

            <h4 className="uf-sec full"><UploadCloud size={16} />Berkas</h4>
            <label className={`uf-file full${file ? ' has' : ''}`}>
              <input required type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} aria-label="File PDF" />
              <FileUp size={26} />
              <span className="uf-file-t">{file ? file.name : 'Pilih atau seret file PDF ke sini'}</span>
              <small>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · klik untuk mengganti` : 'Format PDF. Hash SHA-256 dihitung otomatis saat upload.'}</small>
            </label>

            <h4 className="uf-sec full"><PenLine size={16} />Penandatanganan</h4>
            <div className="full">
              <SignerListEditor owners={activeOwners} value={ownerIds} mode={mode} onChange={(v, m) => { setOwnerIds(v); setMode(m); }} />
            </div>
            <label className="uf-opt full"><input type="checkbox" checked={autoWa} onChange={(e) => setAutoWa(e.target.checked)} /><MessageCircle size={18} /><span><b>Beri tahu penandatangan lewat WhatsApp</b><small>Setelah upload, WhatsApp langsung terbuka dengan pesan siap kirim.</small></span></label>
            {upMsg && <ResultNote kind={upMsg.kind} style={{ gridColumn: '1 / -1' }}>{upMsg.text}</ResultNote>}
            {signNotify && (
              <div className="cc-notify" style={{ gridColumn: '1 / -1' }} role="region" aria-label="Kirim WhatsApp ke penandatangan">
                <h4><MessageCircle size={16} />Beri tahu penandatangan lewat WhatsApp</h4>
                <p className="muted small">{signNotify.mode === 'sequential' ? 'Penandatanganan berurutan: beri tahu penandatangan pertama sekarang; berikutnya bisa diberi tahu setelah gilirannya (dari Detail dokumen).' : 'Penandatanganan bebas urutan: beri tahu semua penandatangan.'}</p>
                {signNotify.items.filter((s) => signNotify.mode !== 'sequential' || s.step === signNotify.items[0].step).map((s) => (
                  <div key={s.id} className="share-row">
                    <span>{s.signer_name}{s.signer_position ? <small className="muted"> — {s.signer_position}</small> : null}</span>
                    <SignerWhatsApp step={s} phone={owners.find((o) => o.id === s.owner_id)?.phone} country={settings?.wa_country_code} canMark onMarked={reload}
                      text={signMessage(settings?.wa_sign_template, { name: s.signer_name, number: signNotify.number, title: signNotify.title, group: signNotify.group, url: signLink(signNotify.docId) })} />
                  </div>
                ))}
              </div>
            )}
            <div className="form-actions"><button className="button primary" disabled={busy || !file}><UploadCloud size={17} />{busy ? 'Mengunggah...' : 'Upload dan hitung SHA-256'}</button></div>
          </form>
        )}
      </section>

      {confirmDialog}
      {purging && (
        <ConfirmDialog title="Hapus permanen dokumen bertanda tangan?" confirmLabel="Hapus permanen" requireText="HAPUS" askReason reasonLabel="Alasan penghapusan (tercatat di Riwayat Aktivitas)" onConfirm={purge} onClose={() => setPurging(null)}>
          <p><b>{purging.document_number}</b> — {purging.title} <span className={`status ${purging.status === 'verified' ? 'good' : 'bad'}`}>{statusLabel[purging.status]}</span></p>
          <ul className="acc-list">
            <li>Data dokumen dan semua file PDF-nya di arsip dihapus selamanya.</li>
            <li>QR / kode pada salinan yang sudah dicetak atau dikirim akan menampilkan <b>“Dokumen tidak ditemukan”</b> saat diverifikasi.</li>
            <li>Bila tujuannya hanya membatalkan keabsahan, gunakan <b>Cabut</b>: dokumen tetap ada dan verifikasi menampilkan status DICABUT.</li>
          </ul>
        </ConfirmDialog>
      )}
      {revoking && (
        <ConfirmDialog title="Cabut dokumen?" confirmLabel="Cabut dokumen" askReason reasonLabel="Alasan pencabutan" onConfirm={({ reason }) => revoke(revoking, reason.trim())} onClose={() => setRevoking(null)}>
          <p><b>{revoking.document_number}</b> akan dicabut. Tindakan ini permanen.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
