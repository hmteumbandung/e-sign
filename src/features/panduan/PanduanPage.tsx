import { useState } from 'react';
import { Activity, Archive, Award, BookOpen, ChevronLeft, ChevronRight, FilePen, FileText, FolderOpen, Inbox, LayoutDashboard, Lightbulb, Lock, LogIn, Mail, PenLine, Settings, ShieldCheck, Sparkles, UserCog, Users } from 'lucide-react';
import { BAGIAN, hiddenParts } from './panduanData';

const IKON = [Sparkles, LogIn, LayoutDashboard, Users, PenLine, FolderOpen, Inbox, FileText, Archive, FilePen, Award, Award, Mail, ShieldCheck, BookOpen, Activity, UserCog, Settings, ShieldCheck];

/** Ilustrasi vektor: lembar dokumen dengan ikon bagian. */
function Art({ n }: { n: number }) {
  const Ikon = IKON[n - 1] || FileText;
  return (
    <svg className="pdn-art" viewBox="0 0 140 120" aria-hidden="true">
      <circle cx="74" cy="60" r="56" fill="#eef3ff" />
      <rect x="30" y="18" width="66" height="86" rx="8" fill="#fff" stroke="#c7d7fe" strokeWidth="2" />
      {[34, 46, 58].map((y) => <rect key={y} x="40" y={y} width={y === 58 ? 28 : 44} height="5" rx="2.5" fill="#c7d7fe" />)}
      <rect x="40" y="76" width="18" height="18" rx="3" fill="#0B1F3A" /><path d="M44 80h4v4h-4zM50 80h4v4h-4zM44 86h4v4h-4zM51 87h3v3h-3z" fill="#fff" />
      <circle cx="100" cy="78" r="27" fill="#2563eb" />
      <Ikon x="86" y="64" width="28" height="28" color="#fff" />
      <circle cx="20" cy="36" r="5" fill="#93b4fb" /><circle cx="122" cy="24" r="7" fill="#c7d7fe" />
    </svg>
  );
}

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
        <header><div><small>SIGNATURE HUB HMTE UMBandung · Bagian {n}</small><h2>{title}</h2><p>{goal}</p></div><Art n={n} /></header>
        <p className="pdn-meta"><span>Menu: {menu}</span><span><Lock size={12} />{access}</span></p>
        <h4 className="pdn-sub">Langkah penggunaan</h4>
        <ol className="pdn-steps">{steps.map((s, k) => <li key={s}><i>{k + 1}</i>{s}</li>)}</ol>
        {flow && <><h4 className="pdn-sub">Alur proses</h4><div className="pdn-flow">{flow.split(' → ').map((f, k) => <span key={f} style={{ display: 'contents' }}>{k > 0 && <ChevronRight size={16} />}<span>{f}</span></span>)}</div></>}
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
