import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import PdfViewer, { type OverlayItem } from '../esign/PdfViewer';
import { namePng, rolePng, sampleQr, textPng } from '../esign/BulkCertificate';
import { DESIGN_PATH, peopleForPeriod, roleLabel, type CertDesign } from '../../lib/bulkCert';
import { sortByJabatan } from '../../lib/jabatan';
import { parsePeriods } from '../../lib/periode';
import { EmptyBox } from '../../components/StateBlocks';
import type { Signer } from '../../types';

/** Pratinjau sertifikat pengurus: hanya melihat (tanpa menerbitkan), dapat dibuka siapa pun yang login. */
export default function SertifikatPratinjau({ signers, periodsRaw, design, initialPeriod }: { signers: Signer[]; periodsRaw: string; design: CertDesign | null; initialPeriod?: string }) {
  const periods = useMemo(() => parsePeriods(periodsRaw), [periodsRaw]);
  const [pname, setPname] = useState(() => (initialPeriod && periods.some((p) => p.name === initialPeriod) ? initialPeriod : periods[0]?.name || ''));
  const periode = periods.find((p) => p.name === pname);
  const people = useMemo(() => (periode ? sortByJabatan(peopleForPeriod(signers, periode)) : []), [periode, signers]);
  const [idx, setIdx] = useState(0);
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [err, setErr] = useState('');
  const [img, setImg] = useState({ name: '', role: '', no: '', noA: 0.1, qr: '' });
  const person = people[Math.min(idx, Math.max(0, people.length - 1))];

  useEffect(() => { setIdx(0); }, [pname]);
  useEffect(() => {
    if (!design || !supabase) return;
    let off = false;
    void supabase.storage.from('templates').download(DESIGN_PATH).then(async (r) => {
      if (off) return;
      if (r.error || !r.data) setErr('Template sertifikat belum dapat dimuat.'); else setPdf(new Uint8Array(await r.data.arrayBuffer()));
    });
    return () => { off = true; };
  }, [design]);
  useEffect(() => {
    if (!design) return;
    let off = false;
    void (async () => {
      const [n, r, t, q] = await Promise.all([namePng(person?.full_name || 'Nama Pengurus'), rolePng(person ? roleLabel(person.position, person.department) : 'Jabatan'), textPng(design.format.replace('{no}', String(idx + 1).padStart(design.digits, '0'))), sampleQr()]);
      if (!off) setImg({ name: n.url, role: r.url, no: t.url, noA: t.height / t.width, qr: q });
    })();
    return () => { off = true; };
  }, [design, person, idx]);

  if (!design) return <section className="panel"><EmptyBox title="Desain sertifikat belum ditetapkan" hint="Super Admin (atau peran yang diizinkan) menetapkan template di mode Desain template." /></section>;
  const items: OverlayItem[] = [
    { id: 'name', page: 1, label: 'Nama', src: img.name, aspect: 220 / 2400, minW: 0.2, maxW: 0.95, ...design.name },
    { id: 'role', page: 1, label: 'Jabatan', src: img.role, aspect: 220 / 2400, minW: 0.2, maxW: 0.95, ...design.role },
    { id: 'no', page: 1, label: 'Nomor', src: img.no, aspect: img.noA, minW: 0.08, maxW: 0.9, ...design.no },
    { id: 'qr', page: 1, label: 'Barcode', src: img.qr, aspect: 1, minW: 0.06, maxW: 0.4, ...design.qr },
  ];
  return (
    <div className="esign">
      <section className="panel esign-stage">
        <div className="panel-head"><div><h3>Pratinjau sertifikat</h3><p>Hanya untuk dilihat. Nomor dan barcode adalah contoh; yang asli dibuat saat sertifikat diterbitkan.</p></div></div>
        <PdfViewer data={pdf} page={1} onPageChange={() => {}} items={pdf && people.length ? items : []} onAspect={() => {}} onItemChange={() => {}} />
        {err && <p className="notice small">{err}</p>}
      </section>
      <div className="esign-side">
        <section className="panel cert-side">
          <div className="panel-head"><div><h3>Pilih pengurus</h3></div></div>
          {!periods.length ? <EmptyBox title="Periode belum diatur" hint="Periode diatur Super Admin di Arsip Lintas Periode." /> : (
            <label className="field">Periode<select value={pname} onChange={(e) => setPname(e.target.value)}>{periods.map((p) => <option key={p.name} value={p.name}>{p.name}{p.jargon ? ` — ${p.jargon}` : ''}</option>)}</select></label>
          )}
          {periode && !people.length && <p className="notice small">Belum ada pengurus pada periode ini.</p>}
          {people.length > 0 && <>
            <label className="field">Pengurus<select value={idx} onChange={(e) => setIdx(Number(e.target.value))}>{people.map((s, i) => <option key={s.id} value={i}>{i + 1}. {s.full_name} — {roleLabel(s.position, s.department)}</option>)}</select></label>
            <div className="btn-row">
              <button type="button" className="button ghost sm" disabled={idx <= 0} onClick={() => setIdx((i) => i - 1)}>‹ Sebelumnya</button>
              <button type="button" className="button ghost sm" disabled={idx >= people.length - 1} onClick={() => setIdx((i) => i + 1)}>Berikutnya ›</button>
            </div>
            <div className="cert-preview">Pengurus {idx + 1} dari {people.length}<b>{person?.full_name}</b>{person ? roleLabel(person.position, person.department) : ''}</div>
          </>}
        </section>
      </div>
    </div>
  );
}
