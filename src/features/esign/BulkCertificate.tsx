import { useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { supabase } from '../../lib/supabase';
import { FileUp } from 'lucide-react';
import StepCard from './StepCard';
import { useConfirm } from '../../components/useConfirm';
import { makeZip } from '../../lib/zip';
import PdfViewer, { type OverlayItem } from './PdfViewer';
import { buildCertUrl, renderQrBlock, sha256Hex, stampPdf, type StampInfo } from './pdfStamp';
import { wibDate } from './esignUtils';

const CM = 72 / 2.54;
const MAX_PAGES = 300;
type Pos = { x: number; y: number; w: number };
type Props = { user: any; role: string | null; groups?: { id: string; name: string }[]; qrCm?: number; reload: () => void };

/** Teks nomor dijadikan gambar PNG, agar yang terlihat di pratinjau sama dengan yang ditempel. */
async function textPng(text: string) {
  const c = document.createElement('canvas');
  const font = '600 96px "Times New Roman", Times, serif';
  const g = c.getContext('2d')!;
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 16; c.height = 128;
  g.font = font; g.fillStyle = '#000'; g.textBaseline = 'middle'; g.fillText(text, 8, 66);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Gagal membuat teks nomor.'))), 'image/png'));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height, url: c.toDataURL() };
}
function save(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function BulkCertificate({ user, role, groups = [], qrCm = 4, reload }: Props) {
  const { ask, dialog } = useConfirm();
  const [src, setSrc] = useState<Uint8Array | null>(null);
  const [total, setTotal] = useState(0);
  const [size, setSize] = useState({ w: 842, h: 595 });
  const [page, setPage] = useState(1);
  const [title, setTitle] = useState('');
  const [groupId, setGroupId] = useState('');
  const [format, setFormat] = useState(`{no}/SERT/HMTE/${new Date().getFullYear()}`);
  const [start, setStart] = useState(1);
  const [digits, setDigits] = useState(3);
  const [qrPos, setQrPos] = useState<Pos>({ x: 0.82, y: 0.72, w: 0.13 });
  const [noPos, setNoPos] = useState<Pos>({ x: 0.36, y: 0.2, w: 0.28 });
  const [imgs, setImgs] = useState<{ qr: string; no: string; noAspect: number }>({ qr: '', no: '', noAspect: 0.1 });
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const done = useRef<{ number: string; bytes: Uint8Array }[]>([]);
  const [count, setCount] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const admin = role === 'super_admin' || role === 'admin';

  const numberAt = (i: number) => format.replace('{no}', String(start + i).padStart(digits, '0'));
  const infoFor = (id: string, number: string, sha: string, at: Date): StampInfo => ({ verificationId: id, verifyUrl: buildCertUrl(id), signerName: '', signerPosition: '', originalSha256: sha, signedAt: at, documentNumber: number, certificate: true, qrLogo: true, qrLogoPct: 27 });

  useEffect(() => {
    let off = false;
    (async () => {
      const t = await textPng(numberAt(page - 1));
      const q = await renderQrBlock(infoFor('00000000-0000-4000-8000-000000000000', '', '0'.repeat(64), new Date()), 1);
      if (!off) setImgs({ qr: q.dataUrl, no: t.url, noAspect: t.height / t.width });
    })();
    return () => { off = true; };
  }, [format, start, digits, page]); // eslint-disable-line react-hooks/exhaustive-deps

  async function open(file?: File) {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const n = (await PDFDocument.load(bytes)).getPageCount();
      if (n > MAX_PAGES) { setMsg(`Maksimal ${MAX_PAGES} halaman per proses.`); return; }
      setSrc(bytes); setTotal(n); setPage(1); done.current = []; setCount(0); setMsg('');
    } catch { setMsg('PDF tidak dapat dibaca (mungkin terproteksi).'); }
  }

  async function run() {
    if (!supabase || !src) return;
    const numbers = Array.from({ length: total }, (_, i) => numberAt(i));
    const rest = numbers.slice(done.current.length);
    const ok = await ask({ title: 'Terbitkan sertifikat massal?', confirmLabel: 'Terbitkan', body: <><b>{rest.length}</b> sertifikat akan diarsipkan dengan nomor <b>{rest[0]}</b> sampai <b>{rest[rest.length - 1]}</b>, masing-masing dengan barcode sendiri.</> });
    if (!ok) return;
    setMsg(''); setBusy('Memeriksa nomor…');
    try {
      for (let i = 0; i < rest.length; i += 50) {
        const dup = await supabase.from('documents').select('document_number').in('document_number', rest.slice(i, i + 50)).limit(1);
        if (dup.error) throw dup.error;
        if (dup.data.length) throw new Error(`Nomor ${dup.data[0].document_number} sudah dipakai. Ubah nomor awal.`);
      }
      const source = await PDFDocument.load(src);
      for (let i = done.current.length; i < total; i++) {
        setBusy(`Memproses ${i + 1} dari ${total}…`);
        const one = await PDFDocument.create();
        const [pg] = await one.copyPages(source, [i]);
        one.addPage(pg);
        const original = await one.save();
        const id = crypto.randomUUID();
        const at = new Date();
        const info = infoFor(id, numbers[i], await sha256Hex(original), at);
        const no = await textPng(numbers[i]);
        const placement = { page: 1, sig: noPos, qr: qrPos, qrAspect: 1 };
        const out = await stampPdf(original, no, await renderQrBlock(info, 1), placement, info);
        if (out.bytes.length > 10 * 1024 * 1024) throw new Error(`Halaman ${i + 1} melebihi 10 MB. Kompres PDF-nya.`);
        const path = `${id}-signed.pdf`;
        const up = await supabase.storage.from('documents').upload(path, new Blob([out.bytes as BlobPart], { type: 'application/pdf' }), { contentType: 'application/pdf' });
        if (up.error) throw up.error;
        const ins = await supabase.from('documents').insert({
          status: 'verified', sha256: out.sha256, original_sha256: info.originalSha256, file_path: path, issued_at: wibDate(at), signed_at: at.toISOString(),
          signature_position: placement, document_number: numbers[i], title: title.trim(), signer_name: null, verification_id: id, letter_type: '16', ...(groupId ? { group_id: groupId } : {}),
        });
        if (ins.error) { await supabase.storage.from('documents').remove([path]); throw ins.error; }
        done.current.push({ number: numbers[i], bytes: out.bytes });
        setCount(done.current.length);
      }
      setMsg(`${total} sertifikat terbit. Unduh hasilnya di bawah.`);
    } catch (e: any) {
      setMsg(`Berhenti setelah ${done.current.length} sertifikat: ${e?.message || e}`);
    }
    setBusy(''); reload();
  }

  async function downloadPdf() {
    const all = await PDFDocument.create();
    for (const d of done.current) { const s = await PDFDocument.load(d.bytes); const [p] = await all.copyPages(s, [0]); all.addPage(p); }
    save(await all.save(), 'sertifikat-massal.pdf', 'application/pdf');
  }
  const downloadZip = () => save(makeZip(done.current.map((d) => ({ name: `${d.number.replace(/[\\/:*?"<>|]+/g, '-')}.pdf`, data: d.bytes }))), 'sertifikat-massal.zip', 'application/zip');

  if (!user || !admin) return <section className="panel"><p className="notice">Sertifikat massal hanya untuk akun Admin atau Super Admin yang sudah login.</p></section>;

  const items: OverlayItem[] = [
    { id: 'no', page, label: 'Nomor', src: imgs.no, aspect: imgs.noAspect, minW: 0.08, maxW: 0.9, ...noPos },
    { id: 'qr', page, label: 'Barcode', src: imgs.qr, aspect: 1, minW: 0.06, maxW: 0.4, ...qrPos },
  ];
  const locked = Boolean(busy) || count > 0; // setelah mulai, pengaturan dikunci agar hasil seragam
  const valid = src && title.trim() && format.includes('{no}') && start >= 0;

  return (
    <div className="esign">
      {dialog}
      <section className="panel esign-stage" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!locked) void open(e.dataTransfer.files?.[0]); }}>
        <div className="panel-head"><div><h3>Pratinjau &amp; posisi</h3>
          <p>{src ? 'Seret nomor dan barcode ke posisinya. Berlaku untuk semua halaman.' : 'Unggah PDF sertifikat: satu halaman menjadi satu sertifikat.'}</p></div></div>
        <PdfViewer data={src} page={page} onPageChange={setPage} items={src && !locked ? items : []}
          onAspect={(_r, w, h) => { if (w !== size.w || h !== size.h) { setSize({ w, h }); const qw = Math.min(0.3, (qrCm * CM) / w); if (!count) setQrPos({ x: 0.95 - qw, y: 0.95 - (qw * w) / h, w: qw }); } }}
          onItemChange={(id, p) => (id === 'qr' ? setQrPos : setNoPos)((o) => ({ ...o, ...p }))} />
      </section>

      <div className="esign-side">
        <StepCard n={1} title="Dokumen PDF" done={Boolean(src)}>
          <input ref={fileInput} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" className="button primary" disabled={locked} onClick={() => fileInput.current?.click()}><FileUp size={16} />{src ? 'Ganti PDF' : 'Pilih PDF'}</button>
          {src && <p className="muted small">{total} halaman = {total} sertifikat</p>}
        </StepCard>

        <StepCard n={2} title="Penomoran otomatis" done={format.includes('{no}')}>
          <label className="field">Format nomor ({'{no}'} = urutan)<input value={format} disabled={locked} onChange={(e) => setFormat(e.target.value)} /></label>
          <div className="size-grid">
            <label className="field">Nomor awal<input type="number" min={0} value={start} disabled={locked} onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} /></label>
            <label className="field">Jumlah digit<input type="number" min={1} max={6} value={digits} disabled={locked} onChange={(e) => setDigits(Math.min(6, Math.max(1, Number(e.target.value) || 1)))} /></label>
          </div>
          <p className="notice small">{numberAt(0)}{total > 1 && ` s.d. ${numberAt(total - 1)}`}</p>
        </StepCard>

        <StepCard n={3} title="Data sertifikat & terbitkan" done={count > 0 && count === total}>
          <label className="field">Perihal<input value={title} disabled={locked} onChange={(e) => setTitle(e.target.value)} placeholder="Sertifikat Peserta …" /></label>
          {groups.length > 0 && <label className="field">Badan/Departemen<select value={groupId} disabled={locked} onChange={(e) => setGroupId(e.target.value)}><option value="">Pilih…</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
          {(count < total || !total) && <button type="button" className="button primary" disabled={!valid || Boolean(busy) || (groups.length > 0 && !groupId)} onClick={run}>{busy || (count ? 'Lanjutkan' : 'Terbitkan semua')}</button>}
          {!count && !busy && <p className="muted small">{[!src && 'PDF', !title.trim() && 'perihal', groups.length > 0 && !groupId && 'badan/departemen'].filter(Boolean).join(', ').replace(/^(.+)$/, 'Lengkapi: $1.')}</p>}
          {count > 0 && !busy && <><button type="button" className="button dark" onClick={downloadPdf}>Unduh PDF gabungan</button><button type="button" className="button ghost" onClick={downloadZip}>Unduh ZIP</button></>}
          {msg && <p className="notice small" role="status">{msg}</p>}
        </StepCard>
      </div>
    </div>
  );
}
