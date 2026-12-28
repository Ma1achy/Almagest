import type { FieldSource } from './site';
import { spacing, TIDE } from '../../universe/address/field';
import { TILE, type Vec3 } from '../../universe/interface';

export function webEdge(source: FieldSource, centreMpc: number[]) {
  const pitchMpc = spacing(TIDE), widthMpc = TILE * pitchMpc;
  const right = centreMpc.map((v, i) => i ? Math.floor(v / widthMpc) : Math.round(v / widthMpc)) as Vec3;
  const left: Vec3 = [right[0] - 1, right[1], right[2]];
  const first = source.pullTile(left), second = source.pullTile(right);
  let mismatches = 0, worstRatio = 0, atMpc;
  for (let i = 0; i <= TILE; i++) {
    const p: Vec3 = [right[0] * widthMpc, right[1] * widthMpc + i * pitchMpc, centreMpc[2]!];
    const density = (tile: typeof first) => source.sky.densityAt(p, source.growth, () => tile);
    const a = density(first), b = density(second), gap = Math.abs(a - b);
    if (Math.fround(a) !== Math.fround(b)) mismatches++;
    if (gap > worstRatio) { worstRatio = gap; atMpc = p; }
  }
  return { level: TIDE, left, right, neighbour: { samples: TILE + 1, mismatches, worstRatio, atMpc } };
}
