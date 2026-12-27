import { useMemo } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import BulkCertificate, { type BulkPreset } from '../esign/BulkCertificate';
import { parsePeriods } from '../../lib/periode';
import { peopleForPeriod, roleLabel } from '../../lib/bulkCert';
import { sortByJabatan } from '../../lib/jabatan';
import { EmptyBox } from '../../components/StateBlocks';
import type { DocGroup, Signer } from '../../types';

type Props = { signers: Signer[]; groups: DocGroup[]; periodsRaw: string; user: any; role: string | null; qrCm?: number; reload: () => void };

/** Cetak sertifikat kepengurusan satu periode: 1 pengurus = 1 sertifikat (nama + jabatan) dari 1 PDF template. */
export default function PeriodeSertifikatPage({ signers, groups, periodsRaw, user, role, qrCm, reload }: Props) {
  const { name = '' } = useParams();
  const periode = useMemo(() => parsePeriods(periodsRaw).find((p) => p.name === decodeURIComponent(name)), [periodsRaw, name]);
  const preset = useMemo<BulkPreset | null>(() => {
    if (!periode) return null;
    const people = sortByJabatan(peopleForPeriod(signers, periode)).map((s) => ({ name: s.full_name, role: roleLabel(s.position, s.department) }));
    return { key: `periode-${periode.name}`, label: periode.jargon ? `${periode.jargon} (${periode.name})` : periode.name, people };
  }, [periode, signers]);

  const back = <NavLink to="/arsip-periode" className="button ghost sm"><ArrowLeft size={15} />Arsip Lintas Periode</NavLink>;
  if (!periode || !preset) return <section className="panel">{back}<EmptyBox title="Periode tidak ditemukan" hint="Pilih periode dari Arsip Lintas Periode." /></section>;
  if (!preset.people.length) return <section className="panel">{back}<EmptyBox title="Belum ada pengurus pada periode ini" hint="Impor pengurus (Excel) dari folder periode di Arsip Lintas Periode terlebih dahulu." /></section>;
  return (
    <>
      <div className="head-actions" style={{ marginBottom: 8 }}>{back}</div>
      <BulkCertificate key={preset.key} user={user} role={role} groups={groups} qrCm={qrCm} reload={reload} preset={preset} />
    </>
  );
}
