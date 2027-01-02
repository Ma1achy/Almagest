import * as det from '../../../../../core/math/det';
import { risingRamp as smoothstep01 } from '../../../../../core/math/smooth';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../universe/stream/names';
import { fromTable, MILKY_WAY } from '../../catalogue/milky-way';
import localPlane from '../../physics/data/gas/local-plane.json';
import { params as gasPriors } from '../../physics/data/params';
import { unevenParams, unevenWarp } from '../../physics/gas/flow/uneven';
import type { ProceduralGalaxyParams } from '../../types';
import { type GalaxyStructureContext } from '../disc-pattern';

// source: van der Kruit & Searle / NGC 4013 (scene units)
// source: Radcliffe Wave / HI corrugations
export interface Corrugation { amplitudePc: number; waves: number[] }
export function corrugation(seed: number, pcRms: number, kpc: number, hand: 1 | -1 = 1): Corrugation {
  const waves: number[] = [];
  for (let j = 0; j < 8; j++) {
    const angle = 2 * Math.PI * (j + randF32(seed, STREAM_PHOTO_DUST, j, 50)) / 8;
    const k = 2 * Math.PI / (kpc * det.pow2((randF32(seed, STREAM_PHOTO_DUST, j, 51) - .5)));
    waves.push(k * det.cos(angle), hand * k * det.sin(angle), 2 * Math.PI * randF32(seed, STREAM_PHOTO_DUST, j, 52));
  }
  return { amplitudePc: pcRms * Math.SQRT2 / Math.sqrt(8), waves };
}

export function evalCorrugationZ(ctx: GalaxyStructureContext, x: number, y: number): number {
  const c = ctx.corrugation;
  if (!c?.amplitudePc) return 0;
  const kpc = ctx.units.kpcPerUnit, xk = x * kpc, yk = y * kpc;
  const fraction = Math.abs(xk) >= 3 || Math.abs(yk) >= 3 ? 1 : smoothstep01(.7, 3, Math.sqrt(xk * xk + yk * yk));
  if (!fraction) return 0;
  let sum = 0;
  for (let j = 0; j < c.waves.length; j += 3) sum += det.sin(c.waves[j]! * xk + c.waves[j + 1]! * yk + c.waves[j + 2]!);
  return fraction * c.amplitudePc * sum / (1000 * kpc);
}

export const LOCAL_DISC_KPC = 1.1;

export function evalYoungMidplaneZ(ctx: GalaxyStructureContext, r: number, phi: number,
  x = r * det.cos(phi), y = r * det.sin(phi)): number {
  const background = evalDiscWarpZ(ctx, r, phi) + evalCorrugationZ(ctx, x, y);
  const strength = ctx.params.localBubble ?? 0;
  if (!(strength > 0)) return background;
  const k = ctx.units.kpcPerUnit;
  const [dx, dy] = fromTable(x * k - gasPriors.sunR, y * k, 0);
  if (Math.abs(dx) >= LOCAL_DISC_KPC || Math.abs(dy) >= LOCAL_DISC_KPC) return background;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d >= LOCAL_DISC_KPC) return background;
  // source: Edenhofer 2024 (tools/studies/milky-way/complexes.py --plane)
  const wall = gasPriors.bubbleRadius / 1000;
  const inner = smoothstep01(0, wall, d), w = Math.min(1, strength) * smoothstep01(0, wall, LOCAL_DISC_KPC - d);
  let z = 0, index = localPlane.length;
  for (let i = 9; i >= 0; i--) {
    let term = 0;
    for (let j = 9 - i; j >= 0; j--) term = term * (dy / LOCAL_DISC_KPC) + localPlane[--index]!;
    z = z * (dx / LOCAL_DISC_KPC) + term;
  }
  return background + w * (inner * z / (1000 * k) - background);
}

export type DiscWarp = Pick<GalaxyStructureContext, 'warpStart' | 'warpLimit' | 'warpSide' | 'warpWind' | 'warpAngleRad'> & {
  params: Pick<ProceduralGalaxyParams, 'warpStrength'>;
};

export function discWarp(
  given: ProceduralGalaxyParams,
  profiles: { readonly ring?: unknown; readonly r25: number } | null | undefined,
  kpcPerUnit: number,
): DiscWarp & { params: ProceduralGalaxyParams } {
  const params = unevenParams(given), measured = MILKY_WAY.warp;
  return {
    ...(profiles && { warpStart: (profiles.ring ? measured.startKpc : profiles.r25) / kpcPerUnit }),
    ...(profiles?.ring ? { warpLimit: measured.limit } : {}),
    ...unevenWarp(params, (params.winding ?? 1) < 0 ? -1 : 1),
    warpAngleRad: ((params.warpAngleDeg ?? 25) * Math.PI) / 180,
    params,
  };
}

export function evalDiscWarpZ(ctx: DiscWarp, r: number, phi: number): number {
  const wStr = ctx.params.warpStrength ?? 0;
  // Garcia-Ruiz et al. 2002 (astro-ph/0207112), Briggs 1990.
  const start = ctx.warpStart ?? 1.25;
  if (wStr <= 1e-4 || r <= start) return 0;
  const dr = r - start;
  const amp = (wStr * (dr * dr)) / (1.0 + (ctx.warpLimit ?? 0.45) * dr * dr);
  const lift = det.sin(phi - ctx.warpAngleRad - (ctx.warpWind ?? 0) * det.log(r / start));
  return amp * lift * (1 + (ctx.warpSide ?? 0) * lift);
}
