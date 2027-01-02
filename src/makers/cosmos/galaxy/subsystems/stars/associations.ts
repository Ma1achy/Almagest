import * as det from '../../../../../core/math/det';
import * as clouds from '../../physics/gas/clouds';
import { T_ASSEMBLE } from '../../physics/nebular/regions/front';
import { smoothstep01, type GalaxyStructureContext } from '../galaxy-field';

export function associationClock(seed: number, index: number, timeMyr: number) {
  const phase = clouds.random(seed, index, 10) * 72 + timeMyr;
  const generation = Math.floor(phase / 72);
  const ageMyr = phase - generation * 72;
  const active = smoothstep01(0, T_ASSEMBLE, ageMyr) * (1 - smoothstep01(49, 72, ageMyr));
  return { generation, ageMyr, weight: active / (1 + det.pow((ageMyr / 9), 1.25)) };
}

export function birthFactor(ctx: GalaxyStructureContext, birthRadius: number, x: number, y: number): number {
  const p = ctx.params, q = p.quenchRadius ?? 0, radius = det.hypot(x, y);
  const hot = smoothstep01(0, .18, p.bulge) * (1 - smoothstep01(0, .4, p.nuclearRing ?? 0));
  const quench = 1 - smoothstep01(0, .22, q) * (1 - 1 / (1 + det.exp(-(birthRadius - q) / .16)));
  return (1 - .5 * hot * (1 - smoothstep01(.65, 1.6, radius / Math.max(.06, p.bulgeSize)))) * quench * barShear(ctx, radius);
}

export function barShear(ctx: GalaxyStructureContext, radius: number): number {
  const p = ctx.params;
  return 1 - .86 * smoothstep01(.3, 1, p.bar) * (1 - smoothstep01(.35, .95, radius / Math.max(.25, p.barLen))) * (1 - ctx.wEllip);
}

let obScratchCap = 0;
let obF32 = new Float32Array(0);
export const OB_STRIDE = 16;

export function ensureObScratch(n: number): Float32Array {
  if (n > obScratchCap) {
    obScratchCap = Math.max(n, 4096);
    obF32 = new Float32Array(obScratchCap * OB_STRIDE);
  }
  return obF32;
}
