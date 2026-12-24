/** Several files as one plain ZIP archive. They are stored as they are: pictures do not get smaller. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0); return n; });
function sum(b: Uint8Array): number { let c = ~0; for (const v of b) c = (c >>> 8) ^ TABLE[(c ^ v) & 255]!; return ~c >>> 0; }

export interface Packed { name: string; file: Blob; when: number }
/** The files are read one after another, so only one lies in memory at a time. */
export async function zip(files: readonly Packed[]): Promise<Blob> {
  const parts: BlobPart[] = [], index: BlobPart[] = [];
  let at = 0, listed = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), size = f.file.size, crc = sum(new Uint8Array(await f.file.arrayBuffer())), t = new Date(f.when);
    // Both headers share these 26 bytes: version, flags (names in UTF-8), method 0, time, date, checksum, both sizes, name, no extra field.
    const same = (v: DataView, o: number) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 6, t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, true);
      v.setUint16(o + 8, Math.max(0, t.getFullYear() - 1980) << 9 | t.getMonth() + 1 << 5 | t.getDate(), true);
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, size, true); v.setUint32(o + 18, size, true); v.setUint16(o + 22, name.length, true);
    };
    const head = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x04034b50, true); same(head, 4);
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); same(entry, 6); entry.setUint32(42, at, true);
    parts.push(head.buffer, name, f.file); index.push(entry.buffer, name);
    at += 30 + name.length + size; listed += 46 + name.length;
  }
  // Sizes and places are 32-bit numbers in this form of the archive.
  if (at + listed > 0xffffffff || files.length > 0xffff) throw new Error('Too much for one archive');
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, listed, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...index, end.buffer], { type: 'application/zip' });
}
