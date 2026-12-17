import { useEffect, useState } from 'react';
import { Mail, MessageCircle, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { DEFAULT_CC_TEMPLATE, DEFAULT_SIGN_TEMPLATE, signMessage, ccMessage, waLink, waNumber, waValid } from '../../lib/appUrl';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/useConfirm';
import type { AppSettings, CcRecipient, Profile } from '../../types';

type Props = { settings: AppSettings; ccRecipients: CcRecipient[]; user: any; onSaved: () => void };
const friendly = (m: string) => (/relation|schema cache|function/i.test(m) ? 'Fitur belum aktif di database. Jalankan supabase/update-v4.sql.' : /duplicate|unique/i.test(m) ? 'Akun tersebut sudah terhubung ke tembusan lain.' : m);

/** Pengaturan khusus Super Admin: tinggi footer bawaan, WhatsApp tembusan, dan daftar tembusan. */
export default function SuperAdminSettings({ settings, ccRecipients, user, onSaved }: Props) {
  const sb = supabase!;
  const [height, setHeight] = useState(String(settings.footer_height_cm));
  const [cc, setCc] = useState(settings.wa_country_code);
  const [tpl, setTpl] = useState(settings.wa_cc_template || DEFAULT_CC_TEMPLATE);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [edit, setEdit] = useState<Partial<CcRecipient> | null>(null);
  const [rMsg, setRMsg] = useState('');
  const [signTpl, setSignTpl] = useState(settings.wa_sign_template || DEFAULT_SIGN_TEMPLATE);
  const [testPhone, setTestPhone] = useState('');
  const [tab, setTab] = useState<'footer' | 'wa' | 'cc'>('footer');
  const { notify } = useToast();
  const { ask, dialog: confirmDialog } = useConfirm();

  useEffect(() => { setHeight(String(settings.footer_height_cm)); setCc(settings.wa_country_code); setTpl(settings.wa_cc_template || DEFAULT_CC_TEMPLATE); setSignTpl(settings.wa_sign_template || DEFAULT_SIGN_TEMPLATE); }, [settings]);
  useEffect(() => {
    sb.from('profiles').select('id,full_name,email,role,status,created_at').eq('status', 'active').order('full_name').then(({ data }) => setProfiles((data || []) as Profile[]));
  }, [sb]);

  async function saveGeneral(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const h = Number(height.replace(',', '.'));
    if (!Number.isFinite(h) || h < 1 || h > 10) { setMsg({ kind: 'error', text: 'Tinggi footer 1–10 cm.' }); return; }
    const code = cc.replace(/[^0-9]/g, '');
    if (!code) { setMsg({ kind: 'error', text: 'Kode negara WhatsApp wajib diisi (mis. 62).' }); return; }
    setBusy(true);
    const rows = [
      { key: 'footer_height_cm', value: String(Math.round(h * 100) / 100) },
      { key: 'wa_country_code', value: code },
      { key: 'wa_cc_template', value: tpl.trim() === DEFAULT_CC_TEMPLATE ? '' : tpl.trim() },
      { key: 'wa_sign_template', value: signTpl.trim() === DEFAULT_SIGN_TEMPLATE ? '' : signTpl.trim() },
    ].map((r) => ({ ...r, updated_by: user.id, updated_at: new Date().toISOString() }));
    const r = await sb.from('app_settings').upsert(rows);
    setBusy(false);
    if (r.error) { setMsg({ kind: 'error', text: friendly(r.error.message) }); return; }
    setMsg({ kind: 'ok', text: 'Pengaturan Super Admin disimpan.' });
    notify('Pengaturan Super Admin disimpan.', 'success');
    onSaved();
  }

  async function saveRecipient(e: React.FormEvent) {
    e.preventDefault();
    if (!edit?.name?.trim()) return;
    setRMsg('');
    const row = { name: edit.name.trim(), position: edit.position?.trim() || null, phone: edit.phone?.trim() || null, user_id: edit.user_id || null, is_default: Boolean(edit.is_default), active: edit.active !== false };
    const r = edit.id ? await sb.from('cc_recipients').update(row).eq('id', edit.id) : await sb.from('cc_recipients').insert(row);
    if (r.error) { setRMsg(friendly(r.error.message)); return; }
    setEdit(null);
    notify('Tembusan disimpan.', 'success');
    onSaved();
  }

  async function removeRecipient(c: CcRecipient) {
    if (!(await ask({ title: 'Hapus tembusan?', body: <p><b>{c.name}</b> akan dihapus dari daftar. Dokumen yang sudah memakainya tetap menyimpan nama dan statusnya.</p> }))) return;
    const r = await sb.from('cc_recipients').delete().eq('id', c.id);
    if (r.error) { setRMsg(friendly(r.error.message)); return; }
    notify('Tembusan dihapus.', 'success');
    onSaved();
  }

  const sample = ccMessage(tpl, { name: 'Nama Tembusan', number: '001/HMTE/XI/2026', title: 'Surat Undangan Rapat', group: 'Badan Pengurus Harian', url: `${location.origin}${location.pathname}#/tembusan` });

  return (
    <>
      {confirmDialog}
      <section className="panel">
        <div className="panel-head"><div><h3>Pengaturan Super Admin</h3><p>Hanya Super Admin yang dapat mengubah bagian ini. Daftar badan/departemen diatur di Manajemen Dokumen → Kelola badan/departemen.</p></div></div>
        <div className="tabs" role="tablist" aria-label="Bagian pengaturan">
          <button type="button" role="tab" aria-selected={tab === 'footer'} className={`tab ${tab === 'footer' ? 'on' : ''}`} onClick={() => setTab('footer')}>Footer QR</button>
          <button type="button" role="tab" aria-selected={tab === 'wa'} className={`tab ${tab === 'wa' ? 'on' : ''}`} onClick={() => setTab('wa')}>WhatsApp</button>
          <button type="button" role="tab" aria-selected={tab === 'cc'} className={`tab ${tab === 'cc' ? 'on' : ''}`} onClick={() => setTab('cc')}>Daftar tembusan <b>{ccRecipients.length}</b></button>
        </div>
        <form className="acc-form wide-form" onSubmit={saveGeneral} hidden={tab === 'cc'}>
          <div hidden={tab !== 'footer'}>
          <h4>Footer QR</h4>
          <label>Tinggi footer bawaan (cm)<input type="number" step="0.1" min={1} max={10} value={height} onChange={(e) => setHeight(e.target.value)} /></label>
          <p className="muted small">Lebar bawaan tetap 17 cm. Tinggi ini dipakai setiap kali dokumen baru dibuka di menu Penandatanganan; pengguna masih dapat menyesuaikannya per dokumen.</p>
          </div>
          <div hidden={tab !== 'wa'}>
          <h4>Pesan WhatsApp ke tembusan</h4>
          <label>Kode negara nomor HP<input value={cc} inputMode="numeric" maxLength={4} onChange={(e) => setCc(e.target.value)} /></label>
          <label>Templat pesan<textarea className="footer-text" rows={8} maxLength={1200} value={tpl} onChange={(e) => setTpl(e.target.value)} /></label>
          <p className="muted small">Placeholder: <span className="mono">{'{nama} {nomor} {perihal} {badan} {tautan}'}</span>. Pesan dibuka lewat WhatsApp (tombol WhatsApp di Detail dokumen), nomor diambil dari daftar tembusan di bawah.</p>
          <h4>Pesan WhatsApp sekretaris ke penandatangan</h4>
          <label>Templat permintaan tanda tangan<textarea className="footer-text" rows={8} maxLength={1200} value={signTpl} onChange={(e) => setSignTpl(e.target.value)} /></label>
          <p className="muted small">Placeholder: <span className="mono">{'{nama} {nomor} {perihal} {badan} {catatan} {tautan}'}</span>. {'{catatan}'} diisi sekretaris per dokumen (boleh kosong). Nomor HP diambil dari Database Pengurus.</p>
          <div className="notice"><b>Contoh pesan:</b><pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', font: 'inherit' }}>{signMessage(signTpl, { name: 'Nama Penandatangan', number: '001/HMTE/XI/2026', title: 'Surat Undangan Rapat', group: 'Badan Pengurus Harian', note: 'Mohon ditandatangani sebelum Jumat', url: `${location.origin}${location.pathname}#/penandatanganan` })}</pre></div>
          <label>Uji kirim ke nomor HP<input value={testPhone} inputMode="tel" placeholder="0812xxxxxxx" onChange={(e) => setTestPhone(e.target.value)} /></label>
          {testPhone && !waValid(testPhone, cc) && <p className="error">Nomor belum sah. Contoh: 0812xxxxxxx atau {cc || '62'}812xxxxxxx.</p>}
          {waValid(testPhone, cc) && <p className="muted small">Akan dikirim ke +{waNumber(testPhone, cc)}. <a className="button ghost sm" href={waLink(testPhone, sample, cc)} target="_blank" rel="noopener noreferrer"><MessageCircle size={13} />Kirim pesan uji</a></p>}
          <div className="notice"><b>Contoh pesan:</b><pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', font: 'inherit' }}>{sample}</pre></div>
          </div>
          <button className="button primary" disabled={busy}><Save size={15} />{busy ? 'Menyimpan…' : 'Simpan pengaturan'}</button>
          {msg && <p className={msg.kind === 'ok' ? 'ok' : 'error'} role="status">{msg.text}</p>}
        </form>
      </section>

      <section className="panel" hidden={tab !== 'cc'}>
        <div className="panel-head">
          <div><h3>Daftar tembusan</h3><p>Penerima tembusan dokumen. Dokumen yang sudah ditandatangani baru dapat diunduh setelah semua tembusannya meng-ACC. Hubungkan ke akun agar penerima dapat meng-ACC sendiri di menu Tembusan.</p></div>
          <button type="button" className="button primary sm" onClick={() => setEdit({ name: '', position: '', phone: '', user_id: null, is_default: false, active: true })}><Plus size={14} />Tambah</button>
        </div>
        {rMsg && <p className="error">{rMsg}</p>}
        {edit && (
          <form className="form-grid" onSubmit={saveRecipient}>
            <label>Nama<input required maxLength={80} value={edit.name || ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
            <label>Jabatan<input maxLength={80} value={edit.position || ''} onChange={(e) => setEdit({ ...edit, position: e.target.value })} /></label>
            <label>Nomor WhatsApp<input inputMode="tel" maxLength={30} value={edit.phone || ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} placeholder="0812xxxxxxx" /></label>
            <label>Akun penerima (untuk ACC)
              <select value={edit.user_id || ''} onChange={(e) => setEdit({ ...edit, user_id: e.target.value || null })}>
                <option value="">Tidak dihubungkan (admin meng-ACC atas nama)</option>
                {profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.email ? ` · ${p.email}` : ''}</option>)}
              </select>
            </label>
            <label className="check"><input type="checkbox" checked={Boolean(edit.is_default)} onChange={(e) => setEdit({ ...edit, is_default: e.target.checked })} />Tembusan bawaan: otomatis dipasang di setiap dokumen baru</label>
            <label className="check"><input type="checkbox" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Aktif</label>
            <div className="form-actions">
              <button className="button primary sm"><Save size={14} />Simpan</button>{' '}
              <button type="button" className="button ghost sm" onClick={() => setEdit(null)}>Batal</button>
            </div>
          </form>
        )}
        <div>
          {ccRecipients.map((c) => (
            <div key={c.id} className="cc-admin-row">
              <span><b>{c.name}</b>{!c.active && <small className="muted"> (nonaktif)</small>}</span>
              <span>{c.position || '—'}</span>
              <span className="mono">{c.phone || '—'}</span>
              <span>{profiles.find((p) => p.id === c.user_id)?.full_name || <small className="muted">Tanpa akun</small>}{c.is_default && <small className="muted"> · bawaan</small>}</span>
              <span className="row-actions">
                <button type="button" className="button ghost sm" onClick={() => setEdit(c)}><Pencil size={13} />Ubah</button>
                <button type="button" className="button danger sm" onClick={() => removeRecipient(c)}><Trash2 size={13} />Hapus</button>
              </span>
            </div>
          ))}
          {!ccRecipients.length && <div className="empty-state"><Mail size={26} /><b>Belum ada tembusan</b><p>Tambahkan penerima tembusan agar dokumen bertanda tangan bisa di-ACC sebelum diunduh.</p></div>}
        </div>
      </section>
    </>
  );
}
