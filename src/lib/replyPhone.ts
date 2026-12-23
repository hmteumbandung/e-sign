import { createContext } from 'react';

/** Nomor sekretaris penerima balasan untuk satu dokumen (pembuat suratnya). */
export const ReplyPhoneContext = createContext<(docId: string) => string>(() => '');
