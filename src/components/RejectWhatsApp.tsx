import { useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { useToast } from './Toast';
import { waLink, waNumber, waValid } from '../lib/appUrl';

/**
 * Tombol "Kabari sekretaris lewat WhatsApp" setelah penerima menolak / meminta revisi.
 * Nomor tujuan = wa_admin_phone (diatur Super Admin). Pesan sudah terisi nomor surat, perihal, dan alasan.
 */
export default function RejectWhatsApp({ adminPhone, text, country = '62' }: { adminPhone?: string | null; text: string; country?: string }) {
  const { notify } = useToast();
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
        <span className="wa-warn" title="Super Admin mengisi nomor di Pengaturan → WhatsApp">Nomor WhatsApp sekretaris belum diatur</span>
      )}
      <button type="button" className="button ghost sm" onClick={copy} title="Salin teks pesan">{copied ? <Check size={13} /> : <Copy size={13} />}Salin</button>
    </span>
  );
}
