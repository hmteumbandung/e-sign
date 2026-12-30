import type { Signer } from '../../types';
import { useEffect, useState } from 'react';
import { MENU_ITEMS, MENU_ROLES, parseHidden } from '../../lib/sidebarMenu';
import type { HiddenMenu } from '../../lib/sidebarMenu';
import { Mail, MessageCircle, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { DEFAULT_CC_TEMPLATE, DEFAULT_SIGN_TEMPLATE, signMessage, ccMessage, waLink, waNumber, waValid } from '../../lib/appUrl';
import WaNotifyPanel from './WaNotifyPanel';
import BackupPanel from './BackupPanel';
import { CERT_ROLES, parseCertAccess, type CertAccess } from '../../lib/certAccess';
import { secretaryOf } from '../../lib/secretary';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/useConfirm';
import { buildVerifyUrl, renderQrBlock } from '../esign/pdfStamp';
import type { AppSettings, CcRecipient, DocGroup, Profile } from '../../types';
import { ErrorNote, ResultNote } from '../../components/StateBlocks';
import { DEFAULT_FOOTER_TEXT } from '../esign/pdfStamp';
import { GUEST_ITEMS, parseGuestHidden } from '../../lib/sidebarMenu';
import { SEKDEP_ALL, autoScopeGroup, parseSekdepMap } from '../../lib/jabatan';
import { BAGIAN, hiddenParts } from '../panduan/panduanData';
import { SIG_METHODS, activeSigMethods, type Tab } from '../esign/esignUtils';

type Props = { groups?: DocGroup[]; signers: Signer[]; settings: AppSettings; ccRecipients: CcRecipient[]; user: any; onSaved: () => void };
const friendly = (m: string) => (/relation|schema cache|function/i.test(m) ? 'Fitur belum aktif di database. Jalankan supabase/update-v4.sql (dan update-v11.sql untuk tolak/revisi WhatsApp).' : /duplicate|unique/i.test(m) ? 'Akun tersebut sudah terhubung ke tembusan lain.' : m);

/** Pengaturan khusus Super Admin: tinggi footer bawaan, WhatsApp tembusan, dan daftar tembusan. */
export default function SuperAdminSettings({ groups = [], signers, settings, ccRecipients, user, onSaved }: Props) {
  const sb = supabase!;
  const [width, setWidth] = useState(String(settings.footer_width_cm || 17));
  const [footerTxt, setFooterTxt] = useState(settings.footer_text || DEFAULT_FOOTER_TEXT);
  const [height, setHeight] = useState(String(settings.footer_height_cm));
  const [fontPt, setFontPt] = useState(settings.footer_font_pt ? String(settings.footer_font_pt) : '');
  const [qrLogo, setQrLogo] = useState(settings.footer_qr_logo);
  const [logoPct, setLogoPct] = useState(settings.footer_qr_logo_pct || 27);
  const [certCm, setCertCm] = useState(String(settings.cert_qr_cm || 4));
  const [preview, setPreview] = useState<{ url: string; pt: number; fits: boolean } | null>(null);
  const [cc, setCc] = useState(settings.wa_country_code);
  const [adminPhone, setAdminPhone] = useState(settings.wa_admin_phone.startsWith('owner:') ? settings.wa_admin_phone : '');
  const [tpl, setTpl] = useState(settings.wa_cc_template || DEFAULT_CC_TEMPLATE);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [edit, setEdit] = useState<Partial<CcRecipient> | null>(null);
  const [rMsg, setRMsg] = useState('');
  const [themeOn, setThemeOn] = useState(settings.theme_switch !== '0');
  useEffect(() => { setThemeOn(settings.theme_switch !== '0'); }, [settings.theme_switch]);
  const [pdnOff, setPdnOff] = useState(() => hiddenParts(settings.panduan_hidden));
  useEffect(() => { setPdnOff(hiddenParts(settings.panduan_hidden)); }, [settings.panduan_hidden]);
  const [waAuto, setWaAuto] = useState(settings.wa_auto);
  useEffect(() => { setWaAuto(settings.wa_auto); }, [settings.wa_auto]);
  const [signTpl, setSignTpl] = useState(settings.wa_sign_template || DEFAULT_SIGN_TEMPLATE);
  const [testPhone, setTestPhone] = useState('');
  const [tab, setTab] = useState<'footer' | 'wa' | 'cc' | 'menu' | 'sig' | 'sekdep' | 'cert' | 'panduan'>('footer');
  const [certAcc, setCertAcc] = useState<CertAccess>(() => parseCertAccess(settings.cert_access));
  useEffect(() => { setCertAcc(parseCertAccess(settings.cert_access)); }, [settings.cert_access]);
  const [sigOn, setSigOn] = useState<Tab[]>(() => activeSigMethods(settings.sig_methods));
  const [sekMap, setSekMap] = useState<Record<string, string>>(() => parseSekdepMap(settings.sekdep_map));
  useEffect(() => { setSekMap(parseSekdepMap(settings.sekdep_map)); }, [settings.sekdep_map]);
  const [guestHidden, setGuestHidden] = useState<string[]>(() => parseGuestHidden(settings.sidebar_guest));
  const [hidden, setHidden] = useState<HiddenMenu>(() => parseHidden(settings.sidebar_menu));
  const { notify } = useToast();
  const { ask, dialog: confirmDialog } = useConfirm();

  useEffect(() => { setGuestHidden(parseGuestHidden(settings.sidebar_guest)); }, [settings.sidebar_guest]);
  useEffect(() => { setSigOn(activeSigMethods(settings.sig_methods)); setWidth(String(settings.footer_width_cm || 17)); setFooterTxt(settings.footer_text || DEFAULT_FOOTER_TEXT); setHeight(String(settings.footer_height_cm)); setFontPt(settings.footer_font_pt ? String(settings.footer_font_pt) : ''); setQrLogo(settings.footer_qr_logo); setLogoPct(settings.footer_qr_logo_pct || 27); setCertCm(String(settings.cert_qr_cm || 4)); setCc(settings.wa_country_code); setAdminPhone(settings.wa_admin_phone.startsWith('owner:') ? settings.wa_admin_phone : ''); setTpl(settings.wa_cc_template || DEFAULT_CC_TEMPLATE); setSignTpl(settings.wa_sign_template || DEFAULT_SIGN_TEMPLATE); }, [settings]);
  // Pratinjau footer langsung (memakai tata letak yang sama dengan hasil PDF)
  useEffect(() => {
    const h = Number(height.replace(',', '.'));
    const pt = Number(fontPt.replace(',', '.'));
    if (!Number.isFinite(h) || h < 1 || h > 10 || (fontPt.trim() !== '' && !(pt >= 5 && pt <= 16))) { setPreview(null); return; }
    let off = false;
    const t = window.setTimeout(() => {
      const id = '3f9c2a1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f';
      renderQrBlock({
        verificationId: id, verifyUrl: buildVerifyUrl(id), signerName: 'Nama Penandatangan', signerPosition: 'Jabatan',
        originalSha256: '0'.repeat(64), signedAt: new Date(), documentNumber: '001/HMTE/XII/2026',
        footerText: footerTxt.trim() || DEFAULT_FOOTER_TEXT, footerFontPt: fontPt.trim() === '' ? 0 : pt, qrLogo, qrLogoPct: logoPct,
      }, h / (Number(width.replace(',', '.')) || 17)).then((r) => { if (!off) setPreview({ url: r.dataUrl, pt: r.model.fontPt, fits: r.model.fontFits }); }).catch(() => { if (!off) setPreview(null); });
    }, 200);
    return () => { off = true; window.clearTimeout(t); };
  }, [height, width, footerTxt, fontPt, qrLogo, logoPct]);

  useEffect(() => {
    sb.from('profiles').select('id,full_name,email,role,status,created_at').eq('status', 'active').order('full_name').then(({ data }) => setProfiles((data || []) as Profile[]));
  }, [sb]);

  async function saveGeneral(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const h = Number(height.replace(',', '.'));
    if (!Number.isFinite(h) || h < 1 || h > 10) { setMsg({ kind: 'error', text: 'Tinggi footer 1–10 cm.' }); return; }
    const w = Number(width.replace(',', '.'));
    if (!Number.isFinite(w) || w < 8 || w > 21) { setMsg({ kind: 'error', text: 'Lebar footer 8–21 cm.' }); return; }
    const pt = fontPt.trim() === '' ? 0 : Number(fontPt.replace(',', '.'));
    if (fontPt.trim() !== '' && !(pt >= 5 && pt <= 16)) { setMsg({ kind: 'error', text: 'Ukuran huruf footer 5–16 pt (kosongkan untuk otomatis).' }); return; }
    const cm = Number(certCm.replace(',', '.'));
    if (!(cm >= 2 && cm <= 10)) { setMsg({ kind: 'error', text: 'Ukuran barcode sertifikat 2–10 cm.' }); return; }
    if (!sigOn.length) { setMsg({ kind: 'error', text: 'Aktifkan minimal satu metode tanda tangan.' }); return; }
    const code = cc.replace(/[^0-9]/g, '');
    if (!code) { setMsg({ kind: 'error', text: 'Kode negara WhatsApp wajib diisi (mis. 62).' }); return; }
    setBusy(true);
    const rows = [
      { key: 'footer_width_cm', value: String(Math.round(w * 100) / 100) },
      { key: 'footer_text', value: footerTxt.trim() === DEFAULT_FOOTER_TEXT ? '' : footerTxt.trim() },
      { key: 'footer_height_cm', value: String(Math.round(h * 100) / 100) },
      { key: 'footer_font_pt', value: pt ? String(Math.round(pt * 10) / 10) : '' },
      { key: 'footer_qr_logo', value: qrLogo ? '1' : '0' },
      { key: 'footer_qr_logo_pct', value: String(logoPct) },
      { key: 'cert_qr_cm', value: String(Math.round(cm * 10) / 10) },
      { key: 'wa_country_code', value: code },
      { key: 'theme_switch', value: themeOn ? '1' : '0' },
      { key: 'panduan_hidden', value: pdnOff.length ? JSON.stringify(pdnOff) : '' },
      { key: 'wa_auto', value: JSON.stringify(waAuto) },
      { key: 'wa_cc_template', value: tpl.trim() === DEFAULT_CC_TEMPLATE ? '' : tpl.trim() },
      { key: 'wa_sign_template', value: signTpl.trim() === DEFAULT_SIGN_TEMPLATE ? '' : signTpl.trim() },
      { key: 'wa_admin_phone', value: adminPhone.trim() },
      { key: 'sekdep_map', value: Object.keys(sekMap).length ? JSON.stringify(sekMap) : '' },
      { key: 'cert_access', value: JSON.stringify(certAcc) },
      { key: 'sig_methods', value: sigOn.length === SIG_METHODS.length ? '' : sigOn.join(',') },
      { key: 'sidebar_guest', value: guestHidden.length ? JSON.stringify(guestHidden) : '' },
      { key: 'sidebar_menu', value: JSON.stringify({ secretary: hidden.secretary || [], signer: hidden.signer || [] }) },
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
        <div className="tabs set-tabs" role="tablist" aria-label="Bagian pengaturan">
          <button type="button" role="tab" aria-selected={tab === 'footer'} className={`tab ${tab === 'footer' ? 'on' : ''}`} onClick={() => setTab('footer')}>Footer QR</button>
          <button type="button" role="tab" aria-selected={tab === 'wa'} className={`tab ${tab === 'wa' ? 'on' : ''}`} onClick={() => setTab('wa')}>WhatsApp</button>
          <button type="button" role="tab" aria-selected={tab === 'sekdep'} className={`tab ${tab === 'sekdep' ? 'on' : ''}`} onClick={() => setTab('sekdep')}>Sekretaris departemen</button>
          <button type="button" role="tab" aria-selected={tab === 'cert'} className={`tab ${tab === 'cert' ? 'on' : ''}`} onClick={() => setTab('cert')}>Sertifikat Pengurus</button>
          <button type="button" role="tab" aria-selected={tab === 'sig'} className={`tab ${tab === 'sig' ? 'on' : ''}`} onClick={() => setTab('sig')}>Tanda tangan</button>
          <button type="button" role="tab" aria-selected={tab === 'menu'} className={`tab ${tab === 'menu' ? 'on' : ''}`} onClick={() => setTab('menu')}>Menu</button>
          <button type="button" role="tab" aria-selected={tab === 'panduan'} className={`tab ${tab === 'panduan' ? 'on' : ''}`} onClick={() => setTab('panduan')}>Panduan</button>
          <button type="button" role="tab" aria-selected={tab === 'cc'} className={`tab ${tab === 'cc' ? 'on' : ''}`} onClick={() => setTab('cc')}>Tembusan <b>{ccRecipients.length}</b></button>
        </div>
        <form className="acc-form wide-form" onSubmit={saveGeneral} hidden={tab === 'cc'}>
          <div className="set-stack" hidden={tab !== 'footer'}>
          <section className="set-card">
          <h4>Footer QR</h4>
          <div className="set-grid">
          <label>Lebar footer (cm)<input type="number" step="0.5" min={8} max={21} value={width} onChange={(e) => setWidth(e.target.value)} /></label>
          <label>Tinggi footer (cm)<input type="number" step="0.1" min={1} max={10} value={height} onChange={(e) => setHeight(e.target.value)} /></label>
          </div>
          <p className="muted small">Bawaan 17 × 2 cm. Ukuran ini berlaku untuk semua dokumen yang ditandatangani; pengguna tidak dapat mengubahnya di halaman Penandatanganan.</p>
          <label>Ukuran huruf teks footer (pt)<input type="number" step="0.5" min={5} max={16} value={fontPt} placeholder="Otomatis" onChange={(e) => setFontPt(e.target.value)} /></label>
          <p className="muted small">Kosong = otomatis menyesuaikan tinggi footer. Jika teks tidak muat pada tinggi footer, ukuran diperkecil seperlunya agar tidak terpotong; naikkan tinggi footer untuk huruf lebih besar.</p>
          <label>Teks footer<textarea className="footer-text" rows={5} maxLength={600} value={footerTxt} onChange={(e) => setFooterTxt(e.target.value)} /></label>
          <p className="muted small">Placeholder: <span className="mono">{'{penandatangan} {jabatan} {waktu} {kode} {nomor}'}</span>. Dipakai pada semua dokumen; tidak dapat diubah di halaman Penandatanganan.</p>
          </section>
          <section className="set-card">
          <h4>Logo pada QR</h4>
          <label className="check"><input type="checkbox" checked={qrLogo} onChange={(e) => setQrLogo(e.target.checked)} />Tampilkan logo HMTE di tengah QR</label>
          <p className="muted small">Logo kecil di tengah QR; QR tetap dapat dipindai dan tautan verifikasinya tidak berubah. Dengan logo, QR memakai koreksi kesalahan lebih tinggi sehingga kotaknya sedikit lebih rapat. Matikan bila ingin QR paling sederhana.</p>
          {qrLogo && <>
            <label><span>Ukuran logo di QR: <b>{logoPct}%</b> dari lebar QR</span><input type="range" min={12} max={40} step={1} value={logoPct} onChange={(e) => setLogoPct(Number(e.target.value))} /></label>
            <p className="muted small">Bawaan 27%. Makin besar logo makin sulit QR dipindai: sampai 33% masih cukup aman; di atas 33% QR otomatis dibuat lebih rapat dan lebih sulit dibaca HP. Pindai hasil cetak dengan HP sebelum dipakai.</p>
            {logoPct > 33 && <ErrorNote small>Peringatan: logo besar membuat QR lebih sulit dipindai.</ErrorNote>}
          </>}
          </section>
          <section className="set-card">
          <h4>Barcode sertifikat</h4>
          <label>Ukuran barcode sertifikat (cm, persegi)<input type="number" step="0.5" min={2} max={10} value={certCm} onChange={(e) => setCertCm(e.target.value)} /></label>
          <p className="muted small">Berlaku untuk dokumen berjenis <b>16 · Sertifikat</b>: hanya barcode dengan logo HMTE di tengah (tanpa kode dan tulisan footer). Bawaan 4 × 4 cm. Saat dipindai, barcode membuka halaman khusus verifikasi sertifikat. Ukuran logo mengikuti pengaturan di atas.</p>
          </section>
          <section className="set-card">
          <div className="notice"><b>Pratinjau footer</b>
            {preview ? <>
              <img className="footer-preview" src={preview.url} alt="Pratinjau footer QR" style={{ marginTop: 8 }} />
              <p className="muted small" style={{ margin: '6px 0 0' }}>Ukuran huruf efektif: <b>{preview.pt} pt</b>.{!preview.fits && <> <span className="error">Ukuran yang diminta tidak muat pada tinggi footer, otomatis diperkecil.</span></>}</p>
            </> : <p className="muted small" style={{ margin: '6px 0 0' }}>Isi lebar (8–21 cm), tinggi footer (1–10 cm) dan ukuran huruf (5–16 pt) yang sah untuk melihat pratinjau.</p>}
          </div>
          </section>
          </div>
          <div className="set-stack" hidden={tab !== 'sekdep'}>
            <h4>Folder departemen tiap sekretaris</h4>
            <p className="muted small">Sekretaris yang dibatasi hanya dapat membuat, mengedit, dan menghapus dokumen di folder departemennya (semua dokumen tetap terlihat). Pilih folder untuk tiap akun sekretaris, atau biarkan <b>Otomatis</b> (dikenali dari jabatan "Sekretaris Departemen …" dan kolom Departemen pada Database Pengurus). <b>Tidak dibatasi</b> untuk Sekretaris Umum atau yang boleh mengelola semua folder.</p>
            {(() => {
              const secs = profiles.filter((p) => p.role === 'secretary');
              if (!secs.length) return <p className="muted">Belum ada akun sekretaris aktif.</p>;
              return (
                <div className="sekdep-list">
                  {secs.map((p) => {
                    const auto = autoScopeGroup(p.id, signers, groups);
                    const autoText = auto === null ? 'Otomatis: tidak dibatasi (bukan Sekretaris Departemen)' : auto ? `Otomatis: ${groups.find((g) => g.id === auto)?.name}` : 'Otomatis: departemen tidak dikenali';
                    const cur = sekMap[p.id] || '';
                    const status = cur === SEKDEP_ALL ? { t: 'Tidak dibatasi', c: 'good' } : cur && groups.some((g) => g.id === cur) ? { t: groups.find((g) => g.id === cur)!.name, c: 'good' } : auto === null ? { t: 'Tidak dibatasi', c: 'good' } : auto ? { t: groups.find((g) => g.id === auto)?.name || '', c: 'good' } : { t: 'Belum diatur', c: 'bad' };
                    return (
                      <div className="sekdep-row" key={p.id}>
                        <div className="sekdep-who"><b>{p.full_name}</b><small>{p.email}</small></div>
                        <select aria-label={`Folder untuk ${p.full_name}`} value={cur} onChange={(e) => setSekMap((m) => { const n = { ...m }; if (e.target.value) n[p.id] = e.target.value; else delete n[p.id]; return n; })}>
                          <option value="">{autoText}</option>
                          <option value={SEKDEP_ALL}>Tidak dibatasi (semua folder)</option>
                          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </select>
                        <span className={`status ${status.c}`}>{status.t}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
            <p className="muted small">Perubahan berlaku setelah menekan <b>Simpan</b> di bawah. Aturan ini dijaga juga oleh database (jalankan <span className="mono">update-v12-batas-sekdep.sql</span> lalu <span className="mono">update-v12-sekdep-setelan.sql</span>).</p>
          </div>
          <div className="set-stack" hidden={tab !== 'cert'}>
          <section className="set-card">
            <h4>Izin menu Sertifikat Pengurus</h4>
            <p className="muted small"><b>Pratinjau</b> dapat dilihat semua pengguna yang login. <b>Cetak</b> (menerbitkan sertifikat) dan <b>Desain template</b> hanya untuk peran yang Anda centang; Super Admin selalu boleh. Izin Desain juga dijaga database (jalankan <span className="mono">update-v20-izin-sertifikat.sql</span>); izin Cetak mengatur tampilan, sedangkan penerbitan tetap mengikuti aturan tabel dokumen.</p>
            <div className="menu-matrix" role="group" aria-label="Izin sertifikat pengurus">
              <div className="mm-head"><span>Mode</span>{CERT_ROLES.map((r) => <span key={r.role}>{r.label}</span>)}</div>
              {(['print', 'design'] as const).map((k) => (
                <div className="mm-row" key={k}><span>{k === 'print' ? 'Cetak' : 'Desain template'}</span>
                  {CERT_ROLES.map((r) => <label key={r.role} className="mm-cell"><input type="checkbox" aria-label={`${k === 'print' ? 'Cetak' : 'Desain'} untuk ${r.label}`} checked={certAcc[k].includes(r.role)} onChange={(e) => setCertAcc((a) => ({ ...a, [k]: e.target.checked ? [...a[k], r.role] : a[k].filter((x) => x !== r.role) }))} /></label>)}
                </div>
              ))}
            </div>
          </section>
          </div>
          <div className="set-stack" hidden={tab !== 'sig'}>
          <section className="set-card">
            <h4>Metode tanda tangan di halaman Penandatanganan</h4>
            <p className="muted small">Aktif = tab metode itu tampil; nonaktif = disembunyikan. Minimal satu harus aktif. Bila hanya satu aktif, pilihan tab tidak ditampilkan dan langsung memakai metode itu. Metode "Database" hanya tampil bila Supabase terhubung.</p>
            {SIG_METHODS.map((m) => (
              <label key={m.key} className="check"><input type="checkbox" checked={sigOn.includes(m.key)} onChange={(e) => setSigOn((l) => e.target.checked ? [...l, m.key] : l.filter((k) => k !== m.key))} />{m.label}{m.key === 'draw' ? ' — menggambar langsung di layar' : m.key === 'upload' ? ' — mengunggah gambar tanda tangan (PNG)' : ' — memakai tanda tangan tersimpan di Database Tanda Tangan'}</label>
            ))}
            {!sigOn.length && <ErrorNote small>Aktifkan minimal satu metode.</ErrorNote>}
          </section>
          </div>
          <div className="set-stack" hidden={tab !== 'panduan'}>
            <section className="set-card" style={{ gridColumn: '1 / -1' }}>
              <h4>Bagian panduan yang ditampilkan</h4>
              <p className="muted small">Hilangkan centang untuk menyembunyikan bagian dari menu Panduan Pengguna, lalu simpan.</p>
              <div className="pdn-toggle">
                {BAGIAN.map((b, i) => <label key={b[0]} className="check"><input type="checkbox" checked={!pdnOff.includes(i + 1)} onChange={(e) => setPdnOff((o) => (e.target.checked ? o.filter((x) => x !== i + 1) : [...o, i + 1]))} />{i + 1}. {b[0]}</label>)}
              </div>
            </section>
          </div>
          <div className="set-stack" hidden={tab !== 'menu'}>
          <section className="set-card">
            <h4>Tema tampilan</h4>
            <label><input type="checkbox" checked={themeOn} onChange={(e) => setThemeOn(e.target.checked)} /> Izinkan pengguna mengganti tema (Cerah, Gelap, Bawaan sistem)</label>
            <p>Jika dimatikan, tombol tema disembunyikan dan aplikasi selalu memakai mode cerah. Tekan Simpan untuk menerapkan.</p>
          </section>
          <section className="set-card">
            <h4>Menu sidebar per peran</h4>
            <p className="muted small">Centang menu yang ditampilkan di sidebar untuk Sekretaris dan Penandatangan. Admin dan Super Admin selalu melihat semua menu. Dashboard dan Akun Saya selalu tampil. Ini hanya mengatur tampilan sidebar; hak akses data tetap diatur oleh peran.</p>
            <div className="menu-matrix" role="group" aria-label="Menu sidebar per peran">
              <div className="mm-head"><span>Menu</span>{MENU_ROLES.map((r) => <span key={r.role}>{r.label}</span>)}</div>
              {MENU_ITEMS.map((m) => (
                <div className="mm-row" key={m.path}>
                  <span>{m.label}{m.locked && <small className="muted"> (selalu tampil)</small>}</span>
                  {MENU_ROLES.map((r) => {
                    const off = (hidden[r.role] || []).includes(m.path);
                    return <label key={r.role} className="mm-cell"><input type="checkbox" disabled={m.locked} checked={!off} aria-label={`${m.label} untuk ${r.label}`} onChange={(e) => setHidden((h) => { const cur = new Set(h[r.role] || []); if (e.target.checked) cur.delete(m.path); else cur.add(m.path); return { ...h, [r.role]: [...cur] }; })} /></label>;
                  })}
                </div>
              ))}
            </div>
            <button type="button" className="button ghost sm" onClick={() => setHidden({ secretary: [], signer: [] })}>Tampilkan semua menu</button>
          </section>
          <section className="set-card">
            <h4>Menu sidebar untuk tamu (belum login)</h4>
            <p className="muted small">Menu yang terlihat oleh pengunjung yang belum masuk. Dashboard selalu tampil. Ini hanya mengatur tampilan sidebar; halaman publik (verifikasi dokumen dan sertifikat) tetap dapat dibuka lewat tautan/QR. Bawaan: semua menu tampil.</p>
            <div className="menu-matrix guest-matrix" role="group" aria-label="Menu sidebar untuk tamu">
              {GUEST_ITEMS.map((m) => (
                <div className="mm-row" key={m.path}>
                  <span>{m.label}{m.locked && <small className="muted"> (selalu tampil)</small>}</span>
                  <label className="mm-cell"><input type="checkbox" disabled={m.locked} checked={!guestHidden.includes(m.path)} aria-label={`${m.label} untuk tamu`} onChange={(e) => setGuestHidden((l) => e.target.checked ? l.filter((x) => x !== m.path) : [...l, m.path])} /></label>
                </div>
              ))}
            </div>
            <div className="btn-row">
              <button type="button" className="button ghost sm" onClick={() => setGuestHidden(GUEST_ITEMS.filter((m) => !m.locked && m.path !== '/verifikasi').map((m) => m.path))}>Hanya Dashboard &amp; Verifikasi</button>
              <button type="button" className="button ghost sm" onClick={() => setGuestHidden([])}>Tampilkan semua</button>
            </div>
          </section>
          </div>
          <div className="set-stack" hidden={tab !== 'wa'}>
          <section className="set-card">
          <WaNotifyPanel value={waAuto} onChange={setWaAuto} />
          </section>
          <section className="set-card">
          <h4>Nomor dan penerima balasan</h4>
          <label>Kode negara nomor HP<input value={cc} inputMode="numeric" maxLength={4} onChange={(e) => setCc(e.target.value)} /></label>
          <label>Sekretaris cadangan (hanya untuk surat lama tanpa catatan pembuat)<select value={adminPhone} onChange={(e) => setAdminPhone(e.target.value)}>
            <option value="">Otomatis: Sekretaris Umum</option>
            {signers.map((x) => <option key={x.id} value={`owner:${x.id}`}>{x.full_name} — {x.position}</option>)}
          </select></label>
          {(() => { const p = secretaryOf(adminPhone, signers); return p && waValid(p.phone, cc)
            ? <p className="muted small">Dikirim ke {p.full_name}, +{waNumber(p.phone, cc)}.</p>
            : <ErrorNote>{p ? `Nomor HP ${p.full_name} kosong/tidak valid. Isi di Database Pengurus.` : 'Sekretaris Umum tidak ditemukan. Pilih dari daftar.'}</ErrorNote>; })()}
          <p className="muted small">Setelah penandatangan/tembusan menolak atau meminta revisi, atau tembusan meng-ACC, aplikasi menampilkan tombol untuk mengabari nomor ini lewat WhatsApp. Balasan berformat <span className="mono">TOLAK: alasan</span> dicatat sekretaris lewat tombol “Catat penolakan WA” di Detail dokumen. Nomor mengikuti Database Pengurus.</p>
          </section>
          <details className="set-card">
          <summary>Templat pesan ke tembusan</summary>
          <label>Templat pesan<textarea className="footer-text" rows={8} maxLength={1200} value={tpl} onChange={(e) => setTpl(e.target.value)} /></label>
          <p className="muted small">Placeholder: <span className="mono">{'{nama} {nomor} {perihal} {badan} {tautan} {tolak}'}</span>. {'{tolak}'} diganti petunjuk tolak/revisi lewat WhatsApp (templat lama tanpa {'{tolak}'} otomatis ditambah di akhir pesan). Pesan dibuka lewat WhatsApp (tombol WhatsApp di Detail dokumen), nomor diambil dari daftar tembusan di bawah.</p>
          <div className="notice"><b>Contoh pesan:</b><pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', font: 'inherit' }}>{sample}</pre></div>
          </details>
          <details className="set-card">
          <summary>Templat permintaan tanda tangan</summary>
          <label>Templat permintaan tanda tangan<textarea className="footer-text" rows={8} maxLength={1200} value={signTpl} onChange={(e) => setSignTpl(e.target.value)} /></label>
          <p className="muted small">Placeholder: <span className="mono">{'{nama} {nomor} {perihal} {badan} {catatan} {tautan} {tolak}'}</span>. {'{tolak}'} diganti petunjuk tolak/revisi lewat WhatsApp. {'{catatan}'} diisi sekretaris per dokumen (boleh kosong). Nomor HP diambil dari Database Pengurus.</p>
          <div className="notice"><b>Contoh pesan:</b><pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', font: 'inherit' }}>{signMessage(signTpl, { name: 'Nama Penandatangan', number: '001/HMTE/XI/2026', title: 'Surat Undangan Rapat', group: 'Badan Pengurus Harian', note: 'Mohon ditandatangani sebelum Jumat', url: `${location.origin}${location.pathname}#/penandatanganan` })}</pre></div>
          </details>
          <section className="set-card">
          <h4>Uji kirim</h4>
          <label>Uji kirim ke nomor HP<input value={testPhone} inputMode="tel" placeholder="0812xxxxxxx" onChange={(e) => setTestPhone(e.target.value)} /></label>
          {testPhone && !waValid(testPhone, cc) && <ErrorNote>Nomor belum sah. Contoh: 0812xxxxxxx atau {cc || '62'}812xxxxxxx.</ErrorNote>}
          {waValid(testPhone, cc) && <p className="muted small">Akan dikirim ke +{waNumber(testPhone, cc)}. <a className="button ghost sm" href={waLink(testPhone, sample, cc)} target="_blank" rel="noopener noreferrer"><MessageCircle size={13} />Kirim pesan uji</a></p>}
          </section>
          </div>
          <div className="set-save">
            <button className="button primary" disabled={busy}><Save size={15} />{busy ? 'Menyimpan…' : 'Simpan pengaturan'}</button>
          {msg && <ResultNote kind={msg.kind}>{msg.text}</ResultNote>}
          </div>
        </form>
      </section>

      <section className="panel" hidden={tab !== 'cc'}>
        <div className="panel-head">
          <div><h3>Daftar tembusan</h3><p>Penerima tembusan dokumen. Dokumen yang sudah ditandatangani baru dapat diunduh setelah semua tembusannya meng-ACC. Hubungkan ke akun agar penerima dapat meng-ACC sendiri di menu Tembusan.</p></div>
          <button type="button" className="button primary sm" onClick={() => setEdit({ name: '', position: '', phone: '', user_id: null, is_default: false, active: true })}><Plus size={14} />Tambah</button>
        </div>
        {rMsg && <ErrorNote>{rMsg}</ErrorNote>}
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
      <BackupPanel settings={settings} />
    </>
  );
}
