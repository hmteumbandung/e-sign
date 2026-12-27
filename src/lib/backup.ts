/** Logika murni cadangan data (rencana tabel, penyaringan periode, nama berkas). Pengambilan data ada di BackupPanel. */

export type Range = { from: string; to: string } | null; // YYYY-MM-DD, null = semua

export type TablePlan = { table: string; label: string; scope: 'all' | 'range' | 'byDoc'; dateCol?: string; select?: string };

export const BACKUP_TABLES: TablePlan[] = [
  { table: 'documents', label: 'Dokumen', scope: 'range', dateCol: 'issued_at' },
  { table: 'document_signers', label: 'Alur tanda tangan', scope: 'byDoc' },
  { table: 'document_cc', label: 'Tembusan dokumen', scope: 'byDoc' },
  { table: 'incoming_letters', label: 'Surat masuk', scope: 'range', dateCol: 'received_date' },
  { table: 'dispositions', label: 'Disposisi', scope: 'all' },
  { table: 'signature_owners', label: 'Database pengurus', scope: 'all' },
  { table: 'document_groups', label: 'Badan/departemen', scope: 'all' },
  { table: 'cc_recipients', label: 'Penerima tembusan', scope: 'all' },
  { table: 'letter_templates', label: 'Template surat', scope: 'all' },
  { table: 'guide_articles', label: 'Pedoman', scope: 'all' },
  { table: 'app_settings', label: 'Pengaturan', scope: 'all' },
  { table: 'profiles', label: 'Akun (tanpa kata sandi)', scope: 'all', select: 'id,full_name,email,role,status,created_at' },
  { table: 'audit_logs', label: 'Riwayat aktivitas', scope: 'range', dateCol: 'created_at' },
];

/** Tanggal (YYYY-MM-DD atau ISO) masuk rentang? Tanpa rentang = semua. Tanggal kosong ikut hanya bila tanpa rentang. */
export function inRange(value: string | null | undefined, range: Range): boolean {
  if (!range) return true;
  if (!value) return false;
  const d = value.slice(0, 10);
  return d >= range.from && d <= range.to;
}

/** Dokumen: tanggal terbit, atau tanggal dibuat bila belum terbit (sama dengan penentuan periode di Arsip). */
export const docInRange = (d: { issued_at?: string | null; created_at?: string | null }, range: Range) => inRange(d.issued_at || d.created_at, range);

/** Daftar jalur berkas di storage yang perlu ikut dicadangkan, tanpa duplikat. */
export function filePaths(docs: { file_path?: string | null; original_file_path?: string | null }[], incoming: { file_path?: string | null }[]): { bucket: string; path: string }[] {
  const seen = new Set<string>(); const out: { bucket: string; path: string }[] = [];
  const add = (bucket: string, path?: string | null) => { if (path && !seen.has(bucket + '/' + path)) { seen.add(bucket + '/' + path); out.push({ bucket, path }); } };
  for (const d of docs) { add('documents', d.file_path); add('documents', d.original_file_path); }
  for (const i of incoming) add('documents', i.file_path);
  return out;
}

export function backupName(label: string, today: string) {
  return `cadangan-hmte-${label.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'semua'}-${today}.zip`;
}

export const zipSafe = (p: string) => p.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.\.+\//g, '');
