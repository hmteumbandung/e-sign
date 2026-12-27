import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import BulkCertificate, { type BulkPreset } from '../esign/BulkCertificate';
import SertifikatDesain from './SertifikatDesain';
import { parsePeriods } from '../../lib/periode';
import { parseDesign, peopleForPeriod, roleLabel } from '../../lib/bulkCert';
import { sortByJabatan } from '../../lib/jabatan';
import { EmptyBox } from '../../components/StateBlocks';
import type { DocGroup, Signer } from '../../types';

type Props = { signers: Signer[]; groups: DocGroup[]; periodsRaw: string; designRaw: string; user: any; role: string | null; qrCm?: number; reload: () => void | Promise<void> };

/** Menu Sertifikat Pengurus: desain tetap dari Super Admin; Admin/Sekretaris memilih periode lalu menerbitkan. */
export default function SertifikatPengurusPage({ signers, groups, periodsRaw, designRaw, user, role, qrCm, reload }: Props) {
  const periods = useMemo(() => parsePeriods(periodsRaw), [periodsRaw]);
  const design = useMemo(() => parseDesign(designRaw), [designRaw]);
  const [sp] = useSearchParams();
  const isSA = role === 'super_admin';
  const [tab, setTab] = useState<'cetak' | 'desain'>(isSA && !design ? 'desain' : 'cetak');
  const [name, setName] = useState(() => { const q = sp.get('periode'); return q && periods.some((p) => p.name === q) ? q : periods[0]?.name || ''; });
  const periode = periods.find((p) => p.name === name);
  const preset = useMemo<BulkPreset | null>(() => {
    if (!periode) return null;
    const people = sortByJabatan(peopleForPeriod(signers, periode)).map((s) => ({ name: s.full_name, role: roleLabel(s.position, s.department) }));
    return { key: `periode-${periode.name}`, label: periode.jargon ? `${periode.jargon} (${periode.name})` : periode.name, people, ...(design ? { design } : {}) };
  }, [periode, signers, design]);

  return (
    <>
      {isSA && <div className="seg" role="tablist" aria-label="Mode"><button type="button" role="tab" aria-selected={tab === 'cetak'} className={tab === 'cetak' ? 'on' : ''} onClick={() => setTab('cetak')}>Cetak</button><button type="button" role="tab" aria-selected={tab === 'desain'} className={tab === 'desain' ? 'on' : ''} onClick={() => setTab('desain')}>Desain template</button></div>}
      {tab === 'desain' && isSA && <SertifikatDesain raw={designRaw} qrCm={qrCm} reload={reload} />}
      {tab === 'cetak' && (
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
