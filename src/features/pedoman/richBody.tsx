import type { ReactNode } from 'react';

/** Penyaji isi pedoman sederhana tanpa HTML mentah (aman dari XSS): "## judul", "- butir", "1. langkah", **tebal**. */
export type TocItem = { id: string; text: string };
const slug = (s: string, i: number) => `b${i}-${s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}`;

function inline(s: string, key: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((p, i) =>
    p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <strong key={`${key}-${i}`}>{p.slice(2, -2)}</strong> : <span key={`${key}-${i}`}>{p}</span>);
}

export function parseBody(body: string): { toc: TocItem[]; nodes: ReactNode[] } {
  const lines = (body || '').replace(/\r/g, '').split('\n');
  const toc: TocItem[] = [];
  const nodes: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  const flushPara = () => { if (para.length) { const k = `p${nodes.length}`; nodes.push(<p key={k}>{inline(para.join(' '), k)}</p>); para = []; } };
  const flushList = () => {
    if (!list) return;
    const k = `l${nodes.length}`;
    const li = list.items.map((t, i) => <li key={i}>{inline(t, `${k}-${i}`)}</li>);
    nodes.push(list.ordered ? <ol key={k}>{li}</ol> : <ul key={k}>{li}</ul>);
    list = null;
  };
  lines.forEach((raw, idx) => {
    const line = raw.trim();
    const h = line.match(/^##\s+(.+)$/);
    const ul = line.match(/^[-*]\s+(.+)$/);
    const ol = line.match(/^\d+[.)]\s+(.+)$/);
    if (h) {
      flushPara(); flushList();
      const id = slug(h[1], idx);
      toc.push({ id, text: h[1] });
      nodes.push(<h3 key={id} id={id}>{h[1]}</h3>);
    } else if (ul || ol) {
      flushPara();
      const ordered = Boolean(ol);
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((ul || ol)![1]);
    } else if (!line) { flushPara(); flushList(); }
    else { flushList(); para.push(line); }
  });
  flushPara(); flushList();
  return { toc, nodes };
}

/** Teks polos isi pedoman (untuk pencarian). */
export const plainBody = (b: string) => (b || '').replace(/\*\*/g, '').replace(/^##\s+/gm, '').replace(/^\s*(?:[-*]|\d+[.)])\s+/gm, '');
