import { NavLink } from 'react-router-dom';
import { CheckCircle2, ChevronRight, PenLine } from 'lucide-react';
import type { DocCc, DocGroup, DocSigner, Signer } from '../../types';
import SignerWhatsApp from '../../components/SignerWhatsApp';
import { signLink, signMessage } from '../../lib/appUrl';

type Doc = { id: string; title: string; document_number: string; status: string; letter_type?: string | null; group_id?: string | null };
type Props = { docs: Doc[]; steps: DocSigner[]; cc: DocCc[]; mine?: Set<string>; canSign: boolean; canManage: boolean; owners?: Signer[]; groups?: DocGroup[]; country?: string; template?: string; reload?: () => void | Promise<void> };

/** Daftar "Perlu tindakan Anda": satu baris, satu tombol, sesuai peran. */
export default function ActionCenter({ docs, steps, cc, mine, canSign, canManage, owners = [], groups = [], country, template, reload }: Props) {
  const rows = docs.flatMap((d) => {
    const own = steps.filter((s) => s.document_id === d.id);
    const item = (note: string, to: string, label: string, wa?: DocSigner) => [{ d, note, to, label, wa }];
    if (canManage && (own.some((s) => s.status === 'rejected') || cc.some((c) => c.document_id === d.id && c.status === 'rejected'))) return item('Diminta revisi', '/dokumen', 'Perbaiki');
    if (d.status !== 'pending') return [];
    if (canSign && mine?.has(d.id)) return item('Menunggu tanda tangan Anda', `${d.letter_type === '16' ? '/ttd-sertifikat' : '/penandatanganan'}?doc=${d.id}`, 'Tandatangani');
    const next = own.filter((s) => s.status === 'pending').sort((a, b) => a.step - b.step)[0];
    if (canManage && next && !next.wa_sent_at) return item(`${next.signer_name} belum diberi tahu`, '/dokumen', 'Kirim WhatsApp', next);
    return [];
  });
  return (
    <section className="panel attention-panel">
      <div className="panel-head"><div><h3>Perlu tindakan Anda</h3><p>{rows.length ? `${rows.length} dokumen.` : 'Tidak ada yang perlu Anda kerjakan saat ini.'}</p></div>{!rows.length && <CheckCircle2 size={22} />}<NavLink to="/dokumen" className="text-link">Semua dokumen <ChevronRight size={16} /></NavLink></div>
      {rows.length > 0 && <ul className="attention-list">{rows.slice(0, 8).map(({ d, note, to, label, wa }) => (
        <li key={`${d.id}-${label}`}><div><b>{d.title}</b><small>{d.document_number} · {note}</small></div>
          {wa ? (
            <SignerWhatsApp step={wa} phone={owners.find((o) => o.id === wa.owner_id)?.phone} country={country} canMark onMarked={reload}
              text={signMessage(template, { name: wa.signer_name, number: d.document_number, title: d.title, group: groups.find((g) => g.id === d.group_id)?.name, url: signLink(d.id) })} />
          ) : <NavLink className="button primary sm" to={to}>{label === 'Tandatangani' && <PenLine size={14} />}{label}</NavLink>}
        </li>
      ))}</ul>}
    </section>
  );
}
