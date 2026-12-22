// Pratinjau .docx di peramban tanpa pustaka: DOCX (ZIP + XML) → HTML sederhana.
// Perkiraan tampilan (kop, paragraf, huruf tebal/miring/garis bawah, warna, sorotan, tabel, daftar, gambar); hasil final tetap dilihat di Word.
import { extractZipEntry, readZipEntries } from './zipRead';
import type { ZipEntry } from './zipRead';

type N = { n: string; a: Record<string, string>; c: N[]; t?: string };

const ENT: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unent = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === '#') { const cp = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(cp); } catch { return ''; } }
  return ENT[e] ?? m;
});
const local = (q: string) => q.slice(q.indexOf(':') + 1);

/** Pengurai XML mini (cukup untuk OOXML): nama tanpa awalan namespace. */
export function parseXml(xml: string): N {
  const root: N = { n: '#root', a: {}, c: [] };
  const stack: N[] = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) { top.c.push({ n: '#text', a: {}, c: [], t: m[1] }); continue; }
    if (m[3]) {
      if (m[2]) { if (stack.length > 1) stack.pop(); continue; }
      const a: Record<string, string> = {};
      m[4].replace(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (_s, k: string, v1: string, v2: string) => { a[local(k)] = unent(v1 ?? v2 ?? ''); return ''; });
      const node: N = { n: local(m[3]), a, c: [] };
      top.c.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6] !== undefined) {
      top.c.push({ n: '#text', a: {}, c: [], t: unent(m[6]) });
    }
  }
  return root;
}

const kids = (x: N | undefined, name: string) => (x ? x.c.filter((k) => k.n === name) : []);
const kid = (x: N | undefined, name: string) => (x ? x.c.find((k) => k.n === name) : undefined);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const tw = (v?: string) => (v && !isNaN(Number(v)) ? Number(v) / 15 : 0); // twips → px (96dpi)
const on = (x: N | undefined) => !!x && !['0', 'false', 'off', 'none'].includes((x.a.val ?? 'true').toLowerCase());
const textOf = (x: N): string => (x.n === '#text' ? x.t || '' : x.c.map(textOf).join(''));

const TAB = '\u0001';
type Ctx = { styles: Map<string, N>; num: Map<string, Map<string, { fmt: string; text: string }>>; counters: Map<string, number[]>; rels: Map<string, string>; imgs: Map<string, string>; defRun: N | undefined };

function styleChain(ctx: Ctx, id?: string): N[] {
  const out: N[] = []; const seen = new Set<string>();
  while (id && !seen.has(id)) { seen.add(id); const s = ctx.styles.get(id); if (!s) break; out.unshift(s); id = kid(s, 'basedOn')?.a.val; }
  return out;
}

function runCss(rPr: N | undefined, base: string[] = []): string {
  const css = [...base];
  if (!rPr) return css.join(';');
  if (on(kid(rPr, 'b'))) css.push('font-weight:700'); else if (kid(rPr, 'b')) css.push('font-weight:400');
  if (on(kid(rPr, 'i'))) css.push('font-style:italic');
  const u = kid(rPr, 'u'); const dec: string[] = [];
  if (u && u.a.val !== 'none') dec.push('underline');
  if (on(kid(rPr, 'strike'))) dec.push('line-through');
  if (dec.length) css.push(`text-decoration:${dec.join(' ')}`);
  const col = kid(rPr, 'color')?.a.val; if (col && /^[0-9a-f]{6}$/i.test(col)) css.push(`color:#${col}`);
  const sz = kid(rPr, 'sz')?.a.val; if (sz) css.push(`font-size:${Number(sz) / 2}pt`);
  const hl = kid(rPr, 'highlight')?.a.val; if (hl && hl !== 'none') css.push(`background:${({ yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', lightGray: '#d3d3d3' } as Record<string, string>)[hl] || '#ffff00'}`);
  const shd = kid(rPr, 'shd')?.a.fill; if (shd && /^[0-9a-f]{6}$/i.test(shd)) css.push(`background:#${shd}`);
  const f = kid(rPr, 'rFonts')?.a.ascii; if (f) css.push(`font-family:'${f.replace(/[^\w .-]/g, '')}',Carlito,Arial,sans-serif`);
  if (on(kid(rPr, 'caps'))) css.push('text-transform:uppercase');
  const va = kid(rPr, 'vertAlign')?.a.val; if (va === 'superscript') css.push('vertical-align:super;font-size:.75em'); else if (va === 'subscript') css.push('vertical-align:sub;font-size:.75em');
  return css.join(';');
}

function drawing(d: N, ctx: Ctx): string {
  let w = 0, h = 0, rid = '', float = '';
  const walk = (x: N) => {
    if (x.n === 'anchor' && x.a.behindDoc !== '1') {
      const ph = kid(x, 'positionH'); const off = Number(kid(ph, 'posOffset') ? textOf(kid(ph, 'posOffset') as N) : 0) / 9525;
      const a2 = ph ? (kid(ph, 'align') ? textOf(kid(ph, 'align') as N) : '') : '';
      float = a2 === 'right' || (!a2 && off > 330) ? 'right' : a2 === 'center' ? '' : 'left';
    }
    if (x.n === 'extent' && !w) { w = Number(x.a.cx) / 9525; h = Number(x.a.cy) / 9525; }
    if (x.n === 'blip' && !rid) rid = x.a.embed || '';
    x.c.forEach(walk);
  };
  walk(d);
  const url = rid ? ctx.imgs.get(rid) : '';
  if (!url) return '';
  return `<img src="${url}" alt="" style="${w ? `width:${w.toFixed(0)}px;height:auto;max-width:100%;` : 'max-width:100%;'}${float ? `float:${float};margin:0 8px 4px 0;` : 'vertical-align:middle;'}">`;
}

function runHtml(r: N, ctx: Ctx, pBase: string[]): string {
  const css = runCss(kid(r, 'rPr'), pBase);
  const wrap = (x: string) => (x ? (css ? `<span style="${css}">${x}</span>` : x) : '');
  const out: string[] = [];
  let inner = '';
  for (const k of r.c) {
    if (k.n === 't') inner += esc(textOf(k));
    else if (k.n === 'tab') { out.push(wrap(inner)); inner = ''; out.push(TAB); }
    else if (k.n === 'br') inner += k.a.type === 'page' ? '<hr class="dp-break">' : '<br>';
    else if (k.n === 'noBreakHyphen') inner += '‑';
    else if (k.n === 'drawing' || k.n === 'pict') inner += drawing(k, ctx);
    else if (k.n === 'AlternateContent') { const ch = kid(k, 'Choice') || kid(k, 'Fallback'); if (ch) inner += ch.c.map((x) => (x.n === 'drawing' ? drawing(x, ctx) : '')).join(''); }
  }
  out.push(wrap(inner));
  return out.join('');
}

function listMark(pPr: N | undefined, ctx: Ctx): string {
  const numPr = kid(pPr, 'numPr'); if (!numPr) return '';
  const id = kid(numPr, 'numId')?.a.val || '', lvl = kid(numPr, 'ilvl')?.a.val || '0';
  if (!id || id === '0') return '';
  const def = ctx.num.get(id)?.get(lvl); if (!def) return '• ';
  const cnt = ctx.counters.get(id) || []; const L = Number(lvl);
  cnt.length = L + 1; for (let i = 0; i <= L; i++) cnt[i] = cnt[i] || 0; cnt[L]++; ctx.counters.set(id, cnt);
  if (def.fmt === 'bullet') return '• ';
  const fmt = (n: number) => def.fmt === 'lowerLetter' ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : def.fmt === 'upperLetter' ? String.fromCharCode(64 + ((n - 1) % 26) + 1) : def.fmt === 'lowerRoman' || def.fmt === 'upperRoman' ? roman(n, def.fmt === 'lowerRoman') : String(n);
  return def.text.replace(/%(\d)/g, (_m, d: string) => fmt(cnt[Number(d) - 1] || 1)) + ' ';
}
function roman(n: number, lower: boolean) {
  const t: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = ''; for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
  return lower ? s.toLowerCase() : s;
}

function paraHtml(p: N, ctx: Ctx): string {
  const pPr = kid(p, 'pPr');
  const chain = styleChain(ctx, kid(pPr, 'pStyle')?.a.val);
  const css: string[] = []; let rBase: string[] = []; let tabStops: number[] = []; let leftInd = 0;
  const apply = (pp: N | undefined) => {
    if (!pp) return;
    const jc = kid(pp, 'jc')?.a.val; if (jc) css.push(`text-align:${jc === 'both' || jc === 'distribute' ? 'justify' : jc === 'right' || jc === 'end' ? 'right' : jc === 'center' ? 'center' : 'left'}`);
    const ind = kid(pp, 'ind');
    if (ind) {
      const l = tw(ind.a.left || ind.a.start), fl = tw(ind.a.firstLine), hg = tw(ind.a.hanging);
      if (l) css.push(`margin-left:${l}px`); if (fl) css.push(`text-indent:${fl}px`); if (hg) css.push(`text-indent:-${hg}px`);
    }
    const sp = kid(pp, 'spacing');
    if (sp) {
      if (sp.a.before) css.push(`margin-top:${tw(sp.a.before)}px`); if (sp.a.after) css.push(`margin-bottom:${tw(sp.a.after)}px`);
      if (sp.a.line && sp.a.lineRule !== 'exact' && sp.a.lineRule !== 'atLeast') css.push(`line-height:${(Number(sp.a.line) / 240).toFixed(2)}`);
    }
    if (kid(pp, 'pageBreakBefore')) css.push('break-before:page');
    const bd = kid(pp, 'pBdr');
    for (const side of ['top', 'bottom', 'left', 'right']) {
      const b = kid(bd, side);
      if (b && b.a.val && b.a.val !== 'nil' && b.a.val !== 'none') { const col = /^[0-9a-f]{6}$/i.test(b.a.color || '') ? `#${b.a.color}` : '#000'; css.push(`border-${side}:${Math.max(1, Math.round(Number(b.a.sz || 4) / 6))}px ${b.a.val === 'double' ? 'double' : 'solid'} ${col}`); }
    }
    const tb = kid(pp, 'tabs');
    if (tb) { const st = kids(tb, 'tab').filter((x) => x.a.val !== 'clear').map((x) => tw(x.a.pos)).filter(Boolean); if (st.length) tabStops = st.sort((a, b) => a - b); }
    const ind2 = kid(pp, 'ind'); if (ind2) leftInd = tw(ind2.a.left || ind2.a.start) - tw(ind2.a.hanging) + tw(ind2.a.firstLine);
  };
  for (const s of chain) { apply(kid(s, 'pPr')); rBase = [runCss(kid(s, 'rPr'))].filter(Boolean); }
  apply(pPr);
  const pRun = runCss(kid(pPr, 'rPr'), rBase.length ? [rBase[0]] : []);
  const base = pRun ? [pRun] : [];
  const parts: string[] = [];
  const walk = (x: N) => {
    for (const k of x.c) {
      if (k.n === 'r') parts.push(runHtml(k, ctx, base));
      else if (k.n === 'hyperlink' || k.n === 'smartTag' || k.n === 'sdt' || k.n === 'sdtContent' || k.n === 'ins' || k.n === 'fldSimple') walk(k);
    }
  };
  walk(p);
  const mark = listMark(pPr, ctx);
  let html = parts.join('');
  if (html.includes(TAB)) {
    const segs = html.split(TAB);
    const stops = tabStops.length ? tabStops : [];
    html = segs.map((seg, i) => {
      if (i === segs.length - 1) return seg;
      const prev = i === 0 ? leftInd : (stops[i - 1] ?? leftInd + 48 * i);
      const cur = stops[i] ?? prev + 48;
      return `<span style="display:inline-block;text-indent:0;min-width:${Math.max(8, cur - prev).toFixed(0)}px">${seg}</span>`;
    }).join('');
  }
  const empty = !html && !mark;
  const lm = mark && !css.some((c) => c.startsWith('margin-left')) ? 'margin-left:24px;' : '';
  return `<p style="${lm}${css.join(';')}">${mark ? esc(mark) : ''}${empty ? '&nbsp;' : html}</p>`;
}

function tableHtml(t: N, ctx: Ctx): string {
  const tblPr = kid(t, 'tblPr');
  const tb = kid(tblPr, 'tblBorders');
  const hasBorder = (b?: N) => !!b && b.a.val !== 'nil' && b.a.val !== 'none';
  const tblBordered = !!tb && ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].some((k) => hasBorder(kid(tb, k)));
  const styleId = kid(tblPr, 'tblStyle')?.a.val;
  const grid = kids(kid(t, 'tblGrid'), 'gridCol').map((g) => tw(g.a.w));
  const jc = kid(tblPr, 'jc')?.a.val;
  const rows = kids(t, 'tr');
  const vspan: number[] = []; // sisa rowspan per kolom
  const rowCells: { n: N; col: number; span: number; vm: string }[][] = rows.map((tr) => { let col = 0; return kids(tr, 'tc').map((tc) => { const tcPr = kid(tc, 'tcPr'); const span = Number(kid(tcPr, 'gridSpan')?.a.val || 1); const c = { n: tc, col, span, vm: kid(tcPr, 'vMerge') ? (kid(tcPr, 'vMerge')?.a.val === 'restart' ? 'restart' : 'cont') : '' }; col += span; return c; }); });
  const rs = (ri: number, col: number) => { let n = 1; for (let j = ri + 1; j < rows.length; j++) { const c = rowCells[j].find((x) => x.col === col); if (c && c.vm === 'cont') n++; else break; } return n; };
  void vspan; void styleId;
  const out = rows.map((_tr, ri) => '<tr>' + rowCells[ri].map((c) => {
    if (c.vm === 'cont') return '';
    const tcPr = kid(c.n, 'tcPr'); const tcb = kid(tcPr, 'tcBorders');
    const w = tw(kid(tcPr, 'tcW')?.a.w) || grid.slice(c.col, c.col + c.span).reduce((a, b) => a + b, 0);
    const own = !!tcb && ['top', 'left', 'bottom', 'right'].some((k) => hasBorder(kid(tcb, k)));
    const shd = kid(tcPr, 'shd')?.a.fill;
    const va = kid(tcPr, 'vAlign')?.a.val;
    const st = [w ? `width:${w.toFixed(0)}px` : '', tblBordered || own ? 'border:1px solid #444' : '', shd && /^[0-9a-f]{6}$/i.test(shd) ? `background:#${shd}` : '', va === 'center' ? 'vertical-align:middle' : va === 'bottom' ? 'vertical-align:bottom' : 'vertical-align:top'].filter(Boolean).join(';');
    return `<td${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.vm === 'restart' ? ` rowspan="${rs(ri, c.col)}"` : ''} style="${st}">${blocks(c.n, ctx)}</td>`;
  }).join('') + '</tr>').join('');
  const total = grid.reduce((a, b) => a + b, 0);
  return `<table class="dp-tbl" style="${total ? `width:${total.toFixed(0)}px;` : ''}${jc === 'center' ? 'margin-left:auto;margin-right:auto;' : jc === 'right' ? 'margin-left:auto;' : ''}"><tbody>${out}</tbody></table>`;
}

function blocks(parent: N, ctx: Ctx): string {
  let h = '';
  for (const k of parent.c) {
    if (k.n === 'p') h += paraHtml(k, ctx);
    else if (k.n === 'tbl') h += tableHtml(k, ctx);
    else if (k.n === 'sdt') { const sc = kid(k, 'sdtContent'); if (sc) h += blocks(sc, ctx); }
  }
  return h;
}

const parse = parseXml;
export type DocxPreview = { html: string; pageWidth: number; /** panggil saat pratinjau ditutup untuk melepas gambar di memori */ release: () => void };

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };

/** Mengubah berkas .docx menjadi HTML pratinjau (aman: seluruh teks di-escape; tidak ada skrip). */
export async function docxToHtml(buf: ArrayBuffer): Promise<DocxPreview> {
  const entries = readZipEntries(buf);
  const byName = new Map<string, ZipEntry>(entries.map((e) => [e.name, e]));
  const read = async (name: string) => { const e = byName.get(name); return e ? new TextDecoder().decode(await extractZipEntry(buf, e)) : ''; };
  const docXml = await read('word/document.xml');
  if (!docXml) throw new Error('Berkas bukan dokumen Word (.docx) yang valid.');
  const doc = parseXml(docXml);
  const body = kid(kid(doc, 'document'), 'body');
  if (!body) throw new Error('Isi dokumen tidak ditemukan.');

  const styles = new Map<string, N>(); let defRun: N | undefined;
  const sx = await read('word/styles.xml');
  if (sx) { const root = kid(parse(sx), 'styles'); defRun = kid(kid(kid(root, 'docDefaults'), 'rPrDefault'), 'rPr'); for (const s of kids(root, 'style')) if (s.a.styleId) styles.set(s.a.styleId, s); }
  const num = new Map<string, Map<string, { fmt: string; text: string }>>();
  const nx = await read('word/numbering.xml');
  if (nx) {
    const root = kid(parse(nx), 'numbering'); const abs = new Map<string, Map<string, { fmt: string; text: string }>>();
    for (const a of kids(root, 'abstractNum')) { const lv = new Map<string, { fmt: string; text: string }>(); for (const l of kids(a, 'lvl')) lv.set(l.a.ilvl, { fmt: kid(l, 'numFmt')?.a.val || 'decimal', text: kid(l, 'lvlText')?.a.val || '%1.' }); abs.set(a.a.abstractNumId, lv); }
    for (const n of kids(root, 'num')) { const m = abs.get(kid(n, 'abstractNumId')?.a.val || ''); if (m) num.set(n.a.numId, m); }
  }
  const rels = new Map<string, string>();
  const rx = await read('word/_rels/document.xml.rels');
  if (rx) for (const r of kids(kid(parse(rx), 'Relationships'), 'Relationship')) rels.set(r.a.Id, r.a.Target);

  const imgCache = new Map<string, string>();
  const loadImgs = async (relsMap: Map<string, string>) => {
    const out = new Map<string, string>();
    for (const [id, target] of relsMap) {
      if (!/media\//i.test(target)) continue;
      const path = target.startsWith('/') ? target.slice(1) : `word/${target}`.replace(/word\/\.\.\//, '');
      const e = byName.get(path); if (!e) continue;
      const ext = path.split('.').pop()?.toLowerCase() || '';
      if (!MIME[ext]) continue;
      let url = imgCache.get(path);
      if (!url) { const data = await extractZipEntry(buf, e); url = URL.createObjectURL(new Blob([data as BlobPart], { type: MIME[ext] })); imgCache.set(path, url); }
      out.set(id, url);
    }
    return out;
  };
  const ctx: Ctx = { styles, num, counters: new Map(), rels, imgs: await loadImgs(rels), defRun };

  const sect = kid(body, 'sectPr');
  const pgSz = kid(sect, 'pgSz'), pgMar = kid(sect, 'pgMar');
  const pageWidth = tw(pgSz?.a.w) || 794;
  const pad = `${tw(pgMar?.a.top) || 76}px ${tw(pgMar?.a.right) || 76}px ${tw(pgMar?.a.bottom) || 76}px ${tw(pgMar?.a.left) || 76}px`;

  // Kop/footer (header/footer default) — banyak surat resmi menaruh kop di sini
  const part = async (type: 'header' | 'footer') => {
    const ref = kids(sect, `${type}Reference`).find((r) => r.a.type === 'default') || kids(sect, `${type}Reference`)[0];
    const target = ref ? rels.get(ref.a.id) : '';
    if (!target) return '';
    const name = `word/${target}`.replace(/word\/\.\.\//, '');
    const xml = await read(name); if (!xml) return '';
    const rr = new Map<string, string>(); const relXml = await read(name.replace(/([^/]+)$/, '_rels/$1.rels'));
    if (relXml) for (const r of kids(kid(parse(relXml), 'Relationships'), 'Relationship')) rr.set(r.a.Id, r.a.Target);
    const root = kid(parse(xml), type === 'header' ? 'hdr' : 'ftr'); if (!root) return '';
    return blocks(root, { ...ctx, rels: rr, imgs: await loadImgs(rr), counters: new Map() });
  };
  const head = await part('header'); const foot = await part('footer');
  const main = blocks(body, ctx);
  const baseSz = kid(defRun, 'sz')?.a.val ? Number(kid(defRun, 'sz')?.a.val) / 2 : 11;
  const font = kid(defRun, 'rFonts')?.a.ascii || 'Calibri';
  const html = `<div class="dp-page" style="width:${pageWidth.toFixed(0)}px;padding:${pad};font-size:${baseSz}pt;font-family:'${font.replace(/[^\w .-]/g, '')}',Carlito,Arial,sans-serif">${head ? `<div class="dp-head">${head}</div>` : ''}${main}${foot ? `<div class="dp-foot">${foot}</div>` : ''}</div>`;
  return { html, pageWidth, release: () => imgCache.forEach((u) => URL.revokeObjectURL(u)) };
}
