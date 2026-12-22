import { MessageCircle } from 'lucide-react';
import SignerWhatsApp from '../../components/SignerWhatsApp';
import CcWhatsApp from '../../components/CcWhatsApp';
import { ccMessage, tembusanLink } from '../../lib/appUrl';
import type { AppSettings, CcRecipient, DocCc, DocSigner } from '../../types';

type Props = {
  next: { step: DocSigner; phone?: string | null; text: string } | null;
  cc: { items: DocCc[]; number: string; title: string; group: string; docId: string } | null;
  recipients: CcRecipient[]; settings?: AppSettings; canMark: boolean; reload: () => void | Promise<void>;
};

/** Kartu pemberitahuan WhatsApp setelah dokumen disimpan. */
export default function NotifyCards({ next, cc, recipients, settings, canMark, reload }: Props) {
  return (
    <>
            {next && (
              <div className="cc-notify" role="region" aria-label="Beri tahu penandatangan berikutnya">
                <h4><MessageCircle size={16} />Beri tahu penandatangan berikutnya</h4>
                <p className="muted small">WhatsApp dibuka otomatis bila nomornya sah; tekan Kirim di WhatsApp.</p>
                <div className="share-row">
                  <span>{next.step.signer_name}</span>
                  <SignerWhatsApp step={next.step} phone={next.phone} text={next.text} country={settings?.wa_country_code} canMark={canMark} onMarked={reload} />
                </div>
              </div>
            )}
            {cc && (
              <div className="cc-notify" role="region" aria-label="Kirim WhatsApp ke tembusan">
                <h4><MessageCircle size={16} />Beri tahu tembusan lewat WhatsApp</h4>
                <p className="muted small">Dokumen sudah final. Tembusan perlu meng-ACC sebelum dokumen dapat diunduh. Tab WhatsApp pertama dibuka otomatis; kirim sisanya di bawah.</p>
                {cc.items.map((c) => (
                  <div key={c.id} className="share-row">
                    <span>{c.name}{c.position ? <small className="muted"> — {c.position}</small> : null}</span>
                    <CcWhatsApp cc={c} phone={recipients.find((r) => r.id === c.recipient_id)?.phone || c.phone} country={settings?.wa_country_code} canMark onMarked={reload}
                      text={ccMessage(settings?.wa_cc_template, { name: c.name, number: cc.number, title: cc.title, group: cc.group, url: tembusanLink(cc.docId) })} />
                  </div>
                ))}
              </div>
            )}
    </>
  );
}
