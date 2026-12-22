import type { CSSProperties, ReactNode } from 'react';
import { Inbox } from 'lucide-react';

/**
 * Blok status yang seragam di seluruh aplikasi: pesan gagal, pesan berhasil, memuat, dan tampilan kosong.
 * Pakai ini, bukan <p className="error"> / "Memuat…" / <td className="empty"> buatan sendiri.
 */

/** Pesan gagal (merah). Dibacakan pembaca layar segera (role="alert"). */
export function ErrorNote({ children, small, style }: { children: ReactNode; small?: boolean; style?: CSSProperties }) {
  return <p className={small ? 'error small' : 'error'} role="alert" style={style}>{children}</p>;
}

/** Pesan hasil aksi: hijau bila berhasil, merah bila gagal. */
export function ResultNote({ kind, children, style }: { kind: 'ok' | 'err' | string; children: ReactNode; style?: CSSProperties }) {
  return <p className={kind === 'ok' ? 'ok' : 'error'} role={kind === 'ok' ? 'status' : 'alert'} style={style}>{children}</p>;
}

/** Indikator memuat: pemintal kecil + teks. */
export function Loading({ text = 'Memuat…', style }: { text?: string; style?: CSSProperties }) {
  return <p className="state-loading" role="status" style={style}><span className="spin" aria-hidden="true" />{text}</p>;
}

/** Tampilan kosong: ikon, judul, dan petunjuk langkah berikutnya (opsional). */
export function EmptyBox({ icon, title, hint }: { icon?: ReactNode; title: string; hint?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon ?? <Inbox size={26} />}
      <b>{title}</b>
      {hint ? <p>{hint}</p> : null}
    </div>
  );
}

/** Daftar/tabel yang sedang dimuat atau kosong, dalam satu bentuk. Tidak menampilkan apa pun bila ada isi. */
export function EmptyOrLoading({ loading, empty, title, hint, icon }: { loading?: boolean; empty: boolean; title: string; hint?: ReactNode; icon?: ReactNode }) {
  if (loading) return <Loading />;
  if (!empty) return null;
  return <EmptyBox icon={icon} title={title} hint={hint} />;
}

/** Baris tabel untuk keadaan memuat/kosong (satu sel selebar tabel). */
export function EmptyRow({ colSpan, loading, title, hint }: { colSpan: number; loading?: boolean; title: string; hint?: ReactNode }) {
  return <tr><td colSpan={colSpan} className="empty">{loading ? <Loading /> : <EmptyBox title={title} hint={hint} />}</td></tr>;
}
