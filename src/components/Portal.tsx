import { createPortal } from 'react-dom';

/** Menampilkan isi di <body> supaya dialog (position: fixed) tidak terjebak di dalam elemen beranimasi/bertransformasi. */
export default function Portal({ children }: { children: React.ReactNode }) {
  return createPortal(children, document.body);
}
