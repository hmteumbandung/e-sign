import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Award, Download, Eye, ShieldAlert, ShieldCheck } from 'lucide-react';
import { LOGO_URL } from '../../lib/brand';
import { supabase } from '../../lib/supabase';
import { docFileName } from '../../lib/fileName';
import PdfViewer from '../esign/PdfViewer';
import { ErrorNote, Loading } from '../../components/StateBlocks';

type Cert = {
  found: boolean; ambiguous?: boolean; document_number: string; title: string; status: string; issued_at: string | null; signed_at: string | null;
  revoked_reason: string | null; sha256: string | null; short_code: string | null; downloadable: boolean; file_path: string | null;
};
const fmtD = (s?: string | null) => (s ? new Date(s).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' }) : '—');

/** Halaman publik khusus verifikasi sertifikat (dibuka dari barcode sertifikat: …/#/sertifikat/KODE). */
export default function CertificatePage() {
  const { code } = useParams();
  const [cert, setCert] = useState<Cert | null>(null);
  const [state, setState] = useState<'load' | 'ok' | 'error'>('load');
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState<Uint8Array | null>(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let off = false;
    (async () => {
      if (!supabase) { setState('error'); setErr('Database belum terhubung.'); return; }
      const r = await supabase.rpc('verify_document', { p_key: (code || '').trim(), p_method: 'qr' });
      if (off) return;
      if (r.error) { setState('error'); setErr('Pemeriksaan gagal. Coba lagi beberapa saat.'); return; }
      setCert(r.data as Cert); setState('ok');
    })();
    return () => { off = true; };
  }, [code]);

  async function url(download?: string) {
    if (!supabase || !cert?.file_path) throw new Error('File tidak tersedia.');
    const r = await supabase.storage.from('documents').createSignedUrl(cert.file_path, 300, download ? { download } : undefined);
    if (r.error) throw new Error('Unduhan publik untuk sertifikat ini tidak diizinkan.');
    return r.data.signedUrl;
  }
  async function download() {
    setErr('');
    try { const a = document.createElement('a'); a.href = await url(docFileName(cert!.title, cert!.document_number)); a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); } catch (e: any) { setErr(e.message); }
  }
  async function showPreview() {
    setErr(''); setBusy(true);
    try {
      const res = await fetch(await url());
      if (!res.ok) throw new Error('Gagal memuat sertifikat.');
      setPreview(new Uint8Array(await res.arrayBuffer())); setPage(1);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const ok = state === 'ok' && cert?.found && cert.status === 'verified';
  const revoked = state === 'ok' && cert?.found && cert.status === 'revoked';
  return (
    <section className="cert-page">
      <div className={`cert-card ${ok ? 'ok' : revoked || state === 'error' || (state === 'ok' && !cert?.found) ? 'bad' : ''}`}>
        <img className="cert-logo" src={LOGO_URL} alt="Logo HMTE" width={64} height={64} />
        {state === 'load' && <Loading text="Memeriksa sertifikat…" />}
        {state === 'error' && <><ShieldAlert size={44} /><h2>Tidak dapat memeriksa</h2><p>{err}</p></>}
        {state === 'ok' && !cert?.found && <><ShieldAlert size={44} /><h2>Sertifikat tidak ditemukan</h2><p>{cert?.ambiguous ? 'Kode ini cocok dengan lebih dari satu dokumen. Hubungi pengelola HMTE.' : 'Kode pada barcode tidak terdaftar di sistem SISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG.'}</p></>}
        {ok && cert && <>
          <ShieldCheck size={48} />
          <h2>Sertifikat Terverifikasi</h2>
          <p className="cert-sub">Sertifikat ini tercatat resmi dan keasliannya terjamin oleh HMTE Universitas Muhammadiyah Bandung.</p>
          <dl className="cert-data">
            <div><dt><Award size={14} /> Judul</dt><dd>{cert.title}</dd></div>
            <div><dt>Nomor sertifikat</dt><dd>{cert.document_number}</dd></div>
            <div><dt>Tanggal terbit</dt><dd>{fmtD(cert.issued_at || cert.signed_at)}</dd></div>
            <div><dt>Kode verifikasi</dt><dd className="mono">{cert.short_code}</dd></div>
            {cert.sha256 && <div><dt>SHA-256 berkas</dt><dd className="mono small">{cert.sha256}</dd></div>}
          </dl>
          {cert.downloadable ? (
            <div className="cert-actions">
              <button className="button primary" onClick={download}><Download size={16} />Unduh sertifikat</button>
              <button className="button ghost" onClick={showPreview} disabled={busy || Boolean(preview)}><Eye size={16} />{busy ? 'Memuat…' : 'Pratinjau'}</button>
            </div>
          ) : <p className="muted small">Berkas sertifikat ini tidak tersedia untuk diunduh publik.</p>}
          {err && <ErrorNote small>{err}</ErrorNote>}
          {preview && <div className="verify-preview cert-preview"><PdfViewer data={preview} page={page} onPageChange={setPage} /></div>}
        </>}
        {revoked && cert && <><ShieldAlert size={44} /><h2>Sertifikat Dicabut</h2><p>{cert.title} · {cert.document_number}</p>{cert.revoked_reason && <p>Alasan: {cert.revoked_reason}</p>}</>}
        {state === 'ok' && cert?.found && !ok && !revoked && <><ShieldAlert size={44} /><h2>Belum terverifikasi</h2><p>Dokumen ini belum berstatus terverifikasi.</p></>}
      </div>
      <p className="muted small cert-foot">SISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG</p>
    </section>
  );
}
