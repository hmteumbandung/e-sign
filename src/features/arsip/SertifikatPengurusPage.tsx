import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import BulkCertificate, { type BulkPreset } from '../esign/BulkCertificate';
import SertifikatDesain from './SertifikatDesain';
import SertifikatPratinjau from './SertifikatPratinjau';
import { canCert, parseCertAccess } from '../../lib/certAccess';
import { parsePeriods } from '../../lib/periode';
import { parseDesign, peopleForPeriod, roleLabel } from '../../lib/bulkCert';
import { sortByJabatan } from '../../lib/jabatan';
import { EmptyBox } from '../../components/StateBlocks';
import type { DocGroup, Signer } from '../../types';

type Props = { signers: Signer[]; groups: DocGroup[]; periodsRaw: string; designRaw: string; accessRaw?: string; user: any; role: string | null; qrCm?: number; reload: () => void | Promise<void> };

/** Menu Sertifikat Pengurus: desain tetap dari Super Admin; Admin/Sekretaris memilih periode lalu menerbitkan. */
export default function SertifikatPengurusPage({ signers, groups, periodsRaw, designRaw, accessRaw = '', user, role, qrCm, reload }: Props) {
  const periods = useMemo(() => parsePeriods(periodsRaw), [periodsRaw]);
  const design = useMemo(() => parseDesign(designRaw), [designRaw]);
  const [sp] = useSearchParams();
  const access = useMemo(() => parseCertAccess(accessRaw), [accessRaw]);
  const canPrint = canCert(role, 'print', access), canDesign = canCert(role, 'design', access);
  type Mode = 'pratinjau' | 'cetak' | 'desain';
  const first: Mode = sp.get('periode') && canPrint ? 'cetak' : canDesign && !design ? 'desain' : canPrint ? 'cetak' : 'pratinjau';
  const [tab, setTab] = useState<Mode>(first);
  const mode: Mode = tab === 'desain' && !canDesign ? 'pratinjau' : tab === 'cetak' && !canPrint ? 'pratinjau' : tab;
  const [name, setName] = useState(() => { const q = sp.get('periode'); return q && periods.some((p) => p.name === q) ? q : periods[0]?.name || ''; });
  const periode = periods.find((p) => p.name === name);
  const preset = useMemo<BulkPreset | null>(() => {
    if (!periode) return null;
    const people = sortByJabatan(peopleForPeriod(signers, periode)).map((s) => ({ name: s.full_name, role: roleLabel(s.position, s.department) }));
    return { key: `periode-${periode.name}`, label: periode.jargon ? `${periode.jargon} (${periode.name})` : periode.name, people, ...(design ? { design } : {}) };
  }, [periode, signers, design]);

  return (
    <>
      <div className="seg" role="tablist" aria-label="Mode">
        <button type="button" role="tab" aria-selected={mode === 'pratinjau'} className={mode === 'pratinjau' ? 'on' : ''} onClick={() => setTab('pratinjau')}>Pratinjau</button>
        {canPrint && <button type="button" role="tab" aria-selected={mode === 'cetak'} className={mode === 'cetak' ? 'on' : ''} onClick={() => setTab('cetak')}>Cetak</button>}
        {canDesign && <button type="button" role="tab" aria-selected={mode === 'desain'} className={mode === 'desain' ? 'on' : ''} onClick={() => setTab('desain')}>Desain template</button>}
      </div>
      {mode === 'pratinjau' && <SertifikatPratinjau signers={signers} periodsRaw={periodsRaw} design={design} initialPeriod={sp.get('periode') || undefined} />}
      {mode === 'desain' && <SertifikatDesain raw={designRaw} qrCm={qrCm} reload={reload} />}
      {mode === 'cetak' && (
        <>
          <section className="panel">
            <div className="panel-head"><div><h3>Sertifikat Pengurus</h3><p>{design ? 'Pilih periode; 1 pengurus = 1 sertifikat (nama + jabatan) dengan desain tetap dari Super Admin.' : 'Desain tetap belum ditetapkan Super Admin, jadi unggah PDF template secara manual.'}</p></div></div>
            {!periods.length ? <EmptyBox title="Periode belum diatur" hint="Super Admin mengatur periode di Arsip Lintas Periode." /> : (
              <label className="field">Periode<select value={name} onChange={(e) => setName(e.target.value)}>{periods.map((p) => <option key={p.name} value={p.name}>{p.name}{p.jargon ? ` — ${p.jargon}` : ''} ({peopleForPeriod(signers, p).length} pengurus)</option>)}</select></label>
            )}
          </section>
          {preset && !preset.people.length && <section className="panel"><EmptyBox title="Belum ada pengurus pada periode ini" hint="Impor pengurus (Excel) dari folder periode di Arsip Lintas Periode." /></section>}
          {preset && preset.people.length > 0 && <BulkCertificate key={`${preset.key}-${design ? 'd' : 'm'}`} user={user} role={role} groups={groups} qrCm={qrCm} reload={() => void reload()} preset={preset} />}
        </>
      )}
    </>
  );
}
