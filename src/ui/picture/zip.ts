import { attempt, attemptAsync, failed, type Result } from '../../core/result';
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0); return n; });
export function sum(b: Uint8Array): number { let c = ~0; for (const v of b) c = (c >>> 8) ^ TABLE[(c ^ v) & 255]!; return ~c >>> 0; }

export interface Packed { name: string; file: Blob }
type ArchiveFault = { kind: 'size'; files: number } | { kind: 'read'; name: string; cause: unknown }
  | { kind: 'archive'; cause: unknown };
export async function zip(files: readonly Packed[]): Promise<Result<Blob, ArchiveFault>> {
  if (files.length > 0xffff) return failed({ kind: 'size', files: files.length });
  const parts: BlobPart[] = [], index: BlobPart[] = [];
  let at = 0, listed = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), size = f.file.size;
    if (name.length > 0xffff || at + listed + size + 2 * name.length + 76 > 0xffffffff) return failed({ kind: 'size', files: files.length });
    const data = await attemptAsync(() => f.file.arrayBuffer(), cause => ({ kind: 'read', name: f.name, cause } as const));
    if (!data.ok) return data;
    const crc = sum(new Uint8Array(data.value));
    const same = (v: DataView, o: number) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 1 << 5 | 1, true);
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, size, true); v.setUint32(o + 18, size, true); v.setUint16(o + 22, name.length, true);
    };
    const head = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x04034b50, true); same(head, 4);
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); same(entry, 6); entry.setUint32(42, at, true);
    parts.push(head.buffer, name, f.file); index.push(entry.buffer, name);
    at += 30 + name.length + size; listed += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, listed, true); end.setUint32(16, at, true);
  return attempt(() => new Blob([...parts, ...index, end.buffer], { type: 'application/zip' }), cause => ({ kind: 'archive', cause } as const));
}
