import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { JENIS_SURAT } from '../../lib/instansi';
import type { DocGroup } from '../../types';
import { ErrorNote } from '../../components/StateBlocks';
import Portal from '../../components/Portal';

export type BulkTpl = {
  id: string; title: string; group_id: string | null; letter_type: string | null; description: string | null; file_path: string; file_name: string;
  file_size: number | null; version: number; active: boolean; updated_at: string;
};

type Action = 'active' | 'inactive' | 'move' | 'copy' | 'type' | 'desc' | 'replace' | 'delete';

const ACTIONS: { key: Action; label: string; hint: string }[] = [
  { key: 'active', label: 'Aktifkan', hint: 'Template terlihat oleh semua pengguna.' },
  { key: 'inactive', label: 'Nonaktifkan', hint: 'Disembunyikan dari pengguna lain (tetap tersimpan).' },
  { key: 'move', label: 'Pindahkan ke badan/departemen lain', hint: 'Berkas tidak berubah; hanya dikelompokkan ulang.' },
  { key: 'copy', label: 'Salin ke badan/departemen lain', hint: 'Membuat salinan berkas; kode badan/departemen pada nama diganti otomatis.' },
  { key: 'type', label: 'Ubah jenis surat', hint: 'Mengganti klasifikasi jenis surat (01–20).' },
  { key: 'desc', label: 'Ubah keterangan', hint: 'Mengisi atau mengosongkan keterangan semua template terpilih.' },
  { key: 'replace', label: 'Cari & ganti pada nama', hint: 'Mengganti sebagian teks pada nama template (peka huruf besar/kecil).' },
  { key: 'delete', label: 'Hapus', hint: 'Menghapus permanen beserta berkasnya.' },
];


type Props = {
  userId: string;
  scopeName: string;
  items: BulkTpl[];
  allRows: BulkTpl[];
  groups: DocGroup[];
  onClose: () => void;
  onDone: (msg: string, kind: 'success' | 'warn') => void | Promise<void>;
};

/** Edit sekaligus template milik satu badan/departemen (Super Admin). */
export default function BulkEditDialog({ userId, scopeName, items, allRows, groups, onClose, onDone }: Props) {
  const [sel, setSel] = useState<Set<string>>(() => new Set(items.map((t) => t.id)));
  const [action, setAction] = useState<Action>('active');
  const [target, setTarget] = useState('');
  const [type, setType] = useState('');
  const [desc, setDesc] = useState('');
  const [find, setFind] = useState('');
  const [repl, setRepl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chosen = useMemo(() => items.filter((t) => sel.has(t.id)), [items, sel]);
  const allOn = sel.size === items.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const grpName = (id: string | null) => groups.find((g) => g.id === id)?.name || 'Umum';

  /** Pratinjau hasil cari & ganti nama. */
  const renamed = (t: BulkTpl) => (find ? t.title.split(find).join(repl).trim() : t.title);
  const replaceHits = chosen.filter((t) => find && renamed(t) !== t.title).length;

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!supabase) return;
    if (!chosen.length) { setError('Pilih minimal satu template.'); return; }
    if ((action === 'move' || action === 'copy') && !target) { setError('Pilih badan/departemen tujuan.'); return; }
    if (action === 'replace' && !find) { setError('Isi teks yang dicari.'); return; }
    if (action === 'replace' && chosen.some((t) => !renamed(t))) { setError('Hasil penggantian membuat ada nama yang kosong.'); return; }
    setBusy(true);
    const sb = supabase;
    const now = new Date().toISOString();
    const ids = chosen.map((t) => t.id);
    const meta = { updated_by: userId, updated_at: now };
    let ok = 0, skipped = 0, failed = 0, lastErr = '';
    try {
      if (action === 'active' || action === 'inactive') {
        const r = await sb.from('letter_templates').update({ active: action === 'active', ...meta }).in('id', ids);
        if (r.error) throw r.error; ok = ids.length;
      } else if (action === 'type') {
        const r = await sb.from('letter_templates').update({ letter_type: type || null, ...meta }).in('id', ids);
        if (r.error) throw r.error; ok = ids.length;
      } else if (action === 'desc') {
        const r = await sb.from('letter_templates').update({ description: desc.trim() || null, ...meta }).in('id', ids);
        if (r.error) throw r.error; ok = ids.length;
      } else if (action === 'replace') {
        for (const t of chosen) {
          const nt = renamed(t);
          if (nt === t.title) { skipped++; continue; }
          const r = await sb.from('letter_templates').update({ title: nt, ...meta }).eq('id', t.id);
          if (r.error) { failed++; lastErr = r.error.message; } else ok++;
        }
      } else if (action === 'move') {
        const dest = target === '__umum' ? null : target;
        for (const t of chosen) {
          if (t.group_id === dest) { skipped++; continue; }
          if (t.letter_type && allRows.some((x) => x.id !== t.id && x.group_id === dest && x.letter_type === t.letter_type)) { skipped++; continue; }
          const r = await sb.from('letter_templates').update({ group_id: dest, ...meta }).eq('id', t.id);
          if (r.error) { failed++; lastErr = r.error.message; } else ok++;
        }
      } else if (action === 'copy') {
        const dest = target === '__umum' ? null : target;
        const dg = groups.find((g) => g.id === dest);
        for (const t of chosen) {
          if (t.group_id === dest) { skipped++; continue; }
          if (t.letter_type && allRows.some((x) => x.group_id === dest && x.letter_type === t.letter_type)) { skipped++; continue; }
          const sg = groups.find((g) => g.id === t.group_id);
          let title = t.title;
          if (sg?.code && dg?.code) title = title.replace(new RegExp(`\\b${sg.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), dg.code);
          const id = crypto.randomUUID(), path = `${id}/v1.docx`;
          const cp = await sb.storage.from('templates').copy(t.file_path, path);
          if (cp.error) { failed++; lastErr = cp.error.message; continue; }
          const r = await sb.from('letter_templates').insert({ id, title, group_id: dest, letter_type: t.letter_type, description: t.description, file_path: path, file_name: t.file_name, file_size: t.file_size, version: 1, active: t.active, created_by: userId });
          if (r.error) { await sb.storage.from('templates').remove([path]); failed++; lastErr = r.error.message; } else ok++;
        }
      } else if (action === 'delete') {
        const r = await sb.from('letter_templates').delete().in('id', ids).select('file_path');
        if (r.error) throw r.error;
        ok = r.data?.length || 0;
        if (r.data?.length) await sb.storage.from('templates').remove(r.data.flatMap((x: any) => [x.file_path, `${x.file_path}.pdf`]));
      }
    } catch (err: any) {
      setBusy(false);
      setError(String(err?.message || 'Gagal menyimpan.'));
      return;
    }
    setBusy(false);
    const parts = [`${ok} template diproses`];
    if (skipped) parts.push(`${skipped} dilewati (sudah sama / tujuan sudah punya jenis yang sama)`);
    if (failed) parts.push(`${failed} gagal${lastErr ? ` (${lastErr})` : ''}`);
    await onDone(`Edit sekaligus: ${parts.join(', ')}.`, failed || skipped ? 'warn' : 'success');
  }

  const cur = ACTIONS.find((a) => a.key === action)!;
  const [confirmDel, setConfirmDel] = useState(false);

  return (
    <Portal><div className="dlg-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="dlg wide bulk-dlg" role="dialog" aria-modal="true" aria-labelledby="bk-title" onSubmit={run}>
        <div className="dlg-head"><h3 id="bk-title">Edit sekaligus · {scopeName}</h3><button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose} disabled={busy}><X size={17} /></button></div>

        <fieldset className="bk-step"><legend>1. Pilih template <b>({chosen.length}/{items.length})</b></legend>
          <label className="check bk-all"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(items.map((t) => t.id)))} />Pilih semua</label>
          <ul className="bk-list">
            {items.map((t) => (
              <li key={t.id}>
                <label className="check"><input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} />
                  <span className="bk-t"><b>{action === 'replace' && find && renamed(t) !== t.title ? <><s>{t.title}</s> → {renamed(t)}</> : t.title}</b><small>{t.letter_type ? `${t.letter_type} · ` : ''}{t.active ? 'Aktif' : 'Nonaktif'}</small></span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>

        <fieldset className="bk-step"><legend>2. Pilih tindakan</legend>
          <div className="bk-actions" role="radiogroup" aria-label="Tindakan">
            {ACTIONS.map((a) => (
              <label key={a.key} className={`bk-act${action === a.key ? ' on' : ''}${a.key === 'delete' ? ' danger' : ''}`}>
                <input type="radio" name="bk-action" checked={action === a.key} onChange={() => { setAction(a.key); setConfirmDel(false); setError(''); }} />{a.label}
              </label>
            ))}
          </div>
          <p className="muted small">{cur.hint}</p>

          {(action === 'move' || action === 'copy') && (
            <label className="dlg-field">Badan/departemen tujuan
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">— Pilih tujuan —</option>
                <option value="__umum">Umum (semua badan/departemen)</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
              {target && <small className="muted">Dari: {grpName(chosen[0]?.group_id ?? null)} → ke: {target === '__umum' ? 'Umum' : grpName(target)}. Jenis surat yang sudah ada di tujuan dilewati.</small>}
            </label>
          )}
          {action === 'type' && (
            <label className="dlg-field">Jenis surat baru
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">— Umum / tidak spesifik —</option>
                {JENIS_SURAT.map((j) => <option key={j.code} value={j.code}>{j.code} · {j.name} ({j.abbr})</option>)}
              </select>
            </label>
          )}
          {action === 'desc' && <label className="dlg-field">Keterangan baru (kosong = hapus keterangan)<textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></label>}
          {action === 'replace' && (
            <div className="dlg-fields two">
              <label className="dlg-field">Cari<input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Contoh: BPH" /></label>
              <label className="dlg-field">Ganti dengan<input value={repl} onChange={(e) => setRepl(e.target.value)} placeholder="Contoh: RISTEK" /></label>
              <p className="muted small full">{find ? `${replaceHits} dari ${chosen.length} nama akan berubah (pratinjau pada daftar di atas).` : 'Isi kolom Cari untuk melihat pratinjau.'}</p>
            </div>
          )}
          {action === 'delete' && (
            <label className="check bk-danger"><input type="checkbox" checked={confirmDel} onChange={(e) => setConfirmDel(e.target.checked)} />Saya mengerti, {chosen.length} template akan dihapus permanen.</label>
          )}
        </fieldset>

        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="dlg-actions">
          <button type="button" className="button ghost" onClick={onClose} disabled={busy}>Batal</button>
          <button className={`button ${action === 'delete' ? 'danger' : 'primary'}`} disabled={busy || !chosen.length || (action === 'delete' && !confirmDel)}>{busy ? 'Memproses…' : `Terapkan ke ${chosen.length} template`}</button>
        </div>
      </form>
    </div></Portal>
  );
}
