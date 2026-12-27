import type { Instance } from '../lines/galaxy/instance';
import type { VectorRow } from '../lines/parts';
import type { DrawingsMeta } from '../lines/variation';

export interface UsedInput {
  dots: Iterable<number>;
  knots: Iterable<number>;
  stars: Iterable<number>;
  cores: readonly Instance[];
  strokes: Iterable<number>;
  rows: readonly VectorRow[];
  penlines: Iterable<number>;
  extra?: readonly { atlas: string; tile: number }[];
  fgstars?: Iterable<number>;
}

export function usedDrawings(meta: DrawingsMeta, u: UsedInput): number {
  const used = new Set<string>();
  const add = (src: readonly string[] | undefined, tiles: Iterable<number>, sheet: string) => {
    for (const t of tiles) used.add(src?.[t] ?? `${sheet}:${String(t)}`);
  };
  add(meta.dots.src, u.dots, 'dots');
  add(meta.knots.src, u.knots, 'knots');
  add(meta.stars.src, u.stars, 'stars');
  add(
    meta.cores.src,
    u.cores.map((c) => c.layer),
    'cores',
  );
  add(meta.strokes?.src, u.strokes, 'strokes');
  for (const r of u.rows) add(meta.vectors?.[r.atlas]?.src, [r.tile], r.atlas);
  add(meta.penlines?.src, u.penlines, 'penlines');
  for (const r of u.extra ?? [])
    add(meta.vectors?.[r.atlas as keyof typeof meta.vectors]?.src, [r.tile], r.atlas);
  add(meta.fgstars?.src, u.fgstars ?? [], 'fgstars');
  return used.size;
}
