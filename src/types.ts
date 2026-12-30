export type Signer = {
  id: string;
  full_name: string;
  student_id: string | null;
  position: string;
  department: string | null;
  period: string | null;
  status: string;
  signature_path: string | null;
  user_id?: string | null;
  phone?: string | null;
};

export type Doc = {
  id: string;
  created_by?: string | null;
  document_number: string;
  title: string;
  signer_name: string | null;
  issued_at: string | null;
  status: string;
  verification_id: string;
  sha256: string | null;
  file_path: string | null;
  original_file_path?: string | null;
  signer_user_id?: string | null;
  group_id?: string | null;
  letter_type?: string | null;
  short_code?: string | null;
  created_at?: string;
  signed_at?: string | null;
  sign_mode?: 'sequential' | 'parallel';
  reject_reason?: string | null;
  rejected_at?: string | null;
  revision?: number;
  public_access?: boolean;
};

export type StepStatus = 'waiting' | 'pending' | 'signed' | 'rejected';
export type DocSigner = {
  id: string;
  document_id: string;
  step: number;
  owner_id: string | null;
  user_id: string | null;
  signer_name: string;
  signer_position: string | null;
  status: StepStatus;
  signed_at: string | null;
  note: string | null;
  wa_sent_at?: string | null;
};

export type Role = 'super_admin' | 'admin' | 'secretary' | 'signer' | 'viewer';

export type Profile = {
  id: string;
  full_name: string;
  nim?: string | null;
  email: string | null;
  role: Role;
  status: 'pending' | 'active' | 'suspended';
  created_at: string;
};

export type DocGroup = {
  id: string;
  name: string;
  color: string;
  description: string | null;
  code?: string | null;
  number_format?: string | null;
  reset_period?: 'month' | 'year' | 'never' | null;
  created_at?: string;
};

export type AppSettings = {
  footer_text: string;
  number_format: string;
  number_reset: 'month' | 'year' | 'never';
  number_pad: string;
  reminder_days: number;
  /** tinggi footer QR bawaan (cm); diatur Super Admin */
  footer_height_cm: number;
  /** kode negara nomor WhatsApp tembusan (bawaan 62) */
  wa_country_code: string;
  /** templat pesan WhatsApp ke tembusan; kosong = templat bawaan */
  wa_cc_template: string;
  /** JSON nomor bagian panduan yang disembunyikan. */
  panduan_hidden?: string;
  theme_switch?: string;
  /** Buka WhatsApp otomatis per peristiwa. */
  wa_auto: { request: boolean; next: boolean; cc: boolean; reply: boolean; reminder: boolean };
  /** templat pesan WhatsApp sekretaris ke penandatangan; kosong = bawaan */
  wa_sign_template: string;
  /** ukuran huruf teks footer (pt, pada lebar 17 cm); 0 = otomatis mengikuti tinggi footer. Diatur Super Admin. */
  footer_font_pt: number;
  /** logo HMTE di tengah QR footer (bawaan aktif). Diatur Super Admin. */
  footer_qr_logo: boolean;
  /** lebar logo di QR, % lebar QR (12-40) */
  footer_qr_logo_pct: number;
  /** sisi barcode sertifikat (cm, persegi); bawaan 4. Diatur Super Admin. */
  cert_qr_cm: number;
  /** lebar footer QR bawaan (cm); bawaan 17. Diatur Super Admin. */
  footer_width_cm: number;
  /** nomor WhatsApp sekretaris/admin penerima balasan tolak/revisi; kosong = belum diatur. Diatur Super Admin. */
  wa_admin_phone: string;
  /** JSON {secretary:[path],signer:[path]} — menu sidebar yang disembunyikan per peran */
  sidebar_menu: string;
  /** JSON array menu yang disembunyikan untuk tamu (belum login). Diatur Super Admin. */
  sidebar_guest: string;
  /** JSON {idAkun: idFolder | '__all'} : folder departemen tiap Sekretaris Departemen. Diatur Super Admin. */
  sekdep_map: string;
  /** metode tanda tangan yang aktif, dipisah koma (draw,upload,db); kosong = semua aktif. Diatur Super Admin. */
  sig_methods: string;
  /** JSON [{name,start,end}] periode kabinet untuk arsip lintas periode. Diatur Super Admin. */
  periods: string;
  /** JSON desain sertifikat pengurus (posisi nama/jabatan/nomor/barcode, format nomor). Diatur Super Admin. */
  cert_pengurus: string;
  /** JSON {print:[peran], design:[peran]}: peran yang boleh mencetak / mendesain Sertifikat Pengurus. Diatur Super Admin. */
  cert_access: string;
};
export const DEFAULT_SETTINGS: AppSettings = { wa_auto: { request: true, next: true, cc: true, reply: true, reminder: true }, footer_text: '', number_format: '{no}/HMTE/{bulan_romawi}/{tahun}', number_reset: 'month', number_pad: '3', reminder_days: 3, footer_height_cm: 2, footer_width_cm: 17, wa_country_code: '62', wa_cc_template: '', wa_sign_template: '', footer_font_pt: 0, footer_qr_logo: true, footer_qr_logo_pct: 27, cert_qr_cm: 4, sidebar_menu: '', sidebar_guest: '', sekdep_map: '', sig_methods: '', periods: '', cert_pengurus: '', cert_access: '', wa_admin_phone: '' };

/** Daftar tembusan (master) yang dikelola Super Admin. */
export type CcRecipient = {
  id: string;
  name: string;
  position: string | null;
  phone: string | null;
  user_id: string | null;
  is_default: boolean;
  active: boolean;
};

/** Tembusan pada satu dokumen. Dokumen terverifikasi terkunci (tidak dapat diunduh) selama masih ada yang 'pending'. */
export type DocCc = {
  id: string;
  document_id: string;
  recipient_id: string | null;
  name: string;
  position: string | null;
  phone: string | null;
  user_id: string | null;
  status: 'pending' | 'approved' | 'rejected';
  /** waktu tembusan menolak / meminta revisi (alasan ada di `note`) */
  rejected_at?: string | null;
  /** kapan pesan WhatsApp terakhir ditandai terkirim */
  wa_sent_at?: string | null;
  approved_at: string | null;
  approved_by: string | null;
  note: string | null;
};

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  secretary: 'Sekretaris',
  signer: 'Penandatangan',
  viewer: 'Viewer',
};
