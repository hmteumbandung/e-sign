import { useState } from 'react';
import SentConfirm from './SentConfirm';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from './Toast';
import { waLink, waNumber, waValid } from '../lib/appUrl';
import type { DocCc } from '../types';

const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * Tombol pesan WhatsApp ke satu tembusan: validasi nomor, buka WhatsApp, salin pesan (cadangan),
 * dan menandai "sudah dikirim" (butuh update-v5.sql; bila belum ada, penanda dilewati tanpa error).
 */
export default function CcWhatsApp({ cc, phone, text, country = '62', canMark = false, onMarked }: {
  cc: DocCc; phone?: string | null; text: string; country?: string; canMark?: boolean; onMarked?: () => void | Promise<void>;
}) {
  const { notify } = useToast();
  const [copied, setCopied] = useState(false);
  const [asked, setAsked] = useState(false);
  const ok = waValid(phone, country);

  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1500); notify('Pesan disalin. Tempel di WhatsApp.', 'success'); }
    catch { notify('Gagal menyalin. Salin manual dari kotak pesan.', 'error'); }
  }
  async function mark() {
    if (!supabase || !canMark) return;
    const r = await supabase.rpc('mark_document_cc_sent', { p_cc: cc.id });
    if (!r.error) await onMarked?.();
  }

  return (
    <span className="cc-wa">
      {ok ? (
        <a className="button ghost sm" href={waLink(phone, text, country)} target="_blank" rel="noopener noreferrer" onClick={() => setAsked(!cc.wa_sent_at)} title={`Kirim ke +${waNumber(phone, country)}`}>
          <MessageCircle size={13} />{cc.wa_sent_at ? 'Kirim lagi' : 'WhatsApp'}
        </a>
      ) : (
        <span className="wa-warn" title="Isi nomor HP di Pengaturan → Daftar tembusan">{phone ? 'Nomor HP tidak valid' : 'Nomor HP kosong'}</span>
      )}
      <button type="button" className="button ghost sm" onClick={copy} title="Salin teks pesan">{copied ? <Check size={13} /> : <Copy size={13} />}Salin</button>
      {canMark && !cc.wa_sent_at && <SentConfirm asked={asked} onAsk={() => setAsked(true)} onNo={() => setAsked(false)} onYes={() => { setAsked(false); void mark(); }} />}
      {cc.wa_sent_at && <small className="muted">terkirim {fmt(cc.wa_sent_at)}</small>}
    </span>
  );
}
