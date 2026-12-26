import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Download, Eye, Lock, Mail, MessageCircleWarning, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import PdfViewer from '../esign/PdfViewer';
import { statusLabel } from './DocTable';
import { EDITABLE_STATUSES } from './EditDocumentPanel';
import ConfirmDialog from '../../components/ConfirmDialog';
import { docFileName } from '../../lib/fileName';
import CcWhatsApp from '../../components/CcWhatsApp';
import SignerWhatsApp from '../../components/SignerWhatsApp';
import { ccMessage, mailLink, signLink, signMessage, signRequestText, tembusanLink, verifyLink } from '../../lib/appUrl';
import type { AppSettings, CcRecipient, Doc, DocCc, DocGroup, DocSigner, Signer } from '../../types';
import { ErrorNote } from '../../components/StateBlocks';
import Portal from '../../components/Portal';

type Props = {
  doc: Doc;
  steps: DocSigner[];
  owners: Signer[];
  canManage: boolean;
  isAdmin?: boolean;
  isSuperAdmin?: boolean;
  groups?: DocGroup[];
  settings?: AppSettings;
  docCc?: DocCc[];
  ccRecipients?: CcRecipient[];
  /** true = menunggu ACC tembusan, PDF belum boleh diunduh */
  locked?: boolean;
  onClose: () => void;
  /** Tampil menyatu di bawah baris (bukan pop up). */
  inline?: boolean;
  onChanged: () => void | Promise<void>;
};

const fmtDT = (s?: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB' : '—');
const stepLabel: Record<string, string> = { signed: 'Sudah tanda tangan', pending: 'Menunggu', waiting: 'Belum giliran', rejected: 'Menolak' };

/** Rincian dokumen: pratinjau PDF, alur penandatangan, tautan permintaan TTD (WhatsApp/email), dan riwayat verifikasi. */
export default function DocumentDetail({ doc, steps, owners, canManage, isAdmin = false, isSuperAdmin = false, groups = [], settings, docCc = [], ccRecipients = [], locked = false, inline = false, onClose, onChanged }: Props) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [page, setPage] = useState(1);
  const [fileErr, setFileErr] = useState('');
  const [logs, setLogs] = useState<{ id: string; method: string; created_at: string }[]>([]);
  const [logCount, setLogCount] = useState<number | null>(null);
  const [pub, setPub] = useState(doc.public_access !== false);
  const [copied, setCopied] = useState('');
  const [msg, setMsg] = useState('');
  const [ccEdit, setCcEdit] = useState(false);
  const [ccPick, setCcPick] = useState<Set<string>>(new Set());
  const [ccBusy, setCcBusy] = useState(false);
  const [approving, setApproving] = useState<DocCc | null>(null);
  /** penolakan yang diterima lewat balasan WhatsApp, dicatat sekretaris/admin atas nama penerima */
  const [waReject, setWaReject] = useState<{ step?: DocSigner; cc?: DocCc } | null>(null);
  const [waNote, setWaNote] = useState('');
  const [numEdit, setNumEdit] = useState(false);
  const [newNum, setNewNum] = useState(doc.document_number);
  const [numReason, setNumReason] = useState('');
  const [numBusy, setNumBusy] = useState(false);

  useEffect(() => {
    let off = false;
    setBytes(null); setFileErr('');
    if (!supabase || !doc.file_path) return;
    supabase.storage.from('documents').download(doc.file_path).then(async ({ data, error }) => {
      if (off) return;
      if (error) setFileErr(error.message); else setBytes(new Uint8Array(await data.arrayBuffer()));
    });
    return () => { off = true; };
  }, [doc.id, doc.file_path]);

  useEffect(() => {
    if (!supabase || !canManage) return;
    supabase.from('verification_logs').select('id,method,created_at', { count: 'exact' }).eq('document_id', doc.id).order('created_at', { ascending: false }).limit(8)
      .then(({ data, count, error }) => { if (!error) { setLogs((data || []) as any); setLogCount(count ?? (data || []).length); } });
  }, [doc.id, canManage]);

  async function download() {
    if (!supabase || !doc.file_path) return;
    if (locked) { setMsg('Dokumen belum dapat diunduh: menunggu ACC tembusan.'); return; }
    const r = await supabase.storage.from('documents').createSignedUrl(doc.file_path, 120, { download: docFileName(doc.title, doc.document_number) });
    if (r.error) { setMsg(r.error.message); return; }
    window.open(r.data.signedUrl, '_blank', 'noopener');
  }

  async function togglePublic(v: boolean) {
    if (!supabase) return;
    const r = await supabase.from('documents').update({ public_access: v }).eq('id', doc.id).select('id');
    if (r.error || !r.data?.length) { setMsg(r.error?.message || 'Tidak dapat mengubah pengaturan.'); return; }
    setPub(v); setMsg('');
    await onChanged();
  }

  async function copy(label: string, text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(label); window.setTimeout(() => setCopied(''), 1500); } catch { /* clipboard tidak tersedia */ }
  }

  const ccs = docCc.filter((c) => c.document_id === doc.id);
  const ccDone = ccs.filter((c) => c.status === 'approved').length;
  const groupName = groups.find((g) => g.id === doc.group_id)?.name;
  const canEditCc = canManage && doc.status !== 'revoked' && (doc.status !== 'verified' || isAdmin);
  /** nomor terbaru dari daftar tembusan (salinan di dokumen bisa kosong bila nomor baru diisi belakangan) */
  const ccPhone = (c: DocCc) => ccRecipients.find((r) => r.id === c.recipient_id)?.phone || c.phone;
  const ccText = (c: DocCc) => ccMessage(settings?.wa_cc_template, { name: c.name, number: doc.document_number, title: doc.title, group: groupName, url: tembusanLink(doc.id) });
  const friendlyDb = (m: string) => (/function|schema cache|relation/i.test(m) ? 'Fitur belum aktif di database. Jalankan supabase/update-v4.sql.' : m);

  function startCcEdit() { setCcPick(new Set(ccs.map((c) => c.recipient_id).filter(Boolean) as string[])); setCcEdit(true); setMsg(''); }
  async function saveCc() {
    if (!supabase) return;
    setCcBusy(true); setMsg('');
    const r = await supabase.rpc('set_document_cc', { p_doc: doc.id, p_recipients: [...ccPick] });
    setCcBusy(false);
    if (r.error) { setMsg(friendlyDb(r.error.message)); return; }
    setCcEdit(false);
    await onChanged();
  }
  async function approveCc({ reason }: { reason: string }) {
    if (!supabase || !approving) return;
    const r = await supabase.rpc('approve_document_cc', { p_cc: approving.id, p_note: reason || null });
    if (r.error) throw new Error(friendlyDb(r.error.message));
    setApproving(null);
    await onChanged();
  }
  async function recordWaReject({ reason }: { reason: string }) {
    if (!supabase || !waReject) return;
    const r = waReject.step
      ? await supabase.rpc('reject_document_via_wa', { p_doc: doc.id, p_step: waReject.step.id, p_reason: reason })
      : await supabase.rpc('reject_document_cc_via_wa', { p_cc: waReject.cc!.id, p_reason: reason });
    if (r.error) throw new Error(/function|schema cache/i.test(r.error.message) ? 'Fitur belum aktif. Jalankan supabase/update-v11.sql.' : r.error.message);
    setWaReject(null);
    setMsg('');
    await onChanged();
  }
  async function reopenCc(c: DocCc) {
    if (!supabase) return;
    const r = await supabase.rpc('reopen_document_cc', { p_cc: c.id });
    if (r.error) { setMsg(/function|schema cache/i.test(r.error.message) ? 'Fitur belum aktif. Jalankan supabase/update-v7.sql.' : r.error.message); return; }
    await onChanged();
  }
  async function saveNumber() {
    if (!supabase) return;
    setNumBusy(true); setMsg('');
    const r = await supabase.rpc('admin_update_document_number', { p_doc: doc.id, p_number: newNum.trim(), p_reason: numReason.trim() });
    setNumBusy(false);
    if (r.error) { setMsg(friendlyDb(r.error.message)); return; }
    setNumEdit(false); setNumReason('');
    await onChanged();
  }

  const pendingSteps = steps.filter((s) => s.status === 'pending');
  const url = signLink(doc.id);

  const content = (
    <div className={inline ? 'detail-inline' : 'dlg-backdrop'} role="presentation" onMouseDown={(e) => { if (!inline && e.target === e.currentTarget) onClose(); }}>
      <div className={inline ? 'detail-box' : 'dlg wide'} role={inline ? 'region' : 'dialog'} aria-modal={inline ? undefined : true} aria-labelledby="dd-title">
        <div className="dlg-head">
          <span className="dlg-icon"><Eye size={20} /></span>
          <h3 id="dd-title">{doc.document_number}</h3>
          <button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={17} /></button>
        </div>
        <div className="detail-grid">
          <div className="detail-info">
            <p className="detail-title">{doc.title}</p>
            <dl className="kv">
              <dt>Status</dt><dd><span className={`status ${doc.status === 'verified' ? 'good' : doc.status === 'revoked' || doc.status === 'rejected' ? 'bad' : 'pending'}`}>{statusLabel[doc.status] || doc.status}</span>{(doc.revision || 1) > 1 ? ` · revisi ${doc.revision}` : ''}</dd>
              <dt>Tanggal surat</dt><dd>{doc.issued_at || '—'}</dd>
              <dt>Ditandatangani</dt><dd>{fmtDT(doc.signed_at)}</dd>
              <dt>Kode singkat</dt><dd className="mono">{doc.short_code || '—'}</dd>
              <dt>Verification ID</dt><dd className="mono break small">{doc.verification_id}</dd>
              {doc.sha256 && <><dt>SHA-256</dt><dd className="mono break small">{doc.sha256}</dd></>}
            </dl>

            {doc.status === 'rejected' && <div className="notice reject-note"><b>Ditolak:</b> {doc.reject_reason || '—'}<br /><small>{fmtDT(doc.rejected_at)}</small></div>}

            <h4>Alur penandatangan {steps.length > 1 ? `(${doc.sign_mode === 'parallel' ? 'bebas urutan' : 'berurutan'})` : ''}</h4>
            <ol className="step-list">
              {steps.map((s) => (
                <li key={s.id} className={s.status}>
                  <span>{s.step}. {s.signer_name}{s.signer_position ? ` — ${s.signer_position}` : ''}{s.note ? <small className="muted"> · “{s.note}”</small> : null}</span>
                  <em>{stepLabel[s.status]}{s.status === 'signed' ? ` · ${fmtDT(s.signed_at)}` : ''}</em>
                </li>
              ))}
              {!steps.length && <li className="muted">Belum ada penandatangan.</li>}
            </ol>

            {isSuperAdmin && !EDITABLE_STATUSES.includes(doc.status) && (
              <div className="share-box">
                <h4>Nomor surat (Super Admin)</h4>
                {!numEdit ? (
                  <button type="button" className="button ghost sm" onClick={() => { setNewNum(doc.document_number); setNumEdit(true); setMsg(''); }}>Ubah nomor surat</button>
                ) : (
                  <div className="cc-share">
                    <label className="field">Nomor baru<input value={newNum} maxLength={80} onChange={(e) => setNewNum(e.target.value)} /></label>
                    <label className="field">Alasan (wajib)<input value={numReason} maxLength={200} onChange={(e) => setNumReason(e.target.value)} placeholder="Mis. salah ketik nomor urut" /></label>
                    <p className="muted small">Perubahan tercatat di Riwayat Aktivitas. Nomor yang sudah tercetak di dalam PDF yang telah ditandatangani tidak ikut berubah.</p>
                    <span className="row-actions">
                      <button type="button" className="button primary sm" disabled={numBusy || !newNum.trim() || numReason.trim().length < 3 || newNum.trim() === doc.document_number} onClick={saveNumber}>{numBusy ? 'Menyimpan…' : 'Simpan nomor'}</button>
                      <button type="button" className="button ghost sm" onClick={() => setNumEdit(false)}>Batal</button>
                    </span>
                  </div>
                )}
              </div>
            )}

            {(ccs.length > 0 || canEditCc) && (
              <div className="share-box">
                <h4>Tembusan{ccs.length ? ` · ACC ${ccDone}/${ccs.length}` : ''}</h4>
                {locked && <p className="muted small"><Lock size={12} /> PDF belum dapat diunduh sampai seluruh tembusan meng-ACC.</p>}
                {ccs.map((c) => (
                  <div key={c.id} className="share-row">
                    <span>{c.name}{c.position ? <small className="muted"> — {c.position}</small> : null}
                      {c.status === 'approved' ? <small className="ok"> · <CheckCircle2 size={11} /> ACC {fmtDT(c.approved_at)}</small> : c.status === 'rejected' ? <small className="bad"> · minta revisi {fmtDT(c.rejected_at)}{c.note ? ` — “${c.note}”` : ''}</small> : <small className="muted"> · menunggu ACC{ccPhone(c) ? '' : ' · nomor HP belum diisi'}</small>}
                    </span>
                    {c.status !== 'approved' && doc.status === 'verified' && (
                      <span className="row-actions">
                        {c.status === 'rejected' && canManage && <button type="button" className="button ghost sm" onClick={() => reopenCc(c)}>Buka kembali</button>}
                        {c.status === 'pending' && <CcWhatsApp cc={c} phone={ccPhone(c)} text={ccText(c)} country={settings?.wa_country_code} canMark={canManage} onMarked={onChanged} />}
                        {c.status === 'pending' && canManage && <button type="button" className="button ghost sm" onClick={() => setWaReject({ cc: c })} title="Catat balasan WhatsApp “TOLAK: …” dari tembusan ini"><MessageCircleWarning size={13} />Catat penolakan WA</button>}
                        {isAdmin && <button type="button" className="button ghost sm" onClick={() => setApproving(c)}>ACC atas nama</button>}
                      </span>
                    )}
                  </div>
                ))}
                {!ccs.length && <p className="muted small">Belum ada tembusan.</p>}
                {canEditCc && !ccEdit && <button type="button" className="button ghost sm" onClick={startCcEdit}>Atur tembusan</button>}
                {ccEdit && (
                  <div className="cc-share">
                    <div className="cc-pick">
                      {ccRecipients.filter((r) => r.active || ccPick.has(r.id)).map((r) => {
                        const fixed = ccs.some((c) => c.recipient_id === r.id && c.status === 'approved');
                        return (
                          <label key={r.id} className="check">
                            <input type="checkbox" checked={ccPick.has(r.id)} disabled={fixed} onChange={(e) => setCcPick((p) => { const n = new Set(p); e.target.checked ? n.add(r.id) : n.delete(r.id); return n; })} />
                            {r.name}{r.position ? ` — ${r.position}` : ''}{fixed ? ' (sudah ACC)' : ''}
                          </label>
                        );
                      })}
                      {!ccRecipients.length && <p className="muted small">Daftar tembusan kosong. Super Admin mengisinya di Pengaturan → Tembusan.</p>}
                    </div>
                    <span className="row-actions">
                      <button type="button" className="button primary sm" disabled={ccBusy} onClick={saveCc}>{ccBusy ? 'Menyimpan…' : 'Simpan tembusan'}</button>
                      <button type="button" className="button ghost sm" onClick={() => setCcEdit(false)}>Batal</button>
                    </span>
                  </div>
                )}
                <p className="muted small">Tembusan meng-ACC lewat menu Tembusan setelah dokumen ditandatangani. Tombol WhatsApp membuka pesan siap kirim (templat diatur Super Admin).</p>
              </div>
            )}

            {doc.status === 'pending' && canManage && pendingSteps.length > 0 && (
              <div className="share-box">
                <h4>Kirim permintaan tanda tangan</h4>
                <label className="field">Catatan tambahan (opsional, ikut terkirim di pesan WhatsApp)<input value={waNote} maxLength={200} onChange={(e) => setWaNote(e.target.value)} placeholder="Mis. Mohon ditandatangani sebelum Jumat" /></label>
                {pendingSteps.map((s) => {
                  const owner = owners.find((o) => o.id === s.owner_id);
                  const text = signMessage(settings?.wa_sign_template, { name: s.signer_name, number: doc.document_number, title: doc.title, group: groupName, note: waNote, url });
                  const mailText = signRequestText({ name: s.signer_name, number: doc.document_number, title: doc.title, url });
                  return (
                    <div key={s.id} className="share-row">
                      <span>{pendingSteps.length > 1 ? `${s.step}. ` : ''}{s.signer_name}{s.signer_position ? <small className="muted"> — {s.signer_position}</small> : null}</span>
                      <span className="row-actions">
                        <SignerWhatsApp step={s} phone={owner?.phone} text={text} country={settings?.wa_country_code} canMark={canManage} onMarked={onChanged} />
                        <a className="button ghost sm" href={mailLink('', `Permintaan tanda tangan: ${doc.document_number}`, mailText)}><Mail size={13} />Email</a>
                        <button type="button" className="button ghost sm" onClick={() => setWaReject({ step: s })} title="Catat balasan WhatsApp “TOLAK: …” dari penandatangan ini"><MessageCircleWarning size={13} />Catat penolakan WA</button>
                      </span>
                    </div>
                  );
                })}
                <button type="button" className="button ghost sm" onClick={() => copy('link', url)}><Copy size={13} />{copied === 'link' ? 'Tersalin' : 'Salin tautan dokumen'}</button>
                <p className="muted small">Penerima harus login, lalu tautan membuka dokumennya langsung di menu Penandatanganan.</p>
              </div>
            )}

            {canManage && doc.status === 'verified' && (
              <label className="check"><input type="checkbox" checked={pub} onChange={(e) => togglePublic(e.target.checked)} />Izinkan pratinjau & unduh publik lewat QR (halaman Verifikasi)</label>
            )}
            {canManage && (
              <div className="detail-log">
                <h4>Riwayat verifikasi{logCount !== null ? ` · ${logCount} kali` : ''}</h4>
                {logs.length ? <ul>{logs.map((l) => <li key={l.id}>{fmtDT(l.created_at)} <small className="muted">· {l.method}</small></li>)}</ul> : <p className="muted small">Belum pernah diverifikasi.</p>}
                {doc.status === 'verified' && <button type="button" className="button ghost sm" onClick={() => copy('ver', verifyLink(doc.verification_id))}><Copy size={13} />{copied === 'ver' ? 'Tersalin' : 'Salin tautan verifikasi'}</button>}
              </div>
            )}
            {msg && <ErrorNote>{msg}</ErrorNote>}
          </div>

          <div className="detail-preview">
            {doc.file_path ? (
              <>
                {locked && (
                  <div className="lock-banner" role="status">
                    <Lock size={18} />
                    <div>
                      <b>PDF terkunci: menunggu ACC tembusan ({ccDone}/{ccs.length})</b>
                      <p>Belum ACC: {ccs.filter((c) => c.status !== 'approved').map((c) => c.status === 'rejected' ? `${c.name} (minta revisi)` : c.name).join(', ')}. Kirim pengingat lewat tombol WhatsApp di bagian Tembusan.</p>
                      <div className="zip-bar"><i style={{ width: `${ccs.length ? Math.round((ccDone / ccs.length) * 100) : 0}%` }} /></div>
                    </div>
                  </div>
                )}
                <PdfViewer data={bytes} page={page} onPageChange={setPage} />
                {!bytes && !fileErr && <p className="muted">Memuat pratinjau…</p>}
                {fileErr && <ErrorNote>{fileErr}</ErrorNote>}
                <button type="button" className="button primary" onClick={download} disabled={locked} title={locked ? 'Menunggu ACC tembusan' : undefined}>{locked ? <Lock size={15} /> : <Download size={15} />}{locked ? 'Terkunci: menunggu ACC tembusan' : 'Unduh PDF'}</button>
              </>
            ) : <p className="muted">Dokumen belum memiliki file.</p>}
          </div>
        </div>
      </div>
      {waReject && (
        <ConfirmDialog title="Catat penolakan dari WhatsApp?" confirmLabel="Catat penolakan" askReason reasonLabel="Alasan dari balasan WhatsApp (isi setelah “TOLAK:”, wajib min. 3 karakter)" onConfirm={recordWaReject} onClose={() => setWaReject(null)}>
          <p><b>{doc.document_number}</b> — {doc.title}</p>
          <p>Anda mencatat bahwa <b>{waReject.step?.signer_name || waReject.cc?.name}</b> {waReject.step ? 'menolak menandatangani' : 'meminta revisi'} dokumen ini lewat WhatsApp. {waReject.step ? 'Dokumen berstatus Ditolak dan dikembalikan untuk direvisi.' : 'Dokumen tetap terkunci sampai tembusan meng-ACC atau penolakan dibuka kembali.'} Tindakan tercatat di Riwayat Aktivitas (via WhatsApp, atas nama penerima).</p>
        </ConfirmDialog>
      )}
      {approving && (
        <ConfirmDialog title="ACC atas nama tembusan?" confirmLabel="ACC dokumen" danger={false} askReason reasonLabel="Catatan (wajib, min. 3 karakter)" onConfirm={approveCc} onClose={() => setApproving(null)}>
          <p>Anda meng-ACC <b>{doc.document_number}</b> atas nama <b>{approving.name}</b>. Tindakan ini tercatat di Riwayat Aktivitas.</p>
        </ConfirmDialog>
      )}
    </div>
  );
  return inline ? content : <Portal>{content}</Portal>;
}
