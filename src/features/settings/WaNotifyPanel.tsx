import type { AppSettings } from '../../types';

type Auto = AppSettings['wa_auto'];
type Row = { key?: keyof Auto; when: string; to: string; source: string; template: string };

const MAP: Row[] = [
  { key: 'request', when: 'Dokumen diunggah', to: 'Penandatangan pertama', source: 'Database Pengurus', template: 'Permintaan tanda tangan' },
  { key: 'next', when: 'Tanda tangan disimpan, masih ada antrean', to: 'Penandatangan berikutnya', source: 'Database Pengurus', template: 'Permintaan tanda tangan' },
  { key: 'cc', when: 'Dokumen final', to: 'Tembusan', source: 'Daftar tembusan', template: 'Tembusan' },
  { key: 'reply', when: 'Ditolak, minta revisi, atau ACC', to: 'Sekretaris pembuat surat', source: 'Database Pengurus', template: 'Balasan bawaan' },
  { key: 'reminder', when: 'Terlambat (pengingat di Dashboard)', to: 'Penandatangan / tembusan', source: 'Sesuai penerima', template: 'Permintaan / Tembusan' },
];

const FLOW = ['Dokumen diunggah', 'WA ke penandatangan', 'Tanda tangan? (jika ditolak → WA ke sekretaris, alur berhenti)', 'Masih ada antrean? → WA ke penandatangan berikutnya (ulangi)', 'Dokumen final', 'WA ke tembusan (jika ada)', 'Tembusan ACC / revisi → WA ke sekretaris', 'Dokumen dapat diunduh'];

/** Pemetaan, alur, dan sakelar buka-otomatis pemberitahuan WhatsApp. */
export default function WaNotifyPanel({ value, onChange }: { value: Auto; onChange: (v: Auto) => void }) {
  return (
    <>
      <h4>Pemetaan dan pengaturan pemberitahuan</h4>
      <p className="muted small">Centang = WhatsApp dibuka otomatis dengan pesan sudah terisi. Jika dimatikan, tombol WhatsApp tetap tersedia. Peramban tidak mengizinkan pengiriman tanpa klik, jadi Anda tetap menekan Kirim di WhatsApp.</p>
      <ul className="wa-map">
        {MAP.map((r) => (
          <li key={r.when}>
            <div><b>{r.when}</b><small>Ke: {r.to} · Nomor: {r.source} · Templat: {r.template}</small></div>
            {r.key ? <label className="wa-switch"><input type="checkbox" checked={value[r.key]} onChange={(e) => onChange({ ...value, [r.key!]: e.target.checked })} />Otomatis</label> : <span className="muted small">Manual</span>}
          </li>
        ))}
      </ul>
      <details>
        <summary>Lihat flowchart alur</summary>
      <ol className="wa-flow">{FLOW.map((f) => <li key={f}>{f}</li>)}</ol>
      </details>
    </>
  );
}
