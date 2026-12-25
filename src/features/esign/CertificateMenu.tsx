import { useState, type ReactNode } from 'react';
import BulkCertificate from './BulkCertificate';

/** Menu Sertifikat TTE: satuan atau massal. */
export default function CertificateMenu({ single, ...bulk }: { single: ReactNode } & Parameters<typeof BulkCertificate>[0]) {
  const [mass, setMass] = useState(false);
  return (
    <>
      <div className="seg cert-mode" role="tablist" aria-label="Jumlah sertifikat">
        <button type="button" role="tab" aria-selected={!mass} className={mass ? '' : 'on'} onClick={() => setMass(false)}>Satuan</button>
        <button type="button" role="tab" aria-selected={mass} className={mass ? 'on' : ''} onClick={() => setMass(true)}>Massal</button>
      </div>
      {mass ? <BulkCertificate {...bulk} /> : single}
    </>
  );
}
