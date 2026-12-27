import { useState } from 'react';
import { ChevronLeft, ChevronRight, Lightbulb, Lock } from 'lucide-react';
import { BAGIAN, hiddenParts } from './panduanData';

/** Buku panduan visual; bagian yang disembunyikan Super Admin tidak ditampilkan. */
export default function PanduanPage({ hidden }: { hidden?: string }) {
  const off = hiddenParts(hidden);
  const list = BAGIAN.map((b, i) => ({ n: i + 1, b })).filter((x) => !off.includes(x.n));
  const [at, setAt] = useState(0);
  if (!list.length) return <section className="panel"><p className="muted">Panduan sedang tidak ditampilkan.</p></section>;
  const i = Math.min(at, list.length - 1);
  const { n, b: [title, menu, access, goal, steps, note, flow] } = list[i];
  return (
    <div className="pdn">
      <div className="pdn-nav" role="tablist" aria-label="Bagian panduan">
        {list.map((x, k) => <button key={x.n} type="button" role="tab" aria-selected={k === i} className={k === i ? 'on' : ''} onClick={() => setAt(k)}><b>{x.n}</b>{x.b[0]}</button>)}
      </div>
      <article className="pdn-card">
        <header><small>SIGNATURE HUB HMTE UMBandung · Bagian {n}</small><h2>{title}</h2><p>{goal}</p></header>
        <p className="pdn-meta"><span>Menu: {menu}</span><span><Lock size={12} />{access}</span></p>
        <ol>{steps.map((s, k) => <li key={s}><i>{k + 1}</i>{s}</li>)}</ol>
        {flow && <div className="pdn-flow" aria-label="Alur">{flow.split(' → ').map((f) => <span key={f}>{f}</span>)}</div>}
        <p className="pdn-note"><Lightbulb size={16} />{note}</p>
      </article>
      <div className="pdn-pager">
        <button type="button" className="button ghost sm" disabled={i === 0} onClick={() => setAt(i - 1)}><ChevronLeft size={14} />Sebelumnya</button>
        <span>{i + 1} / {list.length}</span>
        <button type="button" className="button ghost sm" disabled={i === list.length - 1} onClick={() => setAt(i + 1)}>Berikutnya<ChevronRight size={14} /></button>
      </div>
    </div>
  );
}
