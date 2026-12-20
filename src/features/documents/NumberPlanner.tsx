import { BULAN, NUMBER_FORMATS, type NumberPlan } from '../../lib/numberPlan';

/**
 * Pilihan penomoran otomatis lewat dropdown: format, sifat (internal/eksternal), bulan, dan tahun.
 * Jenis surat dan badan/departemen dipilih di formulir induk; nomor tetap dapat diubah manual.
 */
export default function NumberPlanner({ plan, onChange }: { plan: NumberPlan; onChange: (p: NumberPlan) => void }) {
  const y = new Date().getFullYear();
  const years = Array.from(new Set([y - 1, y, y + 1, plan.year])).sort();
  const set = (patch: Partial<NumberPlan>) => onChange({ ...plan, ...patch });
  return (
    <fieldset className="full num-planner">
      <legend>Penomoran otomatis</legend>
      <div className="num-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <label>Format nomor
          <select value={plan.formatId} onChange={(e) => set({ formatId: e.target.value })}>
            {NUMBER_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </label>
        <label>Objek surat
          <select value={plan.sifat} onChange={(e) => set({ sifat: e.target.value as NumberPlan['sifat'] })}>
            <option value="internal">Internal (IN)</option>
            <option value="eksternal">Eksternal (EX)</option>
          </select>
        </label>
        <label>Bulan
          <select value={plan.month} onChange={(e) => set({ month: Number(e.target.value) })}>
            {BULAN.map((b, i) => <option key={b} value={i + 1}>{b}</option>)}
          </select>
        </label>
        <label>Tahun
          <select value={plan.year} onChange={(e) => set({ year: Number(e.target.value) })}>
            {years.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
      </div>
    </fieldset>
  );
}
