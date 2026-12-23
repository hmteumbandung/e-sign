import { NavLink } from 'react-router-dom';
import { CheckCircle2, ChevronRight, PenLine } from 'lucide-react';
import type { DocCc, DocSigner } from '../../types';

type Doc = { id: string; title: string; document_number: string; status: string; letter_type?: string | null };
type Props = { docs: Doc[]; steps: DocSigner[]; cc: DocCc[]; mine?: Set<string>; canSign: boolean; canManage: boolean };

/** Daftar "Perlu tindakan Anda": satu baris, satu tombol, sesuai peran. */
export default function ActionCenter({ docs, steps, cc, mine, canSign, canManage }: Props) {
  const rows = docs.flatMap((d) => {
    const own = steps.filter((s) => s.document_id === d.id);
    const item = (note: string, to: string, label: string) => [{ d, note, to, label }];
    if (canManage && (own.some((s) => s.status === 'rejected') || cc.some((c) => c.document_id === d.id && c.status === 'rejected'))) return item('Diminta revisi', '/dokumen', 'Perbaiki');
    if (d.status !== 'pending') return [];
    if (canSign && mine?.has(d.id)) return d.letter_type === '16'
      ? item('Sertifikat menunggu barcode', `/ttd-sertifikat?doc=${d.id}`, 'Beri barcode')
      : item('Menunggu tanda tangan Anda', `/penandatanganan?doc=${d.id}`, 'Tandatangani');
    const next = own.filter((s) => s.status === 'pending').sort((a, b) => a.step - b.step)[0];
    if (canManage && next && !next.wa_sent_at) return item(`${next.signer_name} belum diberi tahu`, '/dokumen', 'Kirim WhatsApp');
    return [];
  });
  return (
    <section className="panel attention-panel">
      <div className="panel-head"><div><h3>Perlu tindakan Anda</h3><p>{rows.length ? `${rows.length} dokumen.` : 'Tidak ada yang perlu Anda kerjakan saat ini.'}</p></div>{!rows.length && <CheckCircle2 size={22} />}<NavLink to="/dokumen" className="text-link">Semua dokumen <ChevronRight size={16} /></NavLink></div>
      {rows.length > 0 && <ul className="attention-list">{rows.slice(0, 8).map(({ d, note, to, label }) => (
        <li key={d.id}><div><b>{d.title}</b><small>{d.document_number} · {note}</small></div><NavLink className="button primary sm" to={to}>{label === 'Tandatangani' && <PenLine size={14} />}{label}</NavLink></li>
      ))}</ul>}
    </section>
  );
}
