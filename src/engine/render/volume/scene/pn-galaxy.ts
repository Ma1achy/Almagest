import type { GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { planetaryNebulae, PN_FLOATS } from '../../../../makers/cosmos/galaxy/physics/planetary/population';
import { nebulaUnit } from '../../../../makers/cosmos/galaxy/spectrum/spectra';
import type { Vector3 } from '../tree/residency';
export interface PnGalaxy { count: number; data: Float32Array; ids: Uint32Array; bulge: Uint8Array; pc: number; unit: [number, number, number] }

export function pnGalaxy(ctx: GalaxyStructureContext): PnGalaxy | null {
  if (!ctx.gas || ctx.params.scaffoldOnly || ctx.params.smallNebulae === false) return null;
  const p = planetaryNebulae(ctx);
  return p.count ? { ...p, pc: 1000 * ctx.gas.kpcPerUnit, unit: nebulaUnit() } : null;
}
export function pnLeft(g: PnGalaxy, c: Pick<PnChoice, 'singles' | 'shown'>): number[] {
  return [4, 5, 6, 7].map(a => {
    let all = 0, own = 0;
    for (let i = 0; i < g.count; i++) all += g.data[i * PN_FLOATS + a]!;
    c.singles.forEach((i, k) => { own += c.shown[k]! * g.data[i * PN_FLOATS + a]!; });
    return 1 - Math.round(50 * own / Math.max(all, 1e-300)) / 50;
  });
}
export interface PnChoice {

  singles: Uint32Array;

  shown: Float32Array;

  near: number;
}
const PN_OWN = [0.1, 0.3] as const;
export function choosePn(g: PnGalaxy, eye: Vector3, singles: number, pix = 0): PnChoice {
  const D = PN_FLOATS, flux = new Float64Array(g.count), far = new Float64Array(g.count), mine: number[] = [];
  let near = Infinity;
  for (let i = 0; i < g.count; i++) {
    const o = i * D, d = far[i] = Math.hypot(g.data[o]! - eye[0], g.data[o + 1]! - eye[1], g.data[o + 2]! - eye[2]);
    flux[i] = (g.data[o + 4]! + g.data[o + 5]!) / (d * d + 1e-12); near = Math.min(near, d);
    if (2 * g.data[o + 3]! / g.pc > PN_OWN[0] * pix * d) mine.push(i);
  }
  if (mine.length > singles) { mine.sort((a, b) => flux[b]! - flux[a]!); mine.length = singles; }
  const shown = mine.map(i => { const t = pix > 0 ? Math.min(1, (2 * g.data[i * D + 3]! / g.pc / (pix * far[i]!) - PN_OWN[0]) / (PN_OWN[1] - PN_OWN[0])) : 1; return t * t * (3 - 2 * t); });
  return { near: mine.length ? mine.reduce((m, i) => Math.min(m, far[i]!), Infinity) : near, singles: Uint32Array.from(mine), shown: Float32Array.from(shown) };
}
