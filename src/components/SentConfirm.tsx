/** WhatsApp yang dibuka belum tentu terkirim: status baru dicatat setelah pengguna mengonfirmasi. */
export default function SentConfirm({ asked, onYes, onNo, onAsk }: { asked: boolean; onYes: () => void; onNo: () => void; onAsk: () => void }) {
  if (!asked) return <button type="button" className="button ghost sm" onClick={onAsk}>Tandai terkirim</button>;
  return (
    <span className="cc-wa" role="group" aria-label="Konfirmasi pengiriman">
      <small>Pesan sudah dikirim?</small>
      <button type="button" className="button primary sm" onClick={onYes}>Ya</button>
      <button type="button" className="button ghost sm" onClick={onNo}>Belum</button>
    </span>
  );
}
