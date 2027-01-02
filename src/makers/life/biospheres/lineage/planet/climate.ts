import * as det from '../../../../../core/math/det';
import { clamp, sat } from '../../../../land/terrain/noise';
import type { LineageWorld, WorldChange } from './setting';

export interface Climate {
  readonly ageGyr: number;
  readonly fluxEarth: number;
  readonly meanK: number;
  readonly iceShare: number;
  readonly seaShare: number;
  readonly seaLevelM: number;
}

// source: black body at 1 AU with no albedo, 278.6 K (the Earth's 255 K at albedo 0.3)
const AT_ONE_K = 278.6;
// source: North 1975, energy balance of zones, temperature goes as -30 K times the second Legendre polynomial of the sine of latitude
export const POLE_K = 30;
// source: Walker, Hays & Kasting 1981, weathering takes back part of a change of warmth; the share is PRIOR
const HELD = 0.5;
const ICE_BELOW_K = 263;
// source: Lambeck and others 2014, the sea stood some 125 m lower with some 8 % more of the world under ice
const SEA_PER_ICE_M = 1500;
// source: PRIOR, mean depth of sea that one share of the world's surface stands for
const SEA_PER_SHARE_M = 4000;

const latest = <K extends WorldChange['kind']>(world: LineageWorld, kind: K, ageGyr: number) =>
  world.changes.filter((c): c is Extract<WorldChange, { kind: K }> => c.kind === kind && c.sinceGyr <= ageGyr)
    .sort((a, b) => a.sinceGyr - b.sinceGyr).at(-1);

const teqK = (flux: number, albedo: number) => AT_ONE_K * det.pow(Math.max(0, flux * (1 - albedo)), 0.25);
const iceOf = (meanK: number) => 1 - Math.sqrt(sat((meanK + POLE_K / 2 - ICE_BELOW_K) / (1.5 * POLE_K)));

function warmth(world: LineageWorld, ageGyr: number) {
  const flux = world.fluxEarth * world.luminosity(ageGyr) / world.luminosity(world.ageGyr) * (latest(world, 'light', ageGyr)?.factor ?? 1);
  const greenhouse = latest(world, 'air', ageGyr)?.greenhouseK ?? world.greenhouseK;
  const teq = teqK(flux, world.albedo), today = teqK(world.fluxEarth, world.albedo);
  return { flux, meanK: teq + greenhouse - HELD * clamp(teq - today, -40, 40) };
}

export function climateAt(world: LineageWorld, ageGyr: number): Climate {
  const { flux, meanK } = warmth(world, ageGyr), iceShare = iceOf(meanK);
  const nowIce = iceOf(warmth({ ...world, changes: [] }, world.ageGyr).meanK);
  const seaShare = latest(world, 'water', ageGyr)?.seaShare ?? world.seaShare;
  return { ageGyr, fluxEarth: flux, meanK, iceShare, seaShare, seaLevelM: -SEA_PER_ICE_M * (iceShare - nowIce) + SEA_PER_SHARE_M * (seaShare - world.seaShare) };
}
