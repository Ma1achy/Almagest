import { BoundedMap } from '../../core/memory/cache';
import { cosmologyOf, defaultCosmology, type CosmicNumbers } from '../../core/physics/cosmology';
import * as det from '../../core/math/det';
import { FURTHEST_GYR } from '../time/limit';

export type Cosmology = ReturnType<typeof defaultCosmology>;

const made = new BoundedMap<string, Cosmology>(8), seen = new WeakMap<CosmicNumbers, Cosmology>();
export function cosmologyOfCauses(causes?: { readonly cosmology?: CosmicNumbers }): Cosmology {
  const numbers = causes?.cosmology;
  if (!numbers) return defaultCosmology();
  let law = seen.get(numbers);
  if (!law) seen.set(numbers, law = made.getOrMake(JSON.stringify(numbers), () => cosmologyOf(numbers)));
  return law;
}

export const FALLS = 64, TOP = det.log(21), DX = TOP / FALLS, LATE = 10;
export const TO_TODAY = LATE + (FALLS - LATE) / 2, AFTER = 96;
export const STEPS = TO_TODAY + AFTER;
// source: PRIOR, the published growth law read on past today: it comes to a halt by itself at 1.11 z = -1, some 50 Gyr after the start, as haloes do in simulations of the far future (Busha and others 2005).
const HALT = -1 / 1.11;
export const quicker = (z: number) => z > HALT ? 1 + 1.11 * z : 0;
// Mean growth of Fakhouri, Ma & Boylan-Kolchin (2010) has a closed form:
// (M/1e12)^-0.1 is linear in 1.11 z - 0.11 ln(1+z), because the expansion rate cancels.
export const reach = (z: number) => { const x = z > HALT ? z : HALT; return 1.11 * x - 0.11 * det.log1p(x); };
// source: PRIOR, laws fitted against redshift are held at today's value after today.
export const held = (z: number) => z < -1e-9 ? 0 : z;
/** Ordered turning against random motion of the gas. Random motion with age: Uebler et al. (2019), molecular. */
export function gasSpread(z: number) { return 10.9 + 11 * Math.min(held(z), 5); }

/** The steps of cosmic time on which a galaxy grows, under one cosmology. */
export function ladderFor(cosmos: Cosmology) {
  const FZ = Float64Array.from({ length: FALLS + 1 }, (_, k) => det.expm1(TOP - k * DX)), FT = FZ.map(cosmos.ageGyr);
  const FM = Float64Array.from({ length: FALLS }, (_, k) => cosmos.redshiftAtAgeGyr((FT[k]! + FT[k + 1]!) / 2));
  const TODAY_GYR = FT[FALLS]!, AFTER_GYR = (FURTHEST_GYR - TODAY_GYR) / AFTER;
  const Z = Float64Array.from({ length: STEPS + 1 }, (_, k) => k > TO_TODAY ? cosmos.redshiftAtAgeGyr(TODAY_GYR + (k - TO_TODAY) * AFTER_GYR) : FZ[k <= TO_TODAY - LATE ? 2 * k : k + FALLS - TO_TODAY]!);
  const T = Z.map(cosmos.ageGyr);
  const TM = Float64Array.from({ length: STEPS }, (_, k) => (T[k]! + T[k + 1]!) / 2), ZM = TM.map(cosmos.redshiftAtAgeGyr);
  const lnR1 = (z: number) => det.log(cosmos.r200Kpc(1, z)), lnV1 = (z: number) => det.log(cosmos.v200KmS(1, z));
  let paceZ = NaN, paceV = 0;
  return {
    cosmos, FZ, FT, FM, TODAY_GYR, AFTER_GYR, Z, T, TM, ZM, lnR1, lnV1,
    PULL: 46.1e-12 * cosmos.hubbleGyr * 1e9 * 0.1,
    pace: (z: number) => z === paceZ ? paceV : (paceV = quicker(paceZ = z) * cosmos.expansion(z)),
    REACH_MID: ZM.map(reach), REACH_END: Z.map(reach), PACE_MID: ZM.map(z => quicker(z) * cosmos.expansion(z)), LN1Z: ZM.map(det.log1p),
    LNR1: ZM.map(lnR1), LNV1: ZM.map(lnV1), LNTURB: ZM.map(z => det.log(1.2 / (5 * gasSpread(z)))),
    FEND: FZ.map(reach), FMID: FM.map(reach), HUB: FM.map(cosmos.expansion),
    GROW: Float64Array.from({ length: FALLS }, (_, k) => det.pow(1 + FM[k]!, 0.0993) * (FZ[k]! - FZ[k + 1]!)),
  };
}
export type Ladder = ReturnType<typeof ladderFor>;

const ladders = new WeakMap<Cosmology, Ladder>();
export function ladderOf(causes?: { readonly cosmology?: CosmicNumbers }): Ladder {
  const law = cosmologyOfCauses(causes);
  let ladder = ladders.get(law);
  if (!ladder) ladders.set(law, ladder = ladderFor(law));
  return ladder;
}
