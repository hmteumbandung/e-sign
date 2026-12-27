import type { Doc, Signer } from '../types';

export type SearchHit = { kind: 'dokumen' | 'pengurus' | 'menu'; id: string; title: string; sub: string; to: string };

const norm = (s: string | null | undefined) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Semua kata kunci (dipisah spasi) harus muncul di salah satu bidang. */
export function matches(fields: (string | null | undefined)[], query: string): boolean {
  const terms = norm(query).split(' ').filter(Boolean);
  if (!terms.length) return false;
  const hay = fields.map(norm).join(' | ');
  return terms.every((t) => hay.includes(t));
}

export function searchAll(query: string, docs: Doc[], signers: Signer[], menus: { label: string; path: string }[], limit = 8): { dokumen: SearchHit[]; pengurus: SearchHit[]; menu: SearchHit[] } {
  const q = query.trim();
  if (q.length < 2) return { dokumen: [], pengurus: [], menu: [] };
  const dokumen = docs
    .filter((d) => matches([d.document_number, d.title, d.signer_name], q))
    .slice(0, limit)
    .map((d): SearchHit => ({ kind: 'dokumen', id: d.id, title: d.title || d.document_number, sub: [d.document_number, d.signer_name].filter(Boolean).join(' · '), to: `/dokumen?q=${encodeURIComponent(d.document_number || d.title)}` }));
  const pengurus = signers
    .filter((s) => matches([s.full_name, s.student_id, s.position, s.department], q))
    .slice(0, limit)
    .map((s): SearchHit => ({ kind: 'pengurus', id: s.id, title: s.full_name, sub: [s.position, s.department].filter(Boolean).join(' · '), to: `/pengurus?q=${encodeURIComponent(s.full_name)}` }));
  const menu = menus.filter((m) => matches([m.label], q)).slice(0, 4).map((m): SearchHit => ({ kind: 'menu', id: m.path, title: m.label, sub: 'Buka halaman', to: m.path }));
  return { dokumen, pengurus, menu };
}
