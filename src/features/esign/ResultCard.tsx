import { CheckCircle2, Copy, Download, Hash, QrCode, Save, ShieldCheck } from 'lucide-react';
import { ResultNote } from '../../components/StateBlocks';
import NotifyCards from './NotifyCards';
import { formatSignedAt, shortCode } from './pdfStamp';
import type { AppSettings, CcRecipient } from '../../types';
import type { Result } from './esignUtils';

type Props = {
  result: Result;
  copied: string;
  onCopy: (label: string, text: string) => void;
  onDownload: () => void;
  onArchive: () => void;
  ccHeld: boolean;
  canArchive: boolean;
  archiveBlockReason: string;
  saveState: 'idle' | 'saving' | 'saved';
  saveMsg: string;
  nextNotify: Parameters<typeof NotifyCards>[0]['next'];
  ccNotify: Parameters<typeof NotifyCards>[0]['cc'];
  recipients: CcRecipient[];
  settings?: AppSettings;
  canMark: boolean;
  reload: () => void | Promise<void>;
};

/** Kartu "Dokumen siap disimpan": ringkasan hasil, unduh, simpan ke arsip, dan notifikasi lanjutan. */
export default function ResultCard({ result, copied, onCopy, onDownload, onArchive, ccHeld, canArchive, archiveBlockReason, saveState, saveMsg, nextNotify, ccNotify, recipients, settings, canMark, reload }: Props) {
  return (
          <section className="esign-card result-card">
            <h4><ShieldCheck size={17} />Dokumen siap disimpan</h4>
            {result.qrDataUrl ? (
              <div className="result-qr">
                <img src={result.qrDataUrl} alt="Footer QR verifikasi" />
              </div>
            ) : <p className="notice">Langkah ini hanya membubuhkan tanda tangan. Footer QR akan dipasang oleh penandatangan terakhir.</p>}
            <dl className="kv">
              <dt><Hash size={12} />Verification ID</dt>
              <dd className="mono copyable">{result.verificationId}<button type="button" className="icon-btn" aria-label="Salin Verification ID" onClick={() => onCopy('id', result.verificationId)}><Copy size={13} /></button>{copied === 'id' && <small>Tersalin</small>}</dd>
              <dt>SHA-256 dokumen akhir</dt>
              <dd className="mono copyable break">{result.sha256}<button type="button" className="icon-btn" aria-label="Salin SHA-256" onClick={() => onCopy('hash', result.sha256)}><Copy size={13} /></button>{copied === 'hash' && <small>Tersalin</small>}</dd>
              <dt>Waktu</dt><dd>{formatSignedAt(result.signedAt)}</dd>
              <dt><QrCode size={12} />Kode singkat</dt><dd className="mono">{shortCode(result.verificationId)}</dd>
              <dt><QrCode size={12} />Tautan QR</dt><dd className="break small">{result.verifyUrl}</dd>
            </dl>
            <div className="btn-row">
              <button type="button" className="button primary" onClick={onDownload} disabled={ccHeld} title={ccHeld ? 'Menunggu ACC tembusan' : undefined}><Download size={16} />Unduh PDF</button>
              <button type="button" className="button dark" onClick={onArchive} disabled={!canArchive || saveState !== 'idle'}>
                {saveState === 'saved' ? <CheckCircle2 size={16} /> : <Save size={16} />}{saveState === 'saving' ? 'Menyimpan…' : saveState === 'saved' ? 'Tersimpan' : 'Simpan ke arsip'}
              </button>
            </div>
            {ccHeld && <p className="notice">Dokumen ini memiliki tembusan, jadi belum dapat diunduh. Simpan ke arsip; tembusan meng-ACC di menu Tembusan, lalu dokumen dapat diunduh dari Manajemen Dokumen.</p>}
            {saveState !== 'saved' && !canArchive && <p className="notice">Dokumen baru dapat diverifikasi setelah dokumen diarsipkan. {archiveBlockReason}</p>}
            {saveMsg && <ResultNote kind={saveState === 'saved' ? 'ok' : 'err'}>{saveMsg}</ResultNote>}
            {saveState === 'saved' && <NotifyCards next={nextNotify} cc={ccNotify} recipients={recipients} settings={settings} canMark={canMark} reload={reload} />}
          </section>
  );
}
