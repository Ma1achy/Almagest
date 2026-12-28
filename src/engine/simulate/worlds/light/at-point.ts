import { each } from '../../../../core/math/geometry/components';
import { lightAt, type CoverSeen, type Lit, type SourceSeen, type Vector3 } from '../../../../core/physics/light/sunlight';
import type { BodyFrame } from '../frame';
import { SourceRows, SOURCE_FLOATS } from '../ball-rows';

export function lightAtPoint(f: BodyFrame, row: number, normal: Vector3, k: number, heightM = 0): Lit {
  const n = f.order.length, P = (j: number): CoverSeen => {
    const o = (row * n + j) * 4;
    return { at: each(i => f.pairs[o + i]!), radiusKm: f.pairs[o + 3]! };
  };
  const o = k * SOURCE_FLOATS, mask = f.cover[row * f.sourceRow.length + k]!;
  const src: SourceSeen = { ...P(f.sourceRow[k]!), flux: each(i => f.sources[o + SourceRows.float('flux') + i]!), limb: each(i => f.sources[o + SourceRows.float('limb') + i]!),
    strips: new Uint32Array(f.sources.buffer)[o + SourceRows.float('limb', 'strips')]! };
  return lightAt(normal, P(row).radiusKm + heightM / 1e3, src, f.order.flatMap((_, j) => mask >>> j & 1 ? [P(j)] : []));
}
