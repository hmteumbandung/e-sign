import { useState } from 'react';
import GroupIcon from '../../components/GroupIcon';
import { Check, FolderPlus, Pencil, Trash2, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ConfirmDialog from '../../components/ConfirmDialog';
import { paletColor } from '../../lib/instansi';
import type { Doc, DocGroup } from '../../types';
import { ErrorNote } from '../../components/StateBlocks';

export const GROUP_COLORS = ['#0B1F3A', '#344054', '#D93636', '#E9B923', '#249B62', '#2477C9', '#0E7490', '#4F5FD0', '#64748B'];

type NumFields = { code: string; fmt: string; reset: string };
function NumberingFields({ v, onChange }: { v: NumFields; onChange: (n: NumFields) => void }) {
  return (
    <details className="num-fields">
      <summary>Penomoran otomatis untuk badan/departemen ini (opsional)</summary>
      <div className="num-grid">
        <label>Kode badan/departemen<input maxLength={12} value={v.code} onChange={(e) => onChange({ ...v, code: e.target.value.toUpperCase() })} placeholder="UND" /></label>
        <label>Format nomor<input maxLength={80} value={v.fmt} onChange={(e) => onChange({ ...v, fmt: e.target.value })} placeholder="Kosong = format bawaan" /></label>
        <label>Urutan kembali ke 001
          <select value={v.reset} onChange={(e) => onChange({ ...v, reset: e.target.value })}>
            <option value="">Ikuti pengaturan umum</option>
            <option value="month">Setiap bulan</option>
            <option value="year">Setiap tahun</option>
            <option value="never">Tidak pernah</option>
          </select>
        </label>
      </div>
      <p className="muted small">Token: <span className="mono">{'{no} {bulan} {bulan_romawi} {tahun} {kode} {jenis} {singkatan} {sifat} {profil}'}</span> (alias: <span className="mono">{'{Instansi}'}</span> = {'{kode}'}, <span className="mono">{'{IN/EX}'}</span> = {'{sifat}'}). Contoh: <span className="mono">{'{no}/{jenis}/{kode}/{bulan_romawi}/{tahun}'}</span>. Urutan dihitung terpisah untuk tiap badan/departemen dan jenis surat.</p>
    </details>
  );
}

type Props = { groups: DocGroup[]; docs: Doc[]; userId: string; onChanged: () => void; onClose: () => void };

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <span className="gcolors" role="radiogroup" aria-label="Warna badan/departemen">
      {GROUP_COLORS.map((c) => (
        <button type="button" key={c} role="radio" aria-checked={value === c} aria-label={c} className={`swatch ${value === c ? 'on' : ''}`} style={{ background: c }} onClick={() => onChange(c)} />
      ))}
    </span>
  );
}

/** Panel kelola badan/departemen (hanya Super Admin): tambah, ubah nama/warna, hapus. Menghapus badan/departemen tidak menghapus surat. */
export default function GroupManager({ groups, docs, userId, onChanged, onClose }: Props) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(GROUP_COLORS[0]);
  const [desc, setDesc] = useState('');
  const [num, setNum] = useState<NumFields>({ code: '', fmt: '', reset: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [eName, setEName] = useState('');
  const [eColor, setEColor] = useState(GROUP_COLORS[0]);
  const [eDesc, setEDesc] = useState('');
  const [eNum, setENum] = useState<NumFields>({ code: '', fmt: '', reset: '' });
  const [toDelete, setToDelete] = useState<DocGroup | null>(null);

  const count = (id: string) => docs.filter((d) => d.group_id === id).length;
  const friendly = (m: string) => (/duplicate|unique/i.test(m) ? 'Nama badan/departemen sudah dipakai.' : /relation|schema cache/i.test(m) ? 'Fitur belum aktif di database. Jalankan supabase/features-setup.sql.' : m);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !name.trim()) return;
    setBusy(true); setError('');
    const r = await supabase.from('document_groups').insert({ name: name.trim(), color, description: desc.trim() || null, created_by: userId, code: num.code.trim() || null, number_format: num.fmt.trim() || null, reset_period: num.reset || null });
    setBusy(false);
    if (r.error) { setError(friendly(r.error.message)); return; }
    setName(''); setDesc(''); setNum({ code: '', fmt: '', reset: '' });
    onChanged();
  }

  const palette = groups.filter((g) => { const c = paletColor(g); return c && c.toLowerCase() !== (g.color || '').toLowerCase(); });
  async function applyPalette() {
    if (!supabase || !palette.length) return;
    setBusy(true); setError('');
    for (const g of palette) {
      const r = await supabase.from('document_groups').update({ color: paletColor(g) }).eq('id', g.id);
      if (r.error) { setBusy(false); setError(friendly(r.error.message)); onChanged(); return; }
    }
    setBusy(false);
    onChanged();
  }

  function startEdit(g: DocGroup) { setEditId(g.id); setEName(g.name); setEColor(g.color); setEDesc(g.description || ''); setENum({ code: g.code || '', fmt: g.number_format || '', reset: g.reset_period || '' }); setError(''); }

  async function saveEdit() {
    if (!supabase || !editId || !eName.trim()) return;
    setBusy(true); setError('');
    const r = await supabase.from('document_groups').update({ name: eName.trim(), color: eColor, description: eDesc.trim() || null, code: eNum.code.trim() || null, number_format: eNum.fmt.trim() || null, reset_period: eNum.reset || null }).eq('id', editId);
    setBusy(false);
    if (r.error) { setError(friendly(r.error.message)); return; }
    setEditId(null);
    onChanged();
  }

  async function remove() {
    if (!supabase || !toDelete) return;
    const r = await supabase.from('document_groups').delete().eq('id', toDelete.id).select('id');
    if (r.error) throw new Error(friendly(r.error.message));
    if (!r.data?.length) throw new Error('Badan/Departemen tidak dapat dihapus. Hanya Super Admin yang berwenang.');
    setToDelete(null);
    onChanged();
  }

  return (
    <section className="panel group-panel" aria-label="Kelola badan/departemen">
      <div className="panel-head">
        <div><h3>Badan/Departemen</h3><p>Daftar badan/departemen diatur oleh Super Admin: tambah, ubah nama/warna/kode, atau hapus. Menghapus badan/departemen tidak menghapus surat di dalamnya.</p></div>
        <button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={18} /></button>
      </div>

      <form className="group-add" onSubmit={add}>
        <label>Nama badan/departemen<input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Badan Pengurus Harian" /></label>
        <label>Keterangan (opsional)<input maxLength={160} value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
        <div className="group-add-row" style={{ gridColumn: '1 / -1' }}><NumberingFields v={num} onChange={setNum} /></div>
        <div className="group-add-row"><ColorPicker value={color} onChange={setColor} /><button className="button primary sm" disabled={busy || !name.trim()}><FolderPlus size={14} />Tambah badan/departemen</button></div>
      </form>
      {error && <ErrorNote>{error}</ErrorNote>}
      {palette.length > 0 && <div className="notice"><b>Palet warna HMTE:</b> {palette.length} badan/departemen ({palette.map((g) => g.code || g.name).join(', ')}) belum memakai warna resminya. <button type="button" className="button primary sm" disabled={busy} onClick={applyPalette}>Terapkan palet warna HMTE</button></div>}

      <ul className="group-list">
        {groups.map((g) => (
          <li key={g.id}>
            {editId === g.id ? (
              <div className="group-edit">
                <input value={eName} maxLength={60} onChange={(e) => setEName(e.target.value)} aria-label="Nama badan/departemen" />
                <input value={eDesc} maxLength={160} onChange={(e) => setEDesc(e.target.value)} placeholder="Keterangan" aria-label="Keterangan" />
                <ColorPicker value={eColor} onChange={setEColor} />
                <div style={{ gridColumn: '1 / -1' }}><NumberingFields v={eNum} onChange={setENum} /></div>
                <span className="row-actions">
                  <button type="button" className="button primary sm" disabled={busy || !eName.trim()} onClick={saveEdit}><Check size={14} />Simpan</button>
                  <button type="button" className="button ghost sm" onClick={() => setEditId(null)}>Batal</button>
                </span>
              </div>
            ) : (
              <>
                <span className="gchip" style={{ ['--gc' as any]: g.color }}><GroupIcon group={g} />{g.name}</span>
                <small className="muted">{count(g.id)} surat{g.code ? ` · kode ${g.code}` : ''}{g.description ? ` · ${g.description}` : ''}</small>
                <span className="row-actions">
                  <button type="button" className="button ghost sm" onClick={() => startEdit(g)}><Pencil size={13} />Ubah</button>
                  <button type="button" className="button danger sm" disabled={count(g.id) > 0} title={count(g.id) > 0 ? 'Pindahkan dulu semua surat di dalamnya ke badan/departemen lain' : 'Hapus badan/departemen'} onClick={() => setToDelete(g)}><Trash2 size={13} />Hapus</button>
                </span>
              </>
            )}
          </li>
        ))}
        {!groups.length && <li className="muted">Belum ada badan/departemen.</li>}
      </ul>

      {toDelete && (
        <ConfirmDialog title="Hapus badan/departemen?" confirmLabel="Hapus badan/departemen" onConfirm={remove} onClose={() => setToDelete(null)}>
          <p>Badan/Departemen <b>{toDelete.name}</b> akan dihapus (tidak memiliki surat). Jenis template dan penomorannya ikut dihapus.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
