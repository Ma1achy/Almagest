
export interface StrokesMeta {
  kind: readonly string[];
  thick: readonly number[];
  pieces: readonly (readonly (readonly number[])[] | null)[];
  src: readonly string[];
  w: number;
  h: number;
}

export type StrokeKind =
  'mixed' | 'plain' | 'beaded' | 'spurred' | 'broken' | 'dotted' | 'faint' | (string & {});

export function strokePools(kinds: readonly string[]): Map<string, number[]> {
  const pools = new Map<string, number[]>();
  kinds.forEach((k, i) => {
    let p = pools.get(k);
    if (!p) pools.set(k, (p = []));
    p.push(i);
  });
  pools.set(
    'mixed',
    kinds.flatMap((k, i) => (k === 'plain' || k === 'beaded' || k === 'spurred' ? [i] : [])),
  );
  return pools;
}

export function strokeIndex(kind: StrokeKind, pools: Map<string, number[]>, u: number): number {
  const pool = pools.get(kind);
  if (pool?.length) return pool[Math.floor(u * pool.length)] ?? 0;
  let n = 0;
  pools.forEach((p, k) => {
    if (k !== 'mixed') n += p.length;
  });
  return Math.min(n - 1, Math.floor(u * n));
}
