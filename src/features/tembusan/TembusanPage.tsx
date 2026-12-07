import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Download, Eye, Lock } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ConfirmDialog from '../../components/ConfirmDialog';
import CcWhatsApp from '../../components/CcWhatsApp';
import { ccMessage, tembusanLink } from '../../lib/appUrl';
import PdfViewer from '../esign/PdfViewer';
import { GroupChip } from '../documents/DocTable';
import type { AppSettings, CcRecipient, Doc, DocCc, DocGroup } from '../../types';

type Props = { docs: Doc[]; docCc: DocCc[]; ccRecipients?: CcRecipient[]; groups: DocGroup[]; settings: AppSettings; user: any; isAdmin: boolean; reload: () => void | Promise<void> };

const fmtDT = (s?: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB' : '');

/** Dokumen yang sudah ditandatangani dan menunggu ACC tembusan. Dokumen baru dapat diunduh setelah SEMUA tembusan meng-ACC. */
export default function TembusanPage({ docs, docCc, ccRecipients = [], groups, settings, user, isAdmin, reload }: Props) {
  const [params, setParams] = useSearchParams();
  const focus = params.get('doc');
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const [openId, setOpenId] = useState<string | null>(focus);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [page, setPage] = useState(1);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [approving, setApproving] = useState<DocCc | null>(null);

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

  async function approve({ reason }: { reason: string }) {
    if (!supabase || !approving) return;
    const r = await supabase.rpc('approve_document_cc', { p_cc: approving.id, p_note: reason || null });
    if (r.error) throw new Error(/function|schema cache/i.test(r.error.message) ? 'Fitur tembusan belum aktif. Jalankan supabase/update-v4.sql.' : r.error.message);
    const left = (r.data as any)?.remaining ?? 0;
    setApproving(null);
    setMsg(left === 0 ? 'Seluruh tembusan sudah meng-ACC. Dokumen kini dapat diunduh.' : `ACC tersimpan. Masih menunggu ${left} tembusan lain.`);
    await reload();
  }

  async function download(d: Doc) {
    if (!supabase || !d.file_path) return;
    const r = await supabase.storage.from('documents').createSignedUrl(d.file_path, 120, { download: `${d.document_number.replace(/[^\w.-]+/g, '_')}.pdf` });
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
      {err && <p className="error">{err}</p>}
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
                      : (mine(c) || isAdmin)
                        ? <span className="row-actions">{isAdmin && !mine(c) && <CcWhatsApp cc={c} phone={ccRecipients.find((r) => r.id === c.recipient_id)?.phone || c.phone} text={ccMessage(settings?.wa_cc_template, { name: c.name, number: d.document_number, title: d.title, group: groups.find((g) => g.id === d.group_id)?.name, url: tembusanLink(d.id) })} country={settings?.wa_country_code} canMark onMarked={reload} />}<button type="button" className="button primary sm" onClick={() => setApproving(c)}>{mine(c) ? 'ACC' : 'ACC atas nama'}</button></span>
                        : <em className="muted">Menunggu</em>}
                  </li>
                ))}
              </ul>
              {open && <div className="cc-preview">{bytes ? <PdfViewer data={bytes} page={page} onPageChange={setPage} /> : !err && <p className="muted">Memuat pratinjau…</p>}</div>}
            </li>
          );
        })}
      </ul>
      {approving && (
        <ConfirmDialog title="ACC dokumen sebagai tembusan?" confirmLabel="ACC dokumen" danger={false} askReason reasonLabel="Catatan ACC (wajib, min. 3 karakter; mis. “Sudah diterima”)" onConfirm={approve} onClose={() => setApproving(null)}>
          <p><b>{docs.find((d) => d.id === approving.document_id)?.document_number}</b> — {docs.find((d) => d.id === approving.document_id)?.title}</p>
          <p>{mine(approving) ? 'Anda menyatakan telah menerima dan menyetujui dokumen ini sebagai tembusan.' : <>Anda meng-ACC <b>atas nama {approving.name}</b>. Tindakan ini tercatat di Riwayat Aktivitas.</>}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
