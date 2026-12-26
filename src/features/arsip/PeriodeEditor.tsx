import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/useConfirm';
import { periodIssues, type Periode } from '../../lib/periode';

type Props = { periods: Periode[]; target: Periode | null; onClose: () => void; onSaved: () => void | Promise<void> };

/** Perkecil logo menjadi PNG (transparansi dipertahankan); latar putih di tepi bisa dibuang. */
async function toLogo(file: File, stripWhite: boolean) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 256 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0, c.width, c.height);
  if (stripWhite) { // hanya putih yang tersambung ke tepi, agar putih di dalam logo tetap ada
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data, seen = new Uint8Array(c.width * c.height), stack: number[] = [];
    const push = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < c.width && y < c.height) stack.push(y * c.width + x); };
    for (let x = 0; x < c.width; x++) { push(x, 0); push(x, c.height - 1); }
    for (let y = 0; y < c.height; y++) { push(0, y); push(c.width - 1, y); }
    while (stack.length) {
      const i = stack.pop()!; if (seen[i]) continue; seen[i] = 1;
      const o = i * 4; if (p[o + 3] > 0 && Math.min(p[o], p[o + 1], p[o + 2]) < 235) continue;
      p[o + 3] = 0;
      const x = i % c.width, y = (i / c.width) | 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
    }
    g.putImageData(d, 0, 0);
  }
  return c.toDataURL('image/png');
}

export default function PeriodeEditor({ periods, target, onClose, onSaved }: Props) {
  const { notify } = useToast();
  const { ask, dialog } = useConfirm();
  const [f, setF] = useState<Periode>(target || { name: '', start: '', end: '', color: '#1d4ed8' });
  const [strip, setStrip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<Periode>) => setF((o) => ({ ...o, ...patch }));

  async function store(list: Periode[], done: string) {
    if (!supabase) return;
    setBusy(true);
    const r = await supabase.from('app_settings').upsert([{ key: 'periods', value: list.length ? JSON.stringify(list) : '' }]).select('key');
    setBusy(false);
    if (r.error || !r.data?.length) { setError(r.error?.message || 'Tidak tersimpan (akses ditolak).'); return; }
    notify(done, 'success');
    await onSaved();
    onClose();
  }

  function submit() {
    const item = { ...f, name: f.name.trim() };
    const list = target ? periods.map((p) => (p.name === target.name ? item : p)) : [...periods, item];
    const issues = periodIssues(list);
    if (issues.length) { setError(issues.join(' ')); return; }
    void store(list, 'Periode disimpan.');
  }

  async function remove() {
    if (!target) return;
    const ok = await ask({ title: 'Hapus periode?', confirmLabel: 'Hapus', danger: true, body: <><b>{target.name}</b> akan dihapus. Suratnya tidak terhapus, hanya pindah ke "Di luar periode" bila tanggalnya tidak masuk periode lain.</> });
    if (ok) await store(periods.filter((p) => p.name !== target.name), 'Periode dihapus.');
  }

  return (
    <div className="per-edit">
      {dialog}
      <h4>{target ? `Ubah ${target.name}` : 'Tambah periode'}</h4>
      <div className="per-fields">
        <label className="field">Nama kabinet<input value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="field">Jargon<input value={f.jargon || ''} maxLength={120} onChange={(e) => set({ jargon: e.target.value })} /></label>
        <label className="field">Tanggal mulai<input type="date" value={f.start} onChange={(e) => set({ start: e.target.value })} /></label>
        <label className="field">Tanggal selesai<input type="date" value={f.end} onChange={(e) => set({ end: e.target.value })} /></label>
        <label className="field">Warna<input type="color" value={f.color || '#1d4ed8'} onChange={(e) => set({ color: e.target.value })} /></label>
        <label className="field">Logo (PNG transparan disarankan)<input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" onChange={async (e) => {
          const file = e.target.files?.[0]; e.target.value = '';
          if (!file) return;
          try { set({ logo: await toLogo(file, strip) }); setError(''); } catch { setError('Logo tidak dapat dibaca. Gunakan PNG, WebP, atau JPG.'); }
        }} /></label>
      </div>
      <label className="per-check"><input type="checkbox" checked={strip} onChange={(e) => setStrip(e.target.checked)} />Hapus latar putih (centang sebelum memilih berkas)</label>
      {f.logo && <div className="per-preview"><img src={f.logo} alt="Pratinjau logo" /><button type="button" className="button ghost sm" onClick={() => set({ logo: '' })}>Hapus logo</button></div>}
      <label className="field">Keterangan<textarea rows={3} maxLength={500} value={f.note || ''} onChange={(e) => set({ note: e.target.value })} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="per-actions">
        <button type="button" className="button primary sm" disabled={busy} onClick={submit}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
        <button type="button" className="button ghost sm" disabled={busy} onClick={onClose}>Batal</button>
        {target && <button type="button" className="button danger sm" disabled={busy} onClick={remove}>Hapus periode</button>}
      </div>
    </div>
  );
}
