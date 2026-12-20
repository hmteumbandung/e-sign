// Menjiplak tanda tangan bitmap (PNG) menjadi bentuk vektor.
//
// Yang dijiplak adalah KONTUR goresan (bukan garis tengah), sehingga ketebalan goresan tetap sama dengan aslinya.
// Metode: medan cakupan tinta (alpha / kegelapan) -> sedikit dihaluskan -> marching squares pada ambang 0,46 dengan
// interpolasi sub-piksel -> penyederhanaan Douglas-Peucker (toleransi sangat kecil) -> kurva Bezier halus.
// Hasil berupa satu string path SVG (satuan = piksel gambar asli) yang digambar sebagai vektor di PDF.

import type { SignatureAsset } from './signatureImage';

export type SigVector = {
  /** path SVG (M/C/Z), koordinat dalam piksel gambar asli, sumbu y ke bawah */
  path: string;
  width: number;
  height: number;
  /** warna tinta rata-rata (0-1) */
  ink: [number, number, number];
  /** jumlah kontur (luar + lubang) */
  loops: number;
};

type Pt = [number, number];

const ISO = 0.36; // < 0,5 untuk mengimbangi penyusutan goresan oleh penghalusan; ketebalan hasil ~ sama dengan aslinya

/** Perbesar bilinear n kali (n bulat). */
function upsample(f: Float32Array, w: number, h: number, n: number) {
  if (n === 1) return { f, w, h };
  const W = (w - 1) * n + 1, H = (h - 1) * n + 1;
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = y / n, y0 = Math.min(h - 2, Math.floor(sy)), ty = sy - y0;
    for (let x = 0; x < W; x++) {
      const sx = x / n, x0 = Math.min(w - 2, Math.floor(sx)), tx = sx - x0;
      const a = f[y0 * w + x0], b = f[y0 * w + x0 + 1], c = f[(y0 + 1) * w + x0], d = f[(y0 + 1) * w + x0 + 1];
      out[y * W + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    }
  }
  return { f: out, w: W, h: H };
}

/** Kernel [1 2 1]/4 terpisah (horizontal lalu vertikal). */
function blur121(f: Float32Array, w: number, h: number) {
  const t = new Float32Array(f.length), o = new Float32Array(f.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = f[y * w + Math.max(0, x - 1)], c = f[y * w + x], r = f[y * w + Math.min(w - 1, x + 1)];
    t[y * w + x] = (l + 2 * c + r) / 4;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = t[Math.max(0, y - 1) * w + x], c = t[y * w + x], d = t[Math.min(h - 1, y + 1) * w + x];
    o[y * w + x] = (u + 2 * c + d) / 4;
  }
  return o;
}

/** Marching squares: kembalikan kontur tertutup (daftar titik) pada ambang ISO. Medan harus berbingkai nol agar semua kontur tertutup. */
function contours(f: Float32Array, w: number, h: number): Pt[][] {
  const pts = new Map<number, Pt>();
  const segs: [number, number][] = [];
  const hid = (x: number, y: number) => (y * w + x) * 2; // sisi horizontal (x,y)-(x+1,y)
  const vid = (x: number, y: number) => (y * w + x) * 2 + 1; // sisi vertikal (x,y)-(x,y+1)
  const lerp = (a: number, b: number) => (ISO - a) / (b - a);
  const hpt = (x: number, y: number): number => {
    const id = hid(x, y);
    if (!pts.has(id)) pts.set(id, [x + lerp(f[y * w + x], f[y * w + x + 1]), y]);
    return id;
  };
  const vpt = (x: number, y: number): number => {
    const id = vid(x, y);
    if (!pts.has(id)) pts.set(id, [x, y + lerp(f[y * w + x], f[(y + 1) * w + x])]);
    return id;
  };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = f[y * w + x], tr = f[y * w + x + 1], br = f[(y + 1) * w + x + 1], bl = f[(y + 1) * w + x];
      const idx = (tl >= ISO ? 8 : 0) | (tr >= ISO ? 4 : 0) | (br >= ISO ? 2 : 0) | (bl >= ISO ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      const T = () => hpt(x, y), B = () => hpt(x, y + 1), L = () => vpt(x, y), R = () => vpt(x + 1, y);
      const add = (a: number, b: number) => segs.push([a, b]);
      switch (idx) {
        case 1: add(L(), B()); break;
        case 2: add(B(), R()); break;
        case 3: add(L(), R()); break;
        case 4: add(T(), R()); break;
        case 6: add(T(), B()); break;
        case 7: add(L(), T()); break;
        case 8: add(L(), T()); break;
        case 9: add(T(), B()); break;
        case 11: add(T(), R()); break;
        case 12: add(L(), R()); break;
        case 13: add(B(), R()); break;
        case 14: add(L(), B()); break;
        case 5: { // tr & bl di dalam (pelana)
          const c = (tl + tr + br + bl) / 4;
          if (c >= ISO) { add(L(), T()); add(B(), R()); } else { add(T(), R()); add(L(), B()); }
          break;
        }
        case 10: { // tl & br di dalam (pelana)
          const c = (tl + tr + br + bl) / 4;
          if (c >= ISO) { add(T(), R()); add(L(), B()); } else { add(L(), T()); add(B(), R()); }
          break;
        }
      }
    }
  }
  // sambung segmen menjadi lingkaran tertutup (tiap titik sisi tepat dimiliki dua segmen)
  const adj = new Map<number, number[]>();
  segs.forEach(([a, b], i) => {
    (adj.get(a) || adj.set(a, []).get(a)!).push(i);
    (adj.get(b) || adj.set(b, []).get(b)!).push(i);
  });
  const used = new Uint8Array(segs.length);
  const loops: Pt[][] = [];
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue;
    used[s] = 1;
    const start = segs[s][0];
    const loop: Pt[] = [pts.get(start)!];
    let cur = segs[s][1];
    let guard = segs.length + 2;
    while (cur !== start && guard-- > 0) {
      loop.push(pts.get(cur)!);
      const next = (adj.get(cur) || []).find((i) => !used[i]);
      if (next === undefined) break;
      used[next] = 1;
      cur = segs[next][0] === cur ? segs[next][1] : segs[next][0];
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

const area2 = (p: Pt[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a; };

function pointInPoly(pt: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function dpOpen(p: Pt[], eps: number): Pt[] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const stack: [number, number][] = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = p[a], [bx, by] = p[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-9;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * p[i][0] - dx * p[i][1] + bx * ay - by * ax) / len;
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

/** Douglas-Peucker untuk kontur tertutup: pecah di dua titik terjauh. */
function simplifyClosed(p: Pt[], eps: number): Pt[] {
  if (p.length < 8) return p;
  let far = 0, fd = -1;
  for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > fd) { fd = d; far = i; } }
  const a = dpOpen(p.slice(0, far + 1), eps), b = dpOpen([...p.slice(far), p[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Titik kontur -> segmen Bezier halus. Panjang pegangan tiap kurva sebanding dengan panjang segmennya sendiri
 * (tanpa "overshoot" pada segmen panjang), dan sudut tajam (ujung goresan) dibiarkan lancip.
 */
function smoothPath(p: Pt[]): string {
  const n = p.length;
  if (n < 3) return '';
  const tan: (Pt | null)[] = p.map((_, i) => {
    const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n];
    const v1x = b[0] - a[0], v1y = b[1] - a[1], v2x = c[0] - b[0], v2y = c[1] - b[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-9 || l2 < 1e-9) return null;
    if ((v1x * v2x + v1y * v2y) / (l1 * l2) < 0.35) return null; // belokan > ~70 derajat = sudut tajam
    const tx = c[0] - a[0], ty = c[1] - a[1], tl = Math.hypot(tx, ty) || 1;
    return [tx / tl, ty / tl];
  });
  let d = `M${r2(p[0][0])} ${r2(p[0][1])}`;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p1 = p[i], p2 = p[j], len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3;
    const t1 = tan[i], t2 = tan[j];
    const c1: Pt = t1 ? [p1[0] + t1[0] * len, p1[1] + t1[1] * len] : p1;
    const c2: Pt = t2 ? [p2[0] - t2[0] * len, p2[1] - t2[1] * len] : p2;
    d += `C${r2(c1[0])} ${r2(c1[1])} ${r2(c2[0])} ${r2(c2[1])} ${r2(p2[0])} ${r2(p2[1])}`;
  }
  return d + 'Z';
}

/**
 * Inti penjiplak (tanpa DOM, dapat diuji): medan cakupan 0..1 berukuran w x h -> path SVG.
 * Kontur luar diberi orientasi berlawanan dengan lubang sehingga isian "nonzero" menghasilkan lubang yang benar.
 */
export function traceField(cov: Float32Array, w: number, h: number): { path: string; loops: number } {
  const up = Math.max(w, h) < 700 ? 3 : Math.max(w, h) < 1200 ? 2 : 1;
  // bingkai nol 2 piksel agar semua kontur tertutup
  const pw = w + 4, ph = h + 4;
  const padded = new Float32Array(pw * ph);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) padded[(y + 2) * pw + x + 2] = cov[y * w + x];
  const u = upsample(padded, pw, ph, up);
  const f = blur121(blur121(u.f, u.w, u.h), u.w, u.h);
  const raw = contours(f, u.w, u.h);

  const minArea = 2.5 * up * up; // buang bintik noise (< ~2,5 piksel asli persegi)
  let polys = raw.map((l) => simplifyClosed(l, 0.14 * up)).filter((l) => l.length >= 3 && Math.abs(area2(l)) / 2 >= minArea);
  if (polys.length > 600) polys = polys.sort((a, b) => Math.abs(area2(b)) - Math.abs(area2(a))).slice(0, 600);

  // kedalaman (jumlah kontur yang mengurung) -> orientasi: genap = searah jarum jam (+), ganjil = sebaliknya
  const parts: string[] = [];
  polys.forEach((poly, i) => {
    let depth = 0;
    for (let j = 0; j < polys.length; j++) if (j !== i && pointInPoly(poly[0], polys[j])) depth++;
    const wantPositive = depth % 2 === 0;
    const oriented = (area2(poly) > 0) === wantPositive ? poly : [...poly].reverse();
    const mapped: Pt[] = oriented.map(([x, y]) => [x / up - 2, y / up - 2]); // kembali ke piksel asli
    const d = smoothPath(mapped);
    if (d) parts.push(d);
  });
  return { path: parts.join(''), loops: parts.length };
}

/** Medan cakupan dari data RGBA; mengembalikan juga warna tinta rata-rata. */
export function coverageFromRgba(px: Uint8ClampedArray | Uint8Array, w: number, h: number) {
  const n = w * h;
  let hasAlpha = false;
  for (let i = 0; i < n; i++) if (px[i * 4 + 3] < 250) { hasAlpha = true; break; }
  const cov = new Float32Array(n);
  let sr = 0, sg = 0, sb = 0, sw = 0;
  for (let i = 0; i < n; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], a = px[i * 4 + 3] / 255;
    let c: number;
    if (hasAlpha) c = a;
    else { const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; c = Math.min(1, Math.max(0, ((1 - lum) - 0.12) / 0.7)); }
    cov[i] = c;
    if (c > 0.6) { sr += r * c; sg += g * c; sb += b * c; sw += c; }
  }
  const ink: [number, number, number] = sw > 0 ? [sr / sw / 255, sg / sw / 255, sb / sw / 255] : [0.05, 0.08, 0.2];
  return { cov, ink };
}

/** Jiplak aset tanda tangan (PNG) menjadi vektor. Dipanggil di peramban (memakai canvas). */
export async function traceSignature(asset: Pick<SignatureAsset, 'dataUrl' | 'width' | 'height'>): Promise<SigVector> {
  const img = new Image();
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('Gambar tanda tangan tidak dapat dibaca.')); img.src = asset.dataUrl; });
  const w = img.naturalWidth, h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const { cov, ink } = coverageFromRgba(ctx.getImageData(0, 0, w, h).data, w, h);
  const { path, loops } = traceField(cov, w, h);
  if (!path) throw new Error('Tidak ada goresan yang dapat dijiplak.');
  return { path, width: w, height: h, ink, loops };
}

/**
 * Tanda tangan vektor sebagai gambar SVG (data URL) dengan efek tinta yang sama seperti di PDF.
 * Dipakai untuk pratinjau di atas halaman PDF agar tampilannya mengikuti hasil akhir.
 */
export function vectorToDataUrl(v: SigVector): string {
  const rgbStr = (k: number) => `rgb(${v.ink.map((c) => Math.round(c * 255 * k)).join(',')})`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${v.width} ${v.height}" width="${v.width}" height="${v.height}">` +
    `<path d="${v.path}" fill="none" stroke="${rgbStr(1)}" stroke-width="1.54" stroke-opacity="0.09"/>` +
    `<path d="${v.path}" fill="${rgbStr(1)}" stroke="${rgbStr(0.5)}" stroke-width="0.7" stroke-opacity="0.55"/>` +
    `</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
