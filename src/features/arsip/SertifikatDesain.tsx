import { useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { FileUp, Save } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../components/Toast';
import { ErrorNote } from '../../components/StateBlocks';
import PdfViewer, { type OverlayItem } from '../esign/PdfViewer';
import { namePng, rolePng, sampleQr, textPng, type Pos } from '../esign/BulkCertificate';
import { DESIGN_PATH, parseDesign, type CertDesign } from '../../lib/bulkCert';

const DEF: CertDesign = { v: 1, name: { x: 0.2, y: 0.42, w: 0.6 }, role: { x: 0.2, y: 0.52, w: 0.6 }, no: { x: 0.36, y: 0.2, w: 0.28 }, qr: { x: 0.82, y: 0.72, w: 0.13 }, format: `{no}/SERT/HMTE/${new Date().getFullYear()}`, digits: 3 };

/** Super Admin: unggah PDF template sekali dan tetapkan posisi nama, jabatan, nomor, dan barcode. */
export default function SertifikatDesain({ raw, qrCm = 4, reload }: { raw: string; qrCm?: number; reload: () => void | Promise<void> }) {
  const { notify } = useToast();
  const saved = parseDesign(raw);
  const [d, setD] = useState<CertDesign>(saved || DEF);
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [size, setSize] = useState({ w: 842, h: 595 });
  const [imgs, setImgs] = useState({ name: '', role: '', no: '', noA: 0.1, qr: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false); // berkas baru dipilih
  const input = useRef<HTMLInputElement>(null);
  const first = useRef(true);

  // tampilkan template yang tersimpan
  useEffect(() => {
    if (!saved || !supabase) return;
    let off = false;
    void supabase.storage.from('templates').download(DESIGN_PATH).then(async (r) => { if (!off && r.data) setPdf(new Uint8Array(await r.data.arrayBuffer())); });
    return () => { off = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let off = false;
    void (async () => {
      const [n, r, t, q] = await Promise.all([namePng('Nama Lengkap Pengurus'), rolePng('Ketua Umum'), textPng(d.format.replace('{no}', '1'.padStart(d.digits, '0'))), sampleQr()]);
      if (!off) setImgs({ name: n.url, role: r.url, no: t.url, noA: t.height / t.width, qr: q });
    })();
    return () => { off = true; };
  }, [d.format, d.digits]);

  async function pick(f?: File) {
    if (!f) return;
    setErr('');
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      await PDFDocument.load(b);
      if (b.length > 5 * 1024 * 1024) throw new Error('Maksimal 5 MB. Kompres PDF-nya.');
      setPdf(b); setChanged(true);
    } catch (e: any) { setErr(e?.message || 'PDF tidak dapat dibaca.'); }
  }

  async function save() {
    if (!supabase || !pdf) return;
    setBusy(true); setErr('');
    try {
      if (changed || !saved) {
        const up = await supabase.storage.from('templates').upload(DESIGN_PATH, new Blob([pdf as BlobPart], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: true });
        if (up.error) throw new Error(`${up.error.message} (jalankan supabase/update-v19-sertifikat-pengurus.sql agar bucket menerima PDF)`);
      }
      const value = JSON.stringify({ ...d, updatedAt: new Date().toISOString() });
      const r = await supabase.from('app_settings').upsert([{ key: 'cert_pengurus', value }]).select('key');
      if (r.error || !r.data?.length) throw new Error(r.error?.message || 'Tidak tersimpan (akses ditolak).');
      notify('Desain sertifikat pengurus disimpan.', 'success');
      setChanged(false);
      await reload();
    } catch (e: any) { setErr(e?.message || 'Gagal menyimpan.'); }
    setBusy(false);
  }

  const set = (k: 'name' | 'role' | 'no' | 'qr', p: Partial<Pos>) => { first.current = false; setD((o) => ({ ...o, [k]: { ...o[k], ...p } })); };
  const items: OverlayItem[] = [
    { id: 'name', page: 1, label: 'Nama', src: imgs.name, aspect: 220 / 2400, minW: 0.2, maxW: 0.95, ...d.name },
    { id: 'role', page: 1, label: 'Jabatan', src: imgs.role, aspect: 220 / 2400, minW: 0.2, maxW: 0.95, ...d.role },
    { id: 'no', page: 1, label: 'Nomor', src: imgs.no, aspect: imgs.noA, minW: 0.08, maxW: 0.9, ...d.no },
    { id: 'qr', page: 1, label: 'Barcode', src: imgs.qr, aspect: 1, minW: 0.06, maxW: 0.4, ...d.qr },
  ];

  return (
    <div className="esign">
      <section className="panel esign-stage">
        <div className="panel-head"><div><h3>Desain sertifikat pengurus</h3><p>{pdf ? 'Seret nama, jabatan, nomor, dan barcode ke posisinya. Desain ini dipakai untuk semua periode.' : 'Unggah PDF template (satu halaman, tanpa nama/jabatan).'}</p></div></div>
        <PdfViewer data={pdf} page={1} onPageChange={() => {}} items={pdf ? items : []}
          onAspect={(_r, w, h) => { if (w !== size.w || h !== size.h) { setSize({ w, h }); if (!saved && first.current) { const qw = Math.min(0.3, (qrCm * 72 / 2.54) / w); setD((o) => ({ ...o, qr: { x: 0.95 - qw, y: 0.95 - (qw * w) / h, w: qw } })); } } }}
          onItemChange={(id, p) => { setChanged((c) => c); set(id as 'name', p); }} />
      </section>
      <div className="esign-side">
        <section className="panel cert-side">
          <div className="panel-head"><div><h3>Template &amp; penomoran</h3><p>Diatur sekali, dipakai semua periode.</p></div></div>
          <ol className="cert-steps">
            <li>Unggah PDF template (1 halaman, tanpa nama/jabatan).</li>
            <li>Seret nama, jabatan, nomor, dan barcode di pratinjau.</li>
            <li>Atur format nomor, lalu simpan.</li>
          </ol>
          <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" className={pdf ? 'button light' : 'button primary'} onClick={() => input.current?.click()}><FileUp size={16} />{pdf ? 'Ganti PDF template' : 'Pilih PDF template'}</button>
          <div className="cert-grid">
            <label className="field">Format nomor bawaan
              <input value={d.format} onChange={(e) => setD((o) => ({ ...o, format: e.target.value }))} placeholder="{no}/SERT/HMTE/2026" />
              <small>Tulis <code>{'{no}'}</code> di tempat urutan nomor. Contoh: <code>{'{no}/SERT/HMTE/2026'}</code></small>
            </label>
            <label className="field">Digit
              <input type="number" min={1} max={6} value={d.digits} onChange={(e) => setD((o) => ({ ...o, digits: Math.min(6, Math.max(1, Number(e.target.value) || 1)) }))} />
              <small>Mis. 3 → 001</small>
            </label>
          </div>
          <div className="cert-preview">Contoh nomor pertama<b>{d.format.includes('{no}') ? d.format.replace('{no}', '1'.padStart(d.digits, '0')) : 'Format harus memuat {no}'}</b></div>
          <button type="button" className="button dark" disabled={!pdf || busy || !d.format.includes('{no}')} onClick={save}><Save size={16} />{busy ? 'Menyimpan…' : 'Simpan desain'}</button>
          {err && <ErrorNote>{err}</ErrorNote>}
          <p className="muted small" style={{ margin: 0 }}>Hanya Super Admin yang dapat mengubah desain. Admin dan Sekretaris memakai desain ini saat mencetak.</p>
        </section>
      </div>
    </div>
  );
}
