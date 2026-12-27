import { useMemo, useState } from 'react';
import GroupIcon from '../../components/GroupIcon';
import { NavLink } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { sortGroups } from '../../lib/instansi';
import { ccMessage, signLink, signMessage, tembusanLink } from '../../lib/appUrl';
import CcWhatsApp from '../../components/CcWhatsApp';
import SignerWhatsApp from '../../components/SignerWhatsApp';
import ReminderQueue from '../../components/ReminderQueue';
import { phoneForStep } from '../../lib/signFlow';
import type { CcRecipient, Doc, DocCc, DocGroup, DocSigner, Signer } from '../../types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const dayMs = 86400000;

const NO_GROUP = '#94A3B8';

/** Grafik batang jumlah surat per bulan (12 bulan terakhir): ditumpuk menurut badan/departemen (warna palet) atau menurut status. SVG murni tanpa pustaka. */
export function MonthlyChart({ docs, groups = [] }: { docs: Doc[]; groups?: DocGroup[] }) {
  const [mode, setMode] = useState<'group' | 'status'>('group');
  const hasGroups = groups.length > 0;
  const byGroup = hasGroups && mode === 'group';
  const series = useMemo(() => [...sortGroups(groups).map((g) => ({ id: g.id, name: g.name, color: g.color })), ...(docs.some((d) => !d.group_id || !groups.some((g) => g.id === d.group_id)) ? [{ id: '', name: 'Belum ada badan/departemen', color: NO_GROUP }] : [])], [groups, docs]);
  const data = useMemo(() => {
    const now = new Date();
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: MONTHS[d.getMonth()], year: d.getFullYear(), verified: 0, other: 0, g: new Map<string, number>() };
    });
    const idx = new Map(months.map((m, i) => [m.key, i]));
    const known = new Set(groups.map((g) => g.id));
    for (const d of docs) {
      const k = (d.issued_at || d.created_at || '').slice(0, 7);
      const i = idx.get(k);
      if (i === undefined) continue;
      if (d.status === 'verified') months[i].verified++; else months[i].other++;
      const gid = d.group_id && known.has(d.group_id) ? d.group_id : '';
      months[i].g.set(gid, (months[i].g.get(gid) || 0) + 1);
    }
    return months;
  }, [docs, groups]);

  const max = Math.max(4, ...data.map((m) => m.verified + m.other));
  const W = 640, H = 220, padL = 28, padB = 34, padT = 14, bw = (W - padL) / 12;
  const y = (v: number) => padT + (H - padB - padT) * (1 - v / max);
  const total = data.reduce((n, m) => n + m.verified + m.other, 0);
  const ticks = [0, Math.round(max / 2), max];
  const usedSeries = series.filter((sr) => data.some((m) => (m.g.get(sr.id) || 0) > 0));

  return (
    <div className="chart-box">
      {hasGroups && <div className="seg chart-seg" role="tablist" aria-label="Kelompokkan grafik"><button type="button" role="tab" aria-selected={mode === 'group'} className={mode === 'group' ? 'on' : ''} onClick={() => setMode('group')}>Per badan/departemen</button><button type="button" role="tab" aria-selected={mode === 'status'} className={mode === 'status' ? 'on' : ''} onClick={() => setMode('status')}>Per status</button></div>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Grafik jumlah surat per bulan, total ${total} surat dalam 12 bulan terakhir`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="chart-tick">{t}</text>
          </g>
        ))}
        {data.map((m, i) => {
          const x = padL + i * bw + bw * 0.18, w = bw * 0.64;
          const unit = (H - padB - padT) / max;
          const hv = unit * m.verified, ho = unit * m.other;
          let acc = 0;
          return (
            <g key={m.key}>
              <title>{`${m.label} ${m.year}: ${m.verified + m.other} surat (${m.verified} terverifikasi, ${m.other} lainnya)${byGroup ? '. ' + series.filter((sr) => m.g.get(sr.id)).map((sr) => `${sr.name}: ${m.g.get(sr.id)}`).join(', ') : ''}`}</title>
              {byGroup
                ? series.map((sr) => {
                    const n = m.g.get(sr.id) || 0;
                    if (!n) return null;
                    const h = unit * n; acc += h;
                    return <rect key={sr.id || 'none'} x={x} y={H - padB - acc} width={w} height={Math.max(0, h - 0.6)} rx={2} style={{ fill: sr.color }} />;
                  })
                : <>
                    {m.verified > 0 && <rect x={x} y={H - padB - hv} width={w} height={hv} rx={3} className="bar-ok" />}
                    {m.other > 0 && <rect x={x} y={H - padB - hv - ho} width={w} height={ho} rx={3} className="bar-other" />}
                  </>}
              <text x={x + w / 2} y={H - padB + 15} textAnchor="middle" className="chart-tick">{m.label}</text>
              {(i === 0 || m.label === 'Jan') && <text x={x + w / 2} y={H - padB + 28} textAnchor="middle" className="chart-tick sub">{m.year}</text>}
            </g>
          );
        })}
      </svg>
      <div className="chart-legend">
        {byGroup
          ? usedSeries.map((sr) => <span key={sr.id || 'none'}><i style={{ background: sr.color }} />{sr.name}</span>)
          : <><span><i className="bar-ok" />Terverifikasi</span><span><i className="bar-other" />Belum final / lainnya</span></>}
        <span className="muted">{total} surat · 12 bulan terakhir</span>
      </div>
    </div>
  );
}

/** Jumlah surat per badan/departemen (seluruh waktu) sebagai batang horizontal berwarna palet masing-masing. */
export function GroupBars({ docs, groups }: { docs: Doc[]; groups: DocGroup[] }) {
  const rows = useMemo(() => {
    const known = new Set(groups.map((g) => g.id));
    const base = [...sortGroups(groups).map((g) => ({ id: g.id, name: g.name, color: g.color })), ...(docs.some((d) => !d.group_id || !known.has(d.group_id)) ? [{ id: '', name: 'Belum ada badan/departemen', color: NO_GROUP }] : [])];
    return base.map((r) => {
      const mine = docs.filter((d) => (d.group_id && known.has(d.group_id) ? d.group_id : '') === r.id);
      return { ...r, total: mine.length, verified: mine.filter((d) => d.status === 'verified').length, pending: mine.filter((d) => d.status === 'pending').length };
    }).filter((r) => r.total > 0 || r.id !== '');
  }, [docs, groups]);
  if (!groups.length) return null;
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <ul className="gbars">
      {rows.map((r) => (
        <li key={r.id || 'none'} style={{ ['--gc' as any]: r.color }}>
          <span className="gbars-name"><GroupIcon group={r.id ? r : null} />{r.name}</span>
          <span className="gbars-track" title={`${r.total} surat: ${r.verified} terverifikasi, ${r.pending} menunggu TTE`}><b style={{ width: `${(r.total / max) * 100}%` }} /></span>
          <span className="gbars-num"><b>{r.total}</b><small>{r.verified} final{r.pending ? ` · ${r.pending} menunggu` : ''}</small></span>
        </li>
      ))}
    </ul>
  );
}

/** Dokumen yang menunggu tanda tangan lebih lama dari batas pengingat, lengkap dengan tombol ingatkan lewat WhatsApp. */
export function OverduePanel({ docs, steps, owners, days, canRemind, country, template, reload, auto = true }: { docs: Doc[]; steps: DocSigner[]; owners: Signer[]; days: number; canRemind: boolean; country?: string; template?: string; reload?: () => void | Promise<void>; auto?: boolean }) {
  const rows = useMemo(() => {
    const now = Date.now();
    return docs
      .filter((d) => d.status === 'pending' && d.created_at)
      .map((d) => ({ d, age: Math.floor((now - new Date(d.created_at!).getTime()) / dayMs), waiting: steps.filter((s) => s.document_id === d.id && s.status === 'pending') }))
      .filter((x) => x.age >= days)
      .sort((a, b) => b.age - a.age)
      .slice(0, 6);
  }, [docs, steps, days]);

  if (!rows.length) return null;
  const queue = rows.flatMap(({ d, age, waiting }) => waiting[0] ? [{ key: `s-${waiting[0].id}`, phone: phoneForStep(waiting[0], owners), text: signMessage(template, { name: waiting[0].signer_name, number: d.document_number, title: d.title, note: `Pengingat: sudah ${age} hari menunggu tanda tangan Anda.`, url: signLink(d.id) }) }] : []);
  return (
    <section className="panel overdue-panel">
      <div className="panel-head"><div><h3><Clock size={17} className="ico" />Menunggu tanda tangan terlalu lama</h3><p>Dokumen tertunda lebih dari {days} hari.</p></div>{canRemind && auto && <ReminderQueue items={queue} country={country} />}<NavLink to="/dokumen" className="text-link">Kelola</NavLink></div>
      <ul className="attention-list">
        {rows.map(({ d, age, waiting }) => {
          const who = waiting[0];
          const owner = who ? { phone: phoneForStep(who, owners) } : undefined;
          return (
            <li key={d.id}>
              <div><b>{d.title}</b><small>{d.document_number} · menunggu {waiting.map((w) => w.signer_name).join(', ') || d.signer_name || 'penandatangan'} · <b>{age} hari</b></small></div>
              {canRemind && who && (
                <SignerWhatsApp step={who} phone={owner?.phone} country={country} canMark onMarked={reload}
                  text={signMessage(template, { name: who.signer_name, number: d.document_number, title: d.title, note: `Pengingat: sudah ${age} hari menunggu tanda tangan Anda.`, url: signLink(d.id) })} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Tembusan yang belum ACC lebih lama dari batas pengingat, atau yang meminta revisi. Tombol WhatsApp untuk mengingatkan. */
export function CcOverduePanel({ docs, docCc, ccRecipients, groups, days, country, template, reload, auto = true }: { docs: Doc[]; docCc: DocCc[]; ccRecipients: CcRecipient[]; groups: DocGroup[]; days: number; country?: string; template?: string; reload?: () => void | Promise<void>; auto?: boolean }) {
  const rows = useMemo(() => {
    const now = Date.now();
    const byId = new Map(docs.map((d) => [d.id, d]));
    return docCc
      .filter((c) => c.status !== 'approved')
      .map((c) => ({ c, d: byId.get(c.document_id) }))
      .filter((x): x is { c: DocCc; d: Doc } => Boolean(x.d && x.d.status === 'verified'))
      .map((x) => ({ ...x, age: Math.floor((now - new Date(x.d.signed_at || x.d.created_at || now).getTime()) / dayMs) }))
      .filter((x) => x.c.status === 'rejected' || x.age >= days)
      .sort((a, b) => (a.c.status === 'rejected' ? 0 : 1) - (b.c.status === 'rejected' ? 0 : 1) || b.age - a.age)
      .slice(0, 8);
  }, [docs, docCc, days]);

  if (!rows.length) return null;
  const queue = rows.filter(({ c }) => c.status !== 'rejected').map(({ c, d, age }) => ({ key: `c-${c.id}`, phone: ccRecipients.find((r) => r.id === c.recipient_id)?.phone || c.phone, text: ccMessage(template, { name: c.name, number: d.document_number, title: d.title, group: groups.find((g) => g.id === d.group_id)?.name, url: tembusanLink(d.id) }) + `\n\nPengingat: sudah ${age} hari menunggu ACC Anda.` }));
  return (
    <section className="panel overdue-panel">
      <div className="panel-head"><div><h3><Clock size={17} className="ico" />Tembusan belum ACC</h3><p>Menunggu ACC lebih dari {days} hari, atau meminta revisi.</p></div>{auto && <ReminderQueue items={queue} country={country} />}<NavLink to="/tembusan" className="text-link">Kelola</NavLink></div>
      <ul className="attention-list">
        {rows.map(({ c, d, age }) => (
          <li key={c.id}>
            <div>
              <b>{d.title}</b>
              <small>{d.document_number} · {c.name} · {c.status === 'rejected' ? <span className="bad">minta revisi{c.note ? `: “${c.note}”` : ''}</span> : <b>{age} hari menunggu ACC</b>}</small>
            </div>
            {c.status === 'rejected'
              ? <NavLink className="button ghost sm" to={`/tembusan?doc=${d.id}`}>Tinjau</NavLink>
              : <CcWhatsApp cc={c} phone={ccRecipients.find((r) => r.id === c.recipient_id)?.phone || c.phone} country={country} canMark onMarked={reload}
                  text={ccMessage(template, { name: c.name, number: d.document_number, title: d.title, group: groups.find((g) => g.id === d.group_id)?.name, url: tembusanLink(d.id) }) + `\n\nPengingat: sudah ${age} hari menunggu ACC Anda.`} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
