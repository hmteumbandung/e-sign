import { CheckCircle2 } from 'lucide-react';

/** Kartu langkah bernomor di panel samping halaman penandatanganan. */
export default function StepCard({ n, title, done, children }: { n: number; title: string; done: boolean; children: import('react').ReactNode }) {
  return (
    <section className="esign-card">
      <h4><span className={`stepno ${done ? 'done' : ''}`}>{done ? <CheckCircle2 size={15} /> : n}</span>{title}</h4>
      {children}
    </section>
  );
}

