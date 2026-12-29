import { direction, nodeAt, texelM } from '../../../core/cube';
import type { V3 } from '../../../core/sunlight';
import { add, len, scale } from '../../../makers/land/noise';
import { COVER } from '../../../makers/land/planet-land/rocks';
import { listOf, matter, type Matter, type Sheet, type World } from './relief';

/** The way the ground rises at a node, as long as the tangent of the slope, over the two nodes on each side. */
export function steep(w: World, face: number, level: number, s: Sheet, x: number, y: number): V3 {
  const at = (a: number, b: number) => scale(direction(face, nodeAt(level, s.x0 + a), nodeAt(level, s.y0 + b)), w.radiusM), h = (a: number, b: number) => s.h[b * s.nx + a]!;
  const along = add(at(x + 1, y), scale(at(x - 1, y), -1)), across = add(at(x, y + 1), scale(at(x, y - 1), -1)), a = len(along), b = len(across);
  const p = (h(x + 1, y) - h(x - 1, y)) / a, q = (h(x, y + 1) - h(x, y - 1)) / b, c = (along[0] * across[0] + along[1] * across[1] + along[2] * across[2]) / (a * b);
  return add(scale(along, (p - c * q) / (a * (1 - c * c))), scale(across, (q - c * p) / (b * (1 - c * c))));
}

export function groundSample(w: World, face: number, level: number, s: Sheet, x: number, y: number) {
  const i = y * s.nx + x, broken = s.rubble[i] ?? 0;
  if (w.made) {
    const ice = w.causes.rock === 'ice';
    const rock = ice ? 'old ice' : w.causes.rock === 'crust' ? 'lava rock' : 'fresh rock';
    const kind = w.causes.rock === 'crust' ? 'lava' : w.made.old.kind;
    return { rock, wet: 0, broken, stoneCover: broken * COVER[kind]! };
  }
  const d = direction(face, nodeAt(level, s.x0 + x), nodeAt(level, s.y0 + y));
  const sample: Matter = { share: new Float64Array(listOf(w).length), loose: 0, cover: [0, 0, 0, 0] };
  matter(w, d, s, i, steep(w, face, level, s, x, y), texelM(w.radiusM, level), sample);
  const shares = sample.share, rock = shares[5]! > Math.max(shares[1]!, shares[0]!) ? 'shale' : shares[1]! > shares[0]! ? 'sandstone' : 'basalt';
  return { rock, wet: sample.wet ?? 0, broken, stoneCover: sample.cover.reduce((sum, v) => sum + v, 0) };
}
