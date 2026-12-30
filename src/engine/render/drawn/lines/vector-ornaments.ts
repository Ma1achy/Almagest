import type { VectorRecord } from './vector';

// source: app23.js L1215 and L1217, dot hash |round(997x + 131y)| and blob hash |round(991 cx)|
export function packOrnaments(
  record: VectorRecord, table: Uint32Array, offset: number, dots: number[], blobs: number[],
): void {
  table[offset + 2] = dots.length / 4;
  for (const d of record.d) {
    const x = d[0] ?? 0;
    const y = d[1] ?? 0;
    dots.push(x, y, d[2] ?? 0, Math.abs(Math.round(x * 997 + y * 131)));
  }
  table[offset + 3] = record.d.length;
  table[offset + 4] = blobs.length / 8;
  for (const b of record.b) {
    const t = b[4] ?? 0;
    blobs.push(
      b[0] ?? 0,
      b[1] ?? 0,
      b[2] ?? 0,
      b[3] ?? 0,
      Math.cos(t),
      Math.sin(t),
      Math.abs(Math.round((b[0] ?? 0) * 991)),
      0,
    );
  }
  table[offset + 5] = record.b.length;
}
