import { useContext, useState } from 'react';
import { ReplyPhoneContext } from '../lib/replyPhone';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { useToast } from './Toast';
import { waLink, waNumber, waValid } from '../lib/appUrl';

/**
 * Tombol "Kabari sekretaris lewat WhatsApp" setelah penerima menolak / meminta revisi.
 * Nomor tujuan = sekretaris pembuat surat (Database Pengurus). Pesan sudah terisi nomor surat, perihal, dan alasan.
 */
export default function RejectWhatsApp({ docId, text, country = '62' }: { docId: string; text: string; country?: string }) {
  const { notify } = useToast();
  const adminPhone = useContext(ReplyPhoneContext)(docId);
  const [copied, setCopied] = useState(false);
  const ok = waValid(adminPhone, country);

  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1500); notify('Pesan disalin. Tempel di WhatsApp.', 'success'); }
    catch { notify('Gagal menyalin pesan.', 'error'); }
  }

  return (
    <span className="cc-wa">
      {ok ? (
        <a className="button ghost sm" href={waLink(adminPhone, text, country)} target="_blank" rel="noopener noreferrer" title={`Kirim ke +${waNumber(adminPhone, country)}`}>
          <MessageCircle size={13} />Kabari sekretaris lewat WhatsApp
        </a>
      ) : (
        <span className="wa-warn" title="Hubungkan akun pembuat surat dengan data pengurus dan isi nomor HP">Nomor WhatsApp pembuat surat belum ada</span>
      )}
      <button type="button" className="button ghost sm" onClick={copy} title="Salin teks pesan">{copied ? <Check size={13} /> : <Copy size={13} />}Salin</button>
    </span>
  );
}
