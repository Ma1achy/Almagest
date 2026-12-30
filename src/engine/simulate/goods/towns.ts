import { childOf, draw } from '../../../core/random/chain';
import { cos, pow, sin } from '../../../core/math/det';
import type { Ground, Town } from '../../../makers/built/goods/shape';

export interface Endowment {
  readonly oreRichness: number;
  readonly woodShare: number;
  readonly fossilJ: number;
  readonly nativeMetalKg: number;
  readonly ventMetalKg: number;
  readonly waterShare: number;
  readonly inWater: boolean;
}

export function sharedOut(total: number, weights: readonly number[]): number[] {
  const whole = weights.reduce((s, w) => s + w, 0);
  if (!(whole > 0)) return weights.map(() => 0);
  const exact = weights.map(w => total * w / whole), floors = exact.map(Math.floor);
  const spare = Math.round(total - floors.reduce((s, n) => s + n, 0));
  exact.map((x, i) => [x - floors[i]!, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, spare).forEach(([, i]) => floors[i] = floors[i]! + 1);
  return floors;
}

// source: OURS, a town has its own stuff nearby with the chance the world's share of it gives, and a world with any has it somewhere
export function groundOf(seed: number, e: Endowment): Ground {
  const has = (use: string, chance: number) => chance > 0 && draw(seed, use) < chance;
  return {
    ore: has('town.ore', e.oreRichness), wood: !e.inWater && has('town.wood', Math.min(1, e.woodShare * 2)),
    coal: !e.inWater && has('town.coal', e.fossilJ > 0 ? 0.3 : 0), nativeMetal: has('town.native', e.nativeMetalKg > 0 ? 0.3 : 0),
    vents: has('town.vents', e.ventMetalKg > 0 ? 0.3 : 0), shell: e.inWater && has('town.shell', 0.7), salt: has('town.salt', Math.min(0.5, e.waterShare / 2)),
  };
}

export function rankedTowns(peopleSeed: number, bodyAddress: string, heads: number, rankExponent: number, most: number, reachKm: number, e: Endowment): readonly Town[] {
  // source: Zipf 1949: the k-th town holds the k^-s part of the first
  const count = Math.max(1, Math.min(most, Math.floor(heads / 50))), weights = Array.from({ length: count }, (_, k) => pow(k + 1, -rankExponent));
  return sharedOut(heads, weights).map((share, k) => {
    const seed = childOf(peopleSeed, 'community', k), angle = draw(seed, 'town.angle') * 2 * Math.PI, far = Math.sqrt(draw(seed, 'town.far')) * reachKm * 1000;
    return { address: `${bodyAddress}/town/${k}`, heads: share, region: 0, atM: [far * cos(angle), far * sin(angle)] as const, ground: groundOf(seed, e) };
  });
}
