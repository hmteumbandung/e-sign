import { useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { supabase } from '../../lib/supabase';
import { FileUp, FileSpreadsheet, Trash2 } from 'lucide-react';
import StepCard from './StepCard';
import { useConfirm } from '../../components/useConfirm';
import { makeZip } from '../../lib/zip';
import PdfViewer, { type OverlayItem } from './PdfViewer';
import { buildCertUrl, renderQrBlock, sha256Hex, stampPdf, type StampInfo } from './pdfStamp';
import { wibDate } from './esignUtils';
import { readTable } from '../../lib/exporter';
import { DESIGN_PATH, draftMatches, type CertDesign, nameMismatch, namesFromRows, parseDraft, parseNames, type BulkDraft } from '../../lib/bulkCert';

const CM = 72 / 2.54;
const MAX_PAGES = 300;
type Pos = { x: number; y: number; w: number };
export type { Pos };
/** Mode kepengurusan: satu halaman template dipakai untuk semua pengurus satu periode (nama + jabatan). */
export type BulkPreset = { key: string; label: string; people: { name: string; role: string }[]; design?: CertDesign };
type Props = { user: any; role: string | null; groups?: { id: string; name: string }[]; qrCm?: number; reload: () => void; preset?: BulkPreset };

/** Teks nomor dijadikan gambar PNG, agar yang terlihat di pratinjau sama dengan yang ditempel. */
export async function textPng(text: string) {
  const c = document.createElement('canvas');
  const font = '600 96px "Times New Roman", Times, serif';
  const g = c.getContext('2d')!;
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 16; c.height = 128;
  g.font = font; g.fillStyle = '#000'; g.textBaseline = 'middle'; g.fillText(text, 8, 66);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Gagal membuat teks nomor.'))), 'image/png'));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height, url: c.toDataURL() };
}
/** Nama peserta dijadikan PNG berlebar tetap (teks di tengah, mengecil bila panjang) agar kotak posisinya konsisten untuk semua nama. */
export async function namePng(text: string, basePx = 150, weight = 700) {
  const W = 2400, H = 220;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  let px = basePx;
  const font = (n: number) => `${weight} ${n}px "Times New Roman", Times, serif`;
  g.font = font(px);
  while (px > 40 && g.measureText(text).width > W - 80) { px -= 6; g.font = font(px); }
  g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2 + 6);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Gagal membuat teks nama.'))), 'image/png'));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: W, height: H, url: c.toDataURL() };
}
const draftKey = (uid: string, key = '') => `sh-bulkcert-${uid}${key ? `-${key}` : ''}`;
export const rolePng = (t: string) => namePng(t, 92, 400);
function save(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function sampleQr() {
  const q = await renderQrBlock({ verificationId: '00000000-0000-4000-8000-000000000000', verifyUrl: buildCertUrl('00000000-0000-4000-8000-000000000000'), signerName: '', signerPosition: '', originalSha256: '0'.repeat(64), signedAt: new Date(), documentNumber: '', certificate: true, qrLogo: true, qrLogoPct: 27 }, 1);
  return q.dataUrl;
}
export default function BulkCertificate({ user, role, groups = [], qrCm = 4, reload, preset }: Props) {
  const rep = Boolean(preset); // satu halaman template diulang untuk tiap pengurus
  const fixed = preset?.design || null; // desain tetap dari Super Admin: posisi & berkas tidak dapat diubah
  const { ask, dialog } = useConfirm();
  const [src, setSrc] = useState<Uint8Array | null>(null);
  const [total, setTotal] = useState(0);
  const [size, setSize] = useState({ w: 842, h: 595 });
  const [page, setPage] = useState(1);
  const [title, setTitle] = useState(preset ? `Sertifikat Pengurus ${preset.label}` : '');
  const [groupId, setGroupId] = useState('');
  const [format, setFormat] = useState(fixed?.format || `{no}/SERT/HMTE/${new Date().getFullYear()}`);
  const [start, setStart] = useState(1);
  const [digits, setDigits] = useState(fixed?.digits || 3);
  const [qrPos, setQrPos] = useState<Pos>(fixed?.qr || { x: 0.82, y: 0.72, w: 0.13 });
  const [noPos, setNoPos] = useState<Pos>(fixed?.no || { x: 0.36, y: 0.2, w: 0.28 });
  const [imgs, setImgs] = useState<{ qr: string; no: string; noAspect: number }>({ qr: '', no: '', noAspect: 0.1 });
  const [namePos, setNamePos] = useState<Pos>(fixed?.name || { x: 0.2, y: 0.42, w: 0.6 });
  const [names, setNames] = useState<string[]>(() => preset?.people.map((p) => p.name) || []);
  const roles = preset?.people.map((p) => p.role) || [];
  const [rolePos, setRolePos] = useState<Pos>(fixed?.role || { x: 0.2, y: 0.52, w: 0.6 });
  const [roleImg, setRoleImg] = useState('');
  const [namesText, setNamesText] = useState('');
  const [nameImg, setNameImg] = useState('');
  const [fileName, setFileName] = useState('');
  const [base, setBase] = useState(0); // jumlah sertifikat yang sudah terbit pada sesi sebelumnya
  const [draft, setDraft] = useState<BulkDraft | null>(() => { try { return parseDraft(localStorage.getItem(draftKey(user?.id || '', preset?.key))); } catch { return null; } });
  const nameInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const done = useRef<{ number: string; bytes: Uint8Array }[]>([]);
  const [sessionCount, setCount] = useState(0);
  const count = base + sessionCount;
  const fileInput = useRef<HTMLInputElement>(null);
  const admin = role === 'super_admin' || role === 'admin' || role === 'secretary';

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

  useEffect(() => {
    let off = false;
    if (!names.length) { setNameImg(''); return; }
    void namePng(names[page - 1] || names[0]).then((n) => { if (!off) setNameImg(n.url); });
    return () => { off = true; };
  }, [names, page]);

  useEffect(() => {
    let off = false;
    if (!rep || !roles.length) { setRoleImg(''); return; }
    void rolePng(roles[page - 1] || roles[0]).then((n) => { if (!off) setRoleImg(n.url); });
    return () => { off = true; };
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  // Simpan kemajuan agar dapat dilanjutkan bila halaman ditutup (hanya di peramban ini).
  function persist(published: number) {
    if (!user || !src || !fileName) return;
    const d: BulkDraft = { v: 1, file: fileName, total, title, groupId, format, start, digits, qrPos, noPos, namePos, ...(rep ? { rolePos } : {}), names, published, savedAt: new Date().toISOString() };
    try { localStorage.setItem(draftKey(user.id, preset?.key), JSON.stringify(d)); } catch { /* penyimpanan penuh/diblokir: lewati */ }
    setDraft(d);
  }
  function dropDraft() { try { localStorage.removeItem(draftKey(user?.id || '', preset?.key)); } catch { /* abaikan */ } setDraft(null); setBase(0); }
  function applyDraft(d: BulkDraft) {
    setTitle(d.title); setGroupId(d.groupId); setFormat(d.format); setStart(d.start); setDigits(d.digits);
    setQrPos(d.qrPos); setNoPos(d.noPos); setNamePos(d.namePos); if (d.rolePos) setRolePos(d.rolePos); setNames(d.names); setNamesText(d.names.join('\n'));
  }

  async function loadNames(file?: File) {
    if (!file) return;
    try { const n = namesFromRows(await readTable(file)); setNames(n); setNamesText(n.join('\n')); setMsg(n.length ? '' : 'Tidak ada nama yang terbaca di berkas itu.'); }
    catch (e: any) { setMsg(e?.message || 'Berkas nama tidak dapat dibaca.'); }
  }

  async function open(file?: File) {
    if (!file) return;
    await loadPdf(new Uint8Array(await file.arrayBuffer()), file.name);
  }

  // Desain tetap: berkas template diunduh otomatis dari penyimpanan.
  useEffect(() => {
    if (!fixed || !supabase) return;
    let off = false;
    (async () => {
      const r = await supabase!.storage.from('templates').download(DESIGN_PATH);
      if (off) return;
      if (r.error || !r.data) { setMsg('Berkas template sertifikat belum tersedia. Hubungi Super Admin.'); return; }
      await loadPdf(new Uint8Array(await r.data.arrayBuffer()), 'template-pengurus.pdf');
    })();
    return () => { off = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadPdf(bytes: Uint8Array, fname: string) {
    const file = { name: fname };
    try {
      const pages = (await PDFDocument.load(bytes)).getPageCount();
      const n = rep ? preset!.people.length : pages;
      if (n > MAX_PAGES) { setMsg(`Maksimal ${MAX_PAGES} halaman per proses.`); return; }
      setSrc(bytes); setTotal(n); setPage(1); done.current = []; setCount(0); setMsg(''); setFileName(file.name); setBase(0);
      if (draft && draftMatches(draft, file.name, n)) {
        applyDraft(draft);
        if (fixed) { setQrPos(fixed.qr); setNoPos(fixed.no); setNamePos(fixed.name); setRolePos(fixed.role); }
        if (draft.published > 0) {
          // pastikan nomor yang dianggap terbit memang ada di database
          const nums = Array.from({ length: draft.published }, (_, i) => draft.format.replace('{no}', String(draft.start + i).padStart(draft.digits, '0')));
          let found = 0;
          for (let i = 0; i < nums.length && supabase; i += 50) {
            const r = await supabase.from('documents').select('document_number').in('document_number', nums.slice(i, i + 50));
            found += r.data?.length || 0;
          }
          if (found === draft.published) { setBase(draft.published); setMsg(`Melanjutkan: ${draft.published} dari ${n} sertifikat sudah terbit sebelumnya. Penerbitan dilanjutkan dari nomor ${nums.length ? draft.format.replace('{no}', String(draft.start + draft.published).padStart(draft.digits, '0')) : ''}.`); }
          else setMsg(`Draf ditemukan, tetapi hanya ${found} dari ${draft.published} nomor yang ada di database. Periksa Manajemen Dokumen sebelum menerbitkan; pengaturan dipulihkan, kemajuan diulang dari awal.`);
        } else setMsg('Pengaturan terakhir dipulihkan.');
      }
    } catch { setMsg('PDF tidak dapat dibaca (mungkin terproteksi).'); }
  }

  async function run() {
    if (!supabase || !src) return;
    const numbers = Array.from({ length: total }, (_, i) => numberAt(i));
    const rest = numbers.slice(base + done.current.length);
    const ok = await ask({ title: 'Terbitkan sertifikat massal?', confirmLabel: 'Terbitkan', body: <><b>{rest.length}</b> sertifikat akan diarsipkan dengan nomor <b>{rest[0]}</b> sampai <b>{rest[rest.length - 1]}</b>, masing-masing dengan barcode sendiri.</> });
    if (!ok) return;
    setMsg(''); setBusy('Memeriksa nomor…');
    persist(base + done.current.length);
    try {
      for (let i = 0; i < rest.length; i += 50) {
        const dup = await supabase.from('documents').select('document_number').in('document_number', rest.slice(i, i + 50)).limit(1);
        if (dup.error) throw dup.error;
        if (dup.data.length) throw new Error(`Nomor ${dup.data[0].document_number} sudah dipakai. Ubah nomor awal.`);
      }
      const source = await PDFDocument.load(src);
      for (let i = base + done.current.length; i < total; i++) {
        setBusy(`Memproses ${i + 1} dari ${total}…`);
        const one = await PDFDocument.create();
        const [pg] = await one.copyPages(source, [rep ? 0 : i]);
        one.addPage(pg);
        let original = await one.save();
        const id = crypto.randomUUID();
        const at = new Date();
        if (names[i]) { // nama peserta ditempel lebih dulu pada halaman
          const nm = await namePng(names[i]);
          const pre = await stampPdf(original, nm, null, { page: 1, sig: namePos, qr: qrPos, qrAspect: 1 }, infoFor(id, numbers[i], '0'.repeat(64), at));
          original = pre.bytes;
        }
        if (rep && roles[i]) { // jabatan di bawah nama
          const rl = await rolePng(roles[i]);
          const pre2 = await stampPdf(original, rl, null, { page: 1, sig: rolePos, qr: qrPos, qrAspect: 1 }, infoFor(id, numbers[i], '0'.repeat(64), at));
          original = pre2.bytes;
        }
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
          signature_position: placement, document_number: numbers[i], title: names[i] ? `${title.trim()} — ${names[i]}` : title.trim(), signer_name: null, verification_id: id, letter_type: '16', ...(groupId ? { group_id: groupId } : {}),
        });
        if (ins.error) { await supabase.storage.from('documents').remove([path]); throw ins.error; }
        done.current.push({ number: numbers[i], bytes: out.bytes });
        setCount(done.current.length);
        persist(i + 1);
      }
      setMsg(`${total} sertifikat terbit.${base ? ` Unduhan hanya memuat ${done.current.length} sertifikat sesi ini; sisanya ada di Manajemen Dokumen.` : ' Unduh hasilnya di bawah.'}`);
      dropDraft();
    } catch (e: any) {
      setMsg(`Berhenti setelah ${base + done.current.length} sertifikat (kemajuan tersimpan, pilih PDF yang sama untuk melanjutkan): ${e?.message || e}`);
    }
    setBusy(''); reload();
  }

  async function downloadPdf() {
    const all = await PDFDocument.create();
    for (const d of done.current) { const s = await PDFDocument.load(d.bytes); const [p] = await all.copyPages(s, [0]); all.addPage(p); }
    save(await all.save(), 'sertifikat-massal.pdf', 'application/pdf');
  }
  const downloadZip = () => save(makeZip(done.current.map((d) => ({ name: `${d.number.replace(/[\\/:*?"<>|]+/g, '-')}.pdf`, data: d.bytes }))), 'sertifikat-massal.zip', 'application/zip');

  if (!user || !admin) return <section className="panel"><p className="notice">Sertifikat massal hanya untuk akun Admin, Super Admin, atau Sekretaris yang sudah login.</p></section>;

  const vp = rep ? 1 : page; // halaman PDF yang tampil (mode kepengurusan: selalu halaman template)
  const items: OverlayItem[] = [
    { id: 'no', page: vp, label: 'Nomor', src: imgs.no, aspect: imgs.noAspect, minW: 0.08, maxW: 0.9, ...noPos },
    ...(names.length ? [{ id: 'name', page: vp, label: 'Nama', src: nameImg, aspect: 220 / 2400, minW: 0.2, maxW: 0.95, ...namePos }] : []),
    ...(rep && roleImg ? [{ id: 'role', page: vp, label: 'Jabatan', src: roleImg, aspect: 220 / 2400, minW: 0.2, maxW: 0.95, ...rolePos }] : []),
    { id: 'qr', page: vp, label: 'Barcode', src: imgs.qr, aspect: 1, minW: 0.06, maxW: 0.4, ...qrPos },
  ];
  const locked = Boolean(busy) || count > 0; // setelah mulai, pengaturan dikunci agar hasil seragam
  const valid = src && title.trim() && format.includes('{no}') && start >= 0;

  return (
    <div className="esign">
      {dialog}
      <section className="panel esign-stage" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!locked) void open(e.dataTransfer.files?.[0]); }}>
        <div className="panel-head"><div><h3>Pratinjau &amp; posisi</h3>
          <p>{rep ? (src ? 'Seret nama, jabatan, nomor, dan barcode ke posisinya. Berlaku untuk semua pengurus.' : 'Unggah PDF template (halaman pertama dipakai untuk semua pengurus).') : src ? 'Seret nomor dan barcode ke posisinya. Berlaku untuk semua halaman.' : 'Unggah PDF sertifikat: satu halaman menjadi satu sertifikat.'}</p></div></div>
        {rep && src && <div className="btn-row"><button type="button" className="button ghost sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>‹ Sebelumnya</button><span className="muted small">Pengurus {page} dari {total}: <b>{names[page - 1]}</b></span><button type="button" className="button ghost sm" disabled={page >= total} onClick={() => setPage((p) => Math.min(total, p + 1))}>Berikutnya ›</button></div>}
        <PdfViewer data={src} page={vp} onPageChange={rep ? () => {} : setPage} items={src && !locked ? items : []}
          onAspect={(_r, w, h) => { if (w !== size.w || h !== size.h) { setSize({ w, h }); const qw = Math.min(0.3, (qrCm * CM) / w); if (!count && !fixed) setQrPos({ x: 0.95 - qw, y: 0.95 - (qw * w) / h, w: qw }); } }}
          readOnly={Boolean(fixed)} onItemChange={(id, p) => fixed ? undefined : (id === 'qr' ? setQrPos : id === 'name' ? setNamePos : id === 'role' ? setRolePos : setNoPos)((o) => ({ ...o, ...p }))} />
      </section>

      <div className="esign-side">
        {draft && !src && draft.published > 0 && draft.published < draft.total && (
          <p className="notice small" role="status">Ada proses yang belum selesai: <b>{draft.published}</b> dari <b>{draft.total}</b> sertifikat sudah terbit (berkas <b>{draft.file}</b>). Pilih PDF yang sama untuk melanjutkan. <button type="button" className="button ghost sm" onClick={dropDraft}>Hapus draf</button></p>
        )}
        {fixed ? <StepCard n={1} title="Desain sertifikat" done={Boolean(src)}><p className="muted small">Memakai desain tetap yang ditetapkan Super Admin (template, posisi nama, jabatan, nomor, dan barcode).{!src && ' Memuat template…'}</p></StepCard> :
        <StepCard n={1} title="Dokumen PDF" done={Boolean(src)}>
          <input ref={fileInput} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" className="button primary" disabled={locked} onClick={() => fileInput.current?.click()}><FileUp size={16} />{src ? 'Ganti PDF' : 'Pilih PDF'}</button>
          {src && <p className="muted small">{rep ? `${total} pengurus = ${total} sertifikat (halaman 1 dipakai sebagai template)` : `${total} halaman = ${total} sertifikat`}</p>}
        </StepCard>}

        {rep ? <StepCard n={2} title={`Pengurus ${preset!.label}`} done>
          <p className="muted small">{names.length} pengurus dengan nama dan jabatannya diambil dari Database Pengurus periode ini. Perubahan data dilakukan di Database Pengurus atau Arsip Lintas Periode.</p>
        </StepCard> :
        <StepCard n={2} title="Nama peserta (opsional)" done={names.length > 0}>
          <input ref={nameInput} type="file" accept=".xlsx,.csv,.txt,.tsv" hidden onChange={(e) => { void loadNames(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="btn-row">
            <button type="button" className="button light" disabled={locked} onClick={() => nameInput.current?.click()}><FileSpreadsheet size={16} />Impor dari Excel/CSV</button>
            {names.length > 0 && <button type="button" className="button ghost" disabled={locked} onClick={() => { setNames([]); setNamesText(''); }}><Trash2 size={15} />Kosongkan</button>}
          </div>
          <label className="field">Atau tempel nama (satu per baris, urut sesuai halaman)<textarea rows={4} value={namesText} disabled={locked} onChange={(e) => { setNamesText(e.target.value); setNames(parseNames(e.target.value)); }} placeholder={'Ani Wijaya\nBudi Santoso'} /></label>
          {names.length > 0 && <p className="muted small">{names.length} nama. Halaman {page}: <b>{names[page - 1] || '(tanpa nama)'}</b>. Seret kotak “Nama” di pratinjau ke posisinya.</p>}
          {nameMismatch(names, total) && <p className="notice small">{nameMismatch(names, total)}</p>}
        </StepCard>}

        <StepCard n={3} title="Penomoran otomatis" done={format.includes('{no}')}>
          <label className="field">Format nomor ({'{no}'} = urutan)<input value={format} disabled={locked} onChange={(e) => setFormat(e.target.value)} /></label>
          <div className="size-grid">
            <label className="field">Nomor awal<input type="number" min={0} value={start} disabled={locked} onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} /></label>
            <label className="field">Jumlah digit<input type="number" min={1} max={6} value={digits} disabled={locked} onChange={(e) => setDigits(Math.min(6, Math.max(1, Number(e.target.value) || 1)))} /></label>
          </div>
          <p className="notice small">{numberAt(0)}{total > 1 && ` s.d. ${numberAt(total - 1)}`}</p>
        </StepCard>

        <StepCard n={4} title="Data sertifikat & terbitkan" done={count > 0 && count === total}>
          <label className="field">Perihal<input value={title} disabled={locked} onChange={(e) => setTitle(e.target.value)} placeholder={rep ? `Sertifikat Pengurus ${preset!.label}` : 'Sertifikat Peserta …'} /></label>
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
