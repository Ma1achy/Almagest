import * as det from '../../../../../core/math/det';
import { parsecCm } from '../../../../../core/physics/constants';
import { stellarBudget } from '../galaxy-model';
import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { evalDiscWarpZ } from '../../subsystems/disc/warp';
import { mix, rnd, PN_MAX_PC, type NebulaKind } from './shape';
import { PN_SLOTS, shellAt } from './expansion';

// source: ESTIMATE, 3.4-4.8e-7 per Msun
export const PN_PER_MSUN = 4.1e-7;
// source: [R] Bipolar nebulae have heavier, younger progenitors and a smaller scale height.
export const PN_HEIGHT: Record<NebulaKind, number> = { bipolar: 0.285, round: 0.424, elliptical: 0.424, multipolar: 0.424 };
// source: Ciardullo+1989 (20.17); Merrett+2006 (20.2+-0.1) on M31
export const PN_M31 = { apparent: 20.185, modulus: 24.44, dimming: 0.21 };
export const PN_CUTOFF = PN_M31.apparent - PN_M31.modulus - PN_M31.dimming;
// source: Bhattacharya+2019 (M31)
export const PNLF_SLOPE = 0.307;
// source: ESTIMATE, 8 mag span for 2300 in top 2.5 mag
export const PNLF_SPAN = 8;
const TEN_PC = 4 * Math.PI * det.whole((10 * parsecCm), 2);
// source: 5007 magnitude definition m = −2.5 log F − 13.74.
export const o3Lum = (M: number) => TEN_PC * det.pow10((-(M + 13.74) / 2.5));

export const pnlfCount = (x: number) => det.expm1(PNLF_SLOPE * x) / PNLF_SLOPE + det.expm1((PNLF_SLOPE - 3) * x) / (3 - PNLF_SLOPE);
export function pnlfMag(u: number) {
  const want = u * pnlfCount(PNLF_SPAN);
  let lo = 0, hi = PNLF_SPAN;
  for (let i = 0; i < 40; i++) { const x = (lo + hi) / 2; if (pnlfCount(x) < want) lo = x; else hi = x; }
  return (lo + hi) / 2;
}
// source: Frew+2016 (erg/s, r pc); ESTIMATE 0.03 pc opaque cutoff
export function haLum(r: number, scatterDex = 0) {
  const x = Math.max(r, 0.03);
  return 4 * det.whole(Math.PI, 2) * det.whole((x * parsecCm), 2) * det.pow10((-3.63 * det.log10(x) - 5.34 + scatterDex));
}
const HA_SCATTER = 3.63 * det.log10(1.28) / 2;

const normal = (s: number, k: number) => Math.sqrt(-2 * det.log(rnd(s, k))) * det.cos(2 * Math.PI * rnd(s, k + 1));

export const PN_FLOATS = 8;
export interface PnPopulation { count: number; data: Float32Array; ids: Uint32Array; bulge: Uint8Array }

const population = (ctx: GalaxyStructureContext) => {
  const { stellarMass, bulgeFraction } = stellarBudget(ctx.params);
  return { bulgeFraction, count: Math.min(PN_SLOTS, Math.round(stellarMass * PN_PER_MSUN)),
    seed: mix((ctx.params.seed >>> 0) ^ 0x504e), timeMyr: ctx.params.stellarTimeMyr ?? 0 };
};

function positionOf(ctx: GalaxyStructureContext, bulgeFraction: number, { id, kind }: ReturnType<typeof shellAt>) {
  const kpc = ctx.gas?.kpcPerUnit ?? ctx.units.kpcPerUnit;
  const s = mix(id ^ 0x51), u = (k: number) => rnd(s, k);
  const bulge = u(0) < bulgeFraction;
  let x: number, y: number, z: number;
  if (bulge) {
    // source: ESTIMATE, 0.7 flattened Hernquist bulge
    const q = Math.sqrt(u(1) * 0.694), r = 0.2 * SCENE_RD * q / (1 - q), c = 2 * u(2) - 1, f = ctx.hand * 2 * Math.PI * u(3), h = r * Math.sqrt(1 - c * c);
    x = h * det.cos(f); y = h * det.sin(f); z = 0.7 * r * c;
  } else {
    let r = 0;
    for (let k = 0; k < 8; k++) { r = -det.log(u(10 + 2 * k) * u(11 + 2 * k)); if (r < 5.5) break; r = 1.7; }
    r *= SCENE_RD; const f = ctx.hand * 2 * Math.PI * u(3); x = r * det.cos(f); y = r * det.sin(f);
    z = evalDiscWarpZ(ctx, r, f) + (u(4) < 0.5 ? -1 : 1) * -det.log(u(5)) * PN_HEIGHT[kind] / kpc;
  }
  return { x, y, z, bulge, s };
}

function shellLight(ctx: GalaxyStructureContext, bulgeFraction: number, shell: ReturnType<typeof shellAt>) {
  const { kind, radiusPc } = shell, { x, y, z, bulge, s } = positionOf(ctx, bulgeFraction, shell);
  const off = normal(s, 30) * HA_SCATTER, ha = haLum(radiusPc, off), old = radiusPc / PN_MAX_PC;
  const n2 = ha * Math.min(2.5, (kind === 'bipolar' ? 1.1 : 0.45) * det.pow10(0.3 * normal(s, 32)));
  // source: ESTIMATE, central star red light
  const data = [x, y, z, radiusPc, 0, ha, n2, 8 * det.pow10(-1.3 * old + 0.3 * normal(s, 34))];
  // source: ESTIMATE, 0.3 dex excitation scatter
  return { data, bulge, rank: -det.log10(ha) - 0.3 * normal(s, 36) };
}

export function* planetaryLocation(ctx: GalaxyStructureContext, wanted: number): Generator<void, { at: [number, number, number]; radiusPc: number } | undefined> {
  const { count, seed, timeMyr, bulgeFraction } = population(ctx);
  for (let slot = 0; slot < count; slot++) {
    // source: census.ts, leave a hand available for intervening work
    if (!(slot % 4096)) yield;
    const shell = shellAt(seed + slot, timeMyr);
    if (shell.id !== wanted) continue;
    const { x, y, z } = positionOf(ctx, bulgeFraction, shell);
    return { at: [Math.fround(x), Math.fround(y), Math.fround(z)], radiusPc: Math.fround(shell.radiusPc) };
  }
}

export function planetaryNebulae(ctx: GalaxyStructureContext): PnPopulation {
  const { count, seed, timeMyr, bulgeFraction } = population(ctx);
  const data = new Float32Array(count * PN_FLOATS), ids = new Uint32Array(count), bulge = new Uint8Array(count), rank = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const shell = shellAt(seed + i, timeMyr), seen = shellLight(ctx, bulgeFraction, shell);
    ids[i] = shell.id;
    data.set(seen.data, i * PN_FLOATS);
    bulge[i] = Number(seen.bulge);
    rank[i] = seen.rank;
  }
  const order = Uint32Array.from({ length: count }, (_, i) => i).sort((a, b) => rank[a]! - rank[b]!);
  order.forEach((i, k) => { data[i * PN_FLOATS + 4] = o3Lum(PN_CUTOFF + pnlfMag((k + 0.5) / count)); });
  return { count, data, ids, bulge };
}
