import type { AppSettings, CcRecipient, DocCc, DocGroup } from '../../types';

export type Signer = { id: string; full_name: string; position: string; signature_path: string | null; user_id?: string | null; status?: string; phone?: string | null };
export type Props = {
  /** Batas Sekretaris Departemen (folder departemennya). */
  scope?: import('../../lib/jabatan').DocScope; certMenu?: boolean; signers: Signer[]; groups?: DocGroup[]; settings?: AppSettings; ccRecipients?: CcRecipient[]; docCc?: DocCc[]; onSettingsSaved?: () => void; user: any; role: string | null; reload: () => void };
export type PendingDoc = { id: string; document_number: string; title: string; signer_name: string | null; signer_user_id?: string | null; verification_id: string; sha256: string | null; file_path: string | null; group_id?: string | null; letter_type?: string | null; sign_mode?: string; revision?: number; original_sha256?: string | null };
export type Extra = { id: string; page: number; x: number; y: number; w: number };
export type Pos = { x: number; y: number; w: number };
export type Tab = 'draw' | 'upload' | 'db';
export type Result = {
  bytes: Uint8Array;
  sha256: string;
  verificationId: string;
  verifyUrl: string;
  signedAt: Date;
  originalSha256: string;
  qrDataUrl: string;
  placement: { page: number; sig: Pos; sigPages: number[]; qr: Pos | null; qrAllPages: boolean; qrAspect: number; extras: { page: number; x: number; y: number; w: number }[] };
};

export const SIG_MIN = 0.08, SIG_MAX = 0.6;
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const short = (h: string) => `${h.slice(0, 12)}…${h.slice(-8)}`;
export const fmtSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** "1,3-5" -> [1,3,4,5] (hanya halaman yang ada, tanpa duplikat, terurut). */
export function parsePages(text: string, max: number): number[] {
  const out = new Set<number>();
  for (const tok of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = tok.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) continue;
    let a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
    if (a > b) [a, b] = [b, a];
    for (let n = Math.max(1, a); n <= Math.min(max, b); n++) out.add(n);
  }
  return [...out].sort((x, y) => x - y);
}
export const wibDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);

export const SIG_METHODS: { key: Tab; label: string }[] = [
  { key: 'draw', label: 'Gambar' },
  { key: 'upload', label: 'Unggah PNG' },
  { key: 'db', label: 'Database' },
];
/** Metode tanda tangan yang diaktifkan Super Admin. Kosong/tidak sah = semua aktif; tidak pernah mengembalikan daftar kosong. */
export function activeSigMethods(raw?: string): Tab[] {
  const all = SIG_METHODS.map((m) => m.key);
  if (!raw || !raw.trim()) return all;
  const on = all.filter((k) => raw.split(',').map((x) => x.trim()).includes(k));
  return on.length ? on : all;
}
