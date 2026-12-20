// Pembaca ZIP minimal di peramban (tanpa pustaka): daftar entri dari central directory + ekstraksi (stored/deflate).
export type ZipEntry = { name: string; method: number; csize: number; usize: number; offset: number };

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

export function readZipEntries(buf: ArrayBuffer): ZipEntry[] {
  const v = new DataView(buf);
  const dec = new TextDecoder('utf-8');
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 65535); i--) {
    if (u32(v, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Bukan berkas ZIP yang valid.');
  const count = u16(v, eocd + 10);
  let p = u32(v, eocd + 16);
  if (count === 0xffff || p === 0xffffffff) throw new Error('ZIP berukuran sangat besar (ZIP64) belum didukung.');
  const out: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (u32(v, p) !== 0x02014b50) throw new Error('Struktur ZIP rusak.');
    const nameLen = u16(v, p + 28), extraLen = u16(v, p + 30), commentLen = u16(v, p + 32);
    out.push({
      name: dec.decode(new Uint8Array(buf, p + 46, nameLen)),
      method: u16(v, p + 10), csize: u32(v, p + 20), usize: u32(v, p + 24), offset: u32(v, p + 42),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('Peramban ini belum dapat membuka ZIP. Gunakan Chrome/Edge/Safari terbaru, atau unggah berkas .docx satu per satu.');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function extractZipEntry(buf: ArrayBuffer, e: ZipEntry): Promise<Uint8Array> {
  const v = new DataView(buf);
  if (u32(v, e.offset) !== 0x04034b50) throw new Error(`Entri ZIP rusak: ${e.name}`);
  const start = e.offset + 30 + u16(v, e.offset + 26) + u16(v, e.offset + 28);
  const raw = new Uint8Array(buf, start, e.csize);
  if (e.method === 0) return raw.slice();
  if (e.method === 8) return inflateRaw(raw);
  throw new Error(`Metode kompresi ZIP tidak didukung (${e.method}): ${e.name}`);
}
