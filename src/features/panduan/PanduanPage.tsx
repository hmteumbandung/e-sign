import { useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { PANDUAN, defaultPanduan, type PanduanRole } from './panduanData';

/** Panduan singkat per peran. Isinya statis, tidak memakai database. */
export default function PanduanPage({ role }: { role: string | null }) {
  const [tab, setTab] = useState<PanduanRole>(defaultPanduan(role));
  const sec = PANDUAN.find((p) => p.id === tab)!;
  return (
    <section className="panel">
      <div className="panel-head"><div><h3>Panduan pengguna</h3><p>{sec.intro}</p></div></div>
      <div className="seg" role="tablist" aria-label="Peran">
        {PANDUAN.map((p) => <button key={p.id} type="button" role="tab" aria-selected={tab === p.id} className={tab === p.id ? 'on' : ''} onClick={() => setTab(p.id)}>{p.label}</button>)}
      </div>
      <ol className="panduan-list">
        {sec.steps.map((s, i) => (
          <li key={s.title}>
            <span className="panduan-n">{i + 1}</span>
            <div><b>{s.title}</b>{s.where && <small className="muted"> · {s.where}</small>}<p>{s.body}</p></div>
          </li>
        ))}
      </ol>
      <div className="notice small"><Lightbulb size={15} style={{ verticalAlign: '-2px' }} /> <b>Tips</b><ul>{sec.tips.map((t) => <li key={t}>{t}</li>)}</ul></div>
    </section>
  );
}
