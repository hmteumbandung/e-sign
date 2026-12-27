import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Download, Eye, Lock, RotateCcw, XCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ConfirmDialog from '../../components/ConfirmDialog';
import { docFileName } from '../../lib/fileName';
import CcWhatsApp from '../../components/CcWhatsApp';
import RejectWhatsApp from '../../components/RejectWhatsApp';
import { ReplyPhoneContext } from '../../lib/replyPhone';
import { closeWaTab, goWaTab, prepareWaTab } from '../../lib/waAuto';
import { accReportText, ccMessage, rejectReportText, tembusanLink } from '../../lib/appUrl';
import PdfViewer from '../esign/PdfViewer';
import { GroupChip } from '../documents/DocTable';
import type { AppSettings, CcRecipient, Doc, DocCc, DocGroup } from '../../types';
import { ErrorNote } from '../../components/StateBlocks';

type Props = { canStaff?: boolean; docs: Doc[]; docCc: DocCc[]; ccRecipients?: CcRecipient[]; groups: DocGroup[]; settings: AppSettings; user: any; isAdmin: boolean; reload: () => void | Promise<void> };

const fmtDT = (s?: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB' : '');

/** Dokumen yang sudah ditandatangani dan menunggu ACC tembusan. Dokumen baru dapat diunduh setelah SEMUA tembusan meng-ACC. */
export default function TembusanPage({ canStaff = false, docs, docCc, ccRecipients = [], groups, settings, user, isAdmin, reload }: Props) {
  const replyPhone = useContext(ReplyPhoneContext);
  const [params, setParams] = useSearchParams();
  const focus = params.get('doc');
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const [openId, setOpenId] = useState<string | null>(focus);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [page, setPage] = useState(1);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [approving, setApproving] = useState<DocCc | null>(null);
  const [rejecting, setRejecting] = useState<DocCc | null>(null);
  /** pesan WhatsApp ke sekretaris setelah tembusan menolak */
  const [rejectWa, setRejectWa] = useState<{ docId: string; text: string } | null>(null);
  const [accWa, setAccWa] = useState<{ docId: string; text: string } | null>(null);

  const byDoc = useMemo(() => {
    const m = new Map<string, DocCc[]>();
    for (const c of docCc) { const l = m.get(c.document_id) || []; l.push(c); m.set(c.document_id, l); }
    return m;
  }, [docCc]);

  const mine = (c: DocCc) => Boolean(user && c.user_id === user.id);
  const rows = useMemo(() => docs.filter((d) => d.status === 'verified' && (byDoc.get(d.id) || []).some((c) => isAdmin || mine(c))), [docs, byDoc, isAdmin, user]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = (d: Doc) => (byDoc.get(d.id) || []).every((c) => c.status === 'approved');
  const list = rows.filter((d) => (tab === 'pending' ? !done(d) : done(d)));

  useEffect(() => {
    setBytes(null); setErr(''); setPage(1);
    const d = docs.find((x) => x.id === openId);
    if (!d?.file_path || !supabase) return;
    let off = false;
    supabase.storage.from('documents').download(d.file_path).then(async ({ data, error }) => {
      if (off) return;
      if (error) setErr(error.message); else setBytes(new Uint8Array(await data.arrayBuffer()));
    });
    return () => { off = true; };
  }, [openId, docs]);

  // Tautan dari pesan WhatsApp (?doc=ID&aksi=tolak) langsung membuka dialog tolak/revisi untuk tembusan milik pengguna.
  const aksiTolak = params.get('aksi') === 'tolak';
  const autoReject = useRef<string | null>(null);
  useEffect(() => {
    if (!aksiTolak || !focus || !user || autoReject.current === focus) return;
    const d = docs.find((x) => x.id === focus);
    const c = (byDoc.get(focus) || []).find((x) => mine(x) && x.status === 'pending');
    if (!d || !c) return;
    autoReject.current = focus;
    setRejecting(c);
  }, [aksiTolak, focus, docs, byDoc, user]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeReject = () => { setRejecting(null); if (aksiTolak && focus) setParams({ doc: focus }, { replace: true }); };

  async function approve({ reason }: { reason: string }) {
    if (!supabase || !approving) return;
    const tab = (settings?.wa_auto.reply ?? true) ? prepareWaTab() : null; // dibuka saat klik agar tidak diblokir
    const r = await supabase.rpc('approve_document_cc', { p_cc: approving.id, p_note: reason || null });
    if (r.error) closeWaTab(tab);
    if (r.error) throw new Error(/function|schema cache/i.test(r.error.message) ? 'Fitur tembusan belum aktif. Jalankan supabase/update-v4.sql.' : r.error.message);
    const left = (r.data as any)?.remaining ?? 0;
    const ad = docs.find((x) => x.id === approving.document_id);
    if (ad) { const t = accReportText({ name: approving.name, number: ad.document_number, title: ad.title, note: reason, remaining: left, url: tembusanLink(ad.id) }); setRejectWa(null); setAccWa({ docId: ad.id, text: t }); goWaTab(tab, replyPhone(ad.id), t, settings?.wa_country_code); } else closeWaTab(tab);
    setApproving(null);
    setMsg(left === 0 ? 'Seluruh tembusan sudah meng-ACC. Dokumen kini dapat diunduh.' : `ACC tersimpan. Masih menunggu ${left} tembusan lain.`);
    await reload();
  }

  const friendly = (m: string) => (/function|schema cache|constraint/i.test(m) ? 'Fitur tolak/revisi belum aktif. Jalankan supabase/update-v7.sql.' : m);
  async function reject({ reason }: { reason: string }) {
    if (!supabase || !rejecting) return;
    const tab = (settings?.wa_auto.reply ?? true) ? prepareWaTab() : null;
    const r = await supabase.rpc('reject_document_cc', { p_cc: rejecting.id, p_reason: reason });
    if (r.error) closeWaTab(tab);
    if (r.error) throw new Error(friendly(r.error.message));
    const rd = docs.find((x) => x.id === rejecting.document_id);
    if (rd) setAccWa(null);
    if (rd) { const t = rejectReportText({ kind: 'cc', name: rejecting.name, number: rd.document_number, title: rd.title, reason, url: tembusanLink(rd.id) }); setRejectWa({ docId: rd.id, text: t }); goWaTab(tab, replyPhone(rd.id), t, settings?.wa_country_code); } else closeWaTab(tab);
    closeReject();
    setMsg('Penolakan tersimpan. Dokumen tetap terkunci sampai tembusan meng-ACC atau admin membuka kembali.');
    await reload();
  }
  async function reopen(c: DocCc) {
    if (!supabase) return;
    const r = await supabase.rpc('reopen_document_cc', { p_cc: c.id });
    if (r.error) { setErr(friendly(r.error.message)); return; }
    setMsg('Penolakan dibuka kembali; tembusan kembali menunggu ACC.');
    await reload();
  }

  async function download(d: Doc) {
    if (!supabase || !d.file_path) return;
    const r = await supabase.storage.from('documents').createSignedUrl(d.file_path, 120, { download: docFileName(d.title, d.document_number) });
    if (r.error) { setErr(r.error.message); return; }
    window.open(r.data.signedUrl, '_blank', 'noopener');
  }

  if (!user) return <section className="panel"><h3>Tembusan</h3><p className="muted">Login terlebih dahulu.</p></section>;

  return (
    <section className="panel">
      <div className="panel-head">
        <div><h3>Tembusan</h3><p>Dokumen yang sudah ditandatangani dan perlu di-ACC tembusan. Dokumen baru dapat diunduh setelah seluruh tembusan meng-ACC.</p></div>
        <div className="seg" role="group" aria-label="Filter">
          <button type="button" className={tab === 'pending' ? 'on' : ''} onClick={() => setTab('pending')}>Menunggu ACC</button>
          <button type="button" className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>Sudah ACC</button>
        </div>
      </div>
      {msg && <p className="ok" role="status">{msg}</p>}
      {rejectWa && (
        <div className="notice">
          <b>Kabari sekretaris lewat WhatsApp</b>
          <p className="muted small" style={{ margin: '4px 0 8px' }}>Penolakan sudah tersimpan di aplikasi. Kirim pesan ini agar sekretaris segera memperbaiki dokumen.</p>
          <RejectWhatsApp docId={rejectWa.docId} text={rejectWa.text} country={settings?.wa_country_code} />
        </div>
      )}
      {accWa && (
        <div className="notice ok-notice">
          <b>Kabari sekretaris lewat WhatsApp</b>
          <p className="muted small" style={{ margin: '4px 0 8px' }}>ACC sudah tersimpan di aplikasi. Kirim pesan ini agar sekretaris tahu dokumen sudah di-ACC.</p>
          <RejectWhatsApp docId={accWa.docId} text={accWa.text} country={settings?.wa_country_code} />
        </div>
      )}
      {err && <ErrorNote>{err}</ErrorNote>}
      {!list.length && <p className="muted">{tab === 'pending' ? 'Tidak ada dokumen yang menunggu ACC.' : 'Belum ada dokumen yang selesai di-ACC.'}</p>}
      <ul className="cc-list">
        {list.map((d) => {
          const ccs = byDoc.get(d.id) || [];
          const approved = ccs.filter((c) => c.status === 'approved').length;
          const open = openId === d.id;
          return (
            <li key={d.id} className={`cc-item ${open ? 'open' : ''}`}>
              <div className="cc-head">
                <div>
                  <b>{d.document_number}</b>
                  <div>{d.title}</div>
                  <small className="muted">Ditandatangani {fmtDT(d.signed_at)} · ACC {approved}/{ccs.length}</small>
                </div>
                <div className="row-actions">
                  <GroupChip group={groups.find((g) => g.id === d.group_id)} />
                  <button type="button" className="button ghost sm" onClick={() => { setOpenId(open ? null : d.id); if (focus) setParams({}, { replace: true }); }}><Eye size={13} />{open ? 'Tutup' : 'Pratinjau'}</button>
                  {done(d)
                    ? <button type="button" className="button primary sm" onClick={() => download(d)}><Download size={13} />Unduh</button>
                    : <span className="status pending" title="Dokumen dapat diunduh setelah seluruh tembusan meng-ACC"><Lock size={11} /> Terkunci</span>}
                </div>
              </div>
              <ul className="cc-rows">
                {ccs.map((c) => (
                  <li key={c.id}>
                    <span>{c.name}{c.position ? <small className="muted"> — {c.position}</small> : null}{mine(c) ? <small className="muted"> (Anda)</small> : null}</span>
                    {c.status === 'approved'
                      ? <em className="ok"><CheckCircle2 size={13} /> ACC {fmtDT(c.approved_at)}{c.note ? ` · “${c.note}”` : ''}</em>
                      : (mine(c) || isAdmin || canStaff)
                        ? <span className="row-actions">
                            {c.status === 'rejected' && <em className="bad"><XCircle size={13} /> Minta revisi {fmtDT(c.rejected_at)}{c.note ? ` · “${c.note}”` : ''}</em>}
                            {c.status === 'pending' && (isAdmin || canStaff) && !mine(c) && <CcWhatsApp cc={c} phone={ccRecipients.find((r) => r.id === c.recipient_id)?.phone || c.phone} text={ccMessage(settings?.wa_cc_template, { name: c.name, number: d.document_number, title: d.title, group: groups.find((g) => g.id === d.group_id)?.name, url: tembusanLink(d.id) })} country={settings?.wa_country_code} canMark onMarked={reload} />}
                            {c.status === 'rejected' && (isAdmin || canStaff) && <button type="button" className="button ghost sm" onClick={() => reopen(c)}><RotateCcw size={13} />Buka kembali</button>}
                            {(mine(c) || isAdmin) && c.status === 'pending' && <button type="button" className="button ghost sm" onClick={() => setRejecting(c)}>Tolak / revisi</button>}
                            {(mine(c) || isAdmin) && <button type="button" className="button primary sm" onClick={() => setApproving(c)}>{mine(c) ? 'ACC' : 'ACC atas nama'}</button>}
                          </span>
                        : c.status === 'rejected' ? <em className="bad"><XCircle size={13} /> Minta revisi</em> : <em className="muted">Menunggu</em>}
                  </li>
                ))}
              </ul>
              {open && <div className="cc-preview">{bytes ? <PdfViewer data={bytes} page={page} onPageChange={setPage} /> : !err && <p className="muted">Memuat pratinjau…</p>}</div>}
            </li>
          );
        })}
      </ul>
      {rejecting && (
        <ConfirmDialog title="Tolak / minta revisi dokumen?" confirmLabel="Kirim penolakan" askReason reasonLabel="Alasan / bagian yang perlu direvisi (wajib, min. 3 karakter)" onConfirm={reject} onClose={closeReject}>
          <p><b>{docs.find((d) => d.id === rejecting.document_id)?.document_number}</b> — {docs.find((d) => d.id === rejecting.document_id)?.title}</p>
          <p>{mine(rejecting) ? 'Anda' : <>Atas nama <b>{rejecting.name}</b>, Anda</>} meminta dokumen ini direvisi. Dokumen tetap <b>terkunci</b> dan alasan tercatat di Riwayat Aktivitas. Sekretaris/admin dapat membuka kembali setelah klarifikasi.</p>
        </ConfirmDialog>
      )}
      {approving && (
        <ConfirmDialog title="ACC dokumen sebagai tembusan?" confirmLabel="ACC dokumen" danger={false} askReason reasonLabel="Catatan ACC (wajib, min. 3 karakter; mis. “Sudah diterima”)" onConfirm={approve} onClose={() => setApproving(null)}>
          <p><b>{docs.find((d) => d.id === approving.document_id)?.document_number}</b> — {docs.find((d) => d.id === approving.document_id)?.title}</p>
          <p>{mine(approving) ? 'Anda menyatakan telah menerima dan menyetujui dokumen ini sebagai tembusan.' : <>Anda meng-ACC <b>atas nama {approving.name}</b>. Tindakan ini tercatat di Riwayat Aktivitas.</>}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
