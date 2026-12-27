import type { Signer } from '../../types';
import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import SuperAdminSettings from './SuperAdminSettings';
import type { AppSettings, CcRecipient, DocGroup } from '../../types';
import { ResultNote } from '../../components/StateBlocks';

type Props = { groups?: DocGroup[]; signers: Signer[]; settings: AppSettings; user: any; isAdmin: boolean; isSuperAdmin?: boolean; ccRecipients?: CcRecipient[]; onSaved: () => void };

const preview = (fmt: string, pad: string) => {
  const d = new Date();
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const sample: Record<string, string> = {
    no: '1'.padStart(Number(pad) || 3, '0'), bulan_romawi: roman[d.getMonth()], bulan: String(d.getMonth() + 1).padStart(2, '0'), tahun: String(d.getFullYear()),
    kode: 'BPH', instansi: 'BPH', badan: 'BPH', departemen: 'BPH', lembaga: 'BPH', jenis: '04', singkatan: 'SU', sifat: 'IN', 'in/ex': 'IN', 'in-ex': 'IN', profil: 'BPH-HMTE',
  };
  return fmt.replace(/\{([a-z_/-]+)\}/gi, (m, k: string) => sample[k.toLowerCase()] ?? m); // tidak peka huruf besar/kecil
};

/** Pengaturan bersama: format nomor surat, teks footer QR, dan batas pengingat dokumen tertunda. */
export default function SettingsPage({ groups = [], signers, settings, user, isAdmin, isSuperAdmin = false, ccRecipients = [], onSaved }: Props) {
  const [scopeTab, setScopeTab] = useState<'umum' | 'super'>('umum');
  const [fmt, setFmt] = useState(settings.number_format);
  const [reset, setReset] = useState(settings.number_reset);
  const [pad, setPad] = useState(settings.number_pad);
  const [days, setDays] = useState(String(settings.reminder_days));
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { setFmt(settings.number_format); setReset(settings.number_reset); setPad(settings.number_pad); setDays(String(settings.reminder_days)); }, [settings]);

  if (!user || !supabase) return <section className="panel"><h3>Pengaturan</h3><p className="muted">Login terlebih dahulu.</p></section>;
  if (!isAdmin) return <section className="panel"><h3>Pengaturan</h3><p className="muted">Seluruh pengaturan hanya dapat diubah oleh Super Admin.</p></section>;
  const sb = supabase;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!fmt.includes('{no}')) { setMsg({ kind: 'error', text: 'Format nomor harus memuat {no}.' }); return; }
    const d = Math.round(Number(days));
    if (!Number.isFinite(d) || d < 1 || d > 60) { setMsg({ kind: 'error', text: 'Batas pengingat 1-60 hari.' }); return; }
    setBusy(true);
    const rows = [
      { key: 'number_format', value: fmt.trim() },
      { key: 'number_reset', value: reset },
      { key: 'number_pad', value: String(Math.min(8, Math.max(1, Number(pad) || 3))) },
      { key: 'reminder_days', value: String(d) },
    ].map((r) => ({ ...r, updated_by: user.id, updated_at: new Date().toISOString() }));
    const r = await sb.from('app_settings').upsert(rows);
    setBusy(false);
    if (r.error) { setMsg({ kind: 'error', text: /relation|schema cache/i.test(r.error.message) ? 'Jalankan supabase/workflow-setup.sql terlebih dahulu.' : r.error.message }); return; }
    setMsg({ kind: 'ok', text: 'Pengaturan disimpan.' });
    onSaved();
  }

  return (
    <div className="set-page">
    {isSuperAdmin && <div className="seg set-scope" role="tablist" aria-label="Bagian pengaturan">
      <button type="button" role="tab" aria-selected={scopeTab === 'umum'} className={scopeTab === 'umum' ? 'on' : ''} onClick={() => setScopeTab('umum')}>Umum</button>
      <button type="button" role="tab" aria-selected={scopeTab === 'super'} className={scopeTab === 'super' ? 'on' : ''} onClick={() => setScopeTab('super')}>Super Admin</button>
    </div>}
    <section className="panel" hidden={isSuperAdmin && scopeTab !== 'umum'}>
      <div className="panel-head"><div><h3>Pengaturan</h3><p>Berlaku untuk seluruh tim.</p></div></div>
      <form className="acc-form wide-form" onSubmit={save}>
        <h4>Penomoran surat otomatis</h4>
        <label>Format nomor<input value={fmt} maxLength={80} onChange={(e) => setFmt(e.target.value)} /></label>
        <p className="muted small">Token: <span className="mono">{'{no} {bulan} {bulan_romawi} {tahun} {kode} {jenis} {singkatan} {sifat} {profil}'}</span> (tidak peka huruf besar/kecil; alias: <span className="mono">{'{Instansi}'}</span> = {'{kode}'}, <span className="mono">{'{IN/EX}'}</span> = {'{sifat}'}). Contoh hasil: <b className="mono">{preview(fmt, pad)}</b>. Kelompok surat dapat memakai format dan kode sendiri.</p>
        <div className="num-grid">
          <label>Urutan kembali ke 001
            <select value={reset} onChange={(e) => setReset(e.target.value as AppSettings['number_reset'])}>
              <option value="month">Setiap bulan</option>
              <option value="year">Setiap tahun</option>
              <option value="never">Tidak pernah</option>
            </select>
          </label>
          <label>Jumlah digit nomor<input type="number" min={1} max={8} value={pad} onChange={(e) => setPad(e.target.value)} /></label>
        </div>
        <h4>Pengingat</h4>
        <label>Tandai dokumen tertunda setelah (hari)<input type="number" min={1} max={60} value={days} onChange={(e) => setDays(e.target.value)} /></label>
        <p className="muted small">Ukuran dan teks footer QR diatur Super Admin di bagian Pengaturan Super Admin → Footer QR.</p>
        <button className="button primary" disabled={busy}><Save size={15} />{busy ? 'Menyimpan…' : 'Simpan pengaturan'}</button>
        {msg && <ResultNote kind={msg.kind}>{msg.text}</ResultNote>}
      </form>
    </section>
    {isSuperAdmin && <div hidden={scopeTab !== 'super'}><SuperAdminSettings groups={groups} signers={signers} settings={settings} ccRecipients={ccRecipients} user={user} onSaved={onSaved} /></div>}
    </div>
  );
}
