import * as det from '../../../../core/math/det';
import { groundUnderCloudK, measuredGroundK, surfaceAt } from '../../../../universe/systems/air/planet';
import { bodyAlbedo } from '../../../../universe/systems/air/albedo';
import { radiusOf } from '../../../../universe/systems/bodies';
import { EARTH_KG, EARTH_M, STEFAN, type Make } from '../../../../universe/systems/record';
import { failed, succeeded, type Result } from '../../../../core/result';
import { escapedShare } from '../../../../universe/systems/air/escape';
import { YEAR_S } from '../../../../universe/time/clock';
import { seaStandsOpen } from '../../../../universe/systems/air/climate/open-sea';
import { solveInside } from '../face';
import { seaClimateOf } from '../heat';
import type { InsideBodyInput, InsideProfile } from '../records';
import type { Budget } from './budget';
import type { PastFault, Rates, SeaState, Space, Totals, WorldState } from './record';

export interface Reservoirs {
  readonly airPa: number;
  readonly waterKg: number;
  readonly gasShare: number;
  readonly massKg: number;
}

export function reservoirsAt(budget: Budget, totals: Totals, today: Totals, ageGyr: number): Reservoirs {
  const { body, input } = budget;
  const outgassed = today.magmaKm3 > 0 ? 0.5 + 0.5 * totals.magmaKm3 / today.magmaKm3 : 1;
  const bounded = body.air > 0 && today.airLostPa > budget.volatileCapPa ? budget.volatileCapPa / today.airLostPa : 1;
  const airPool = body.air > 0 ? body.air + bounded * today.airLostPa : Math.min(today.airLostPa, budget.volatileCapPa);
  const airPa = input.gasShare > 0 ? body.air : Math.max(0, airPool * outgassed - bounded * totals.airLostPa);
  const waterPool = budget.surfaceWaterKg + today.waterLostKg;
  const waterKg = Math.max(0, waterPool * outgassed - totals.waterLostKg);
  const stripped = budget.strippedGasKg * (1 - budget.strippedShare(ageGyr));
  const extraGasKg = input.gasShare > 0 ? today.gasLostKg - totals.gasLostKg : stripped;
  const massKg = body.mass + extraGasKg;
  const gasShare = Math.min(0.98, Math.max(0, (input.gasShare * body.mass + extraGasKg) / massKg));
  return { airPa, waterKg, gasShare: gasShare < 1e-5 ? 0 : gasShare, massKg };
}

export interface Solved {
  readonly state: WorldState;
  readonly rates: Rates;
}

export function solveState(budget: Budget, held: Reservoirs, totals: Totals, space: Space | null, ageGyr: number): Result<Solved, PastFault> {
  const { body, input } = budget;
  const atRecord = ageGyr === budget.todayGyr;
  const cold = body.make === 'ice';
  const airy = held.gasShare > 0;
  const bareK = budget.bareK(ageGyr, 0);
  const make: Make = atRecord ? body.make : held.gasShare > 0.3 ? 'giant' : airy ? 'neptune' : surfaceAt(held.airPa, held.waterKg > 0 ? input.waterShare : 0, bareK, cold);
  // source: OURS, a measured share of light sent back goes with the law's as the air grows thicker or thinner
  const measuredAlbedo = make === body.make && body.bondAlbedo !== undefined ? Math.min(.95, body.bondAlbedo * bodyAlbedo(make, held.airPa) / bodyAlbedo(body.make, body.air)) : undefined;
  const albedoK = budget.bareK(ageGyr, measuredAlbedo ?? bodyAlbedo(make, held.airPa));
  const todayK = budget.bareK(budget.todayGyr, body.bondAlbedo ?? bodyAlbedo(body.make, body.air));
  const tide = (body.tide ?? 0) / STEFAN;
  const sunlit = Math.max(0, det.whole(body.warmth, 4) - tide) * det.whole(albedoK / todayK, 4);
  const warmthK = atRecord ? body.warmth : det.pow(sunlit + tide, 0.25);
  const lightWm2 = budget.lightWm2(ageGyr);
  const radiusM = !atRecord && (input.gasShare > 0 || airy)
    ? body.radius * radiusAlong(budget, held, lightWm2, warmthK, ageGyr)
    : body.radius;
  const waterShare = Math.min(1 - input.ironShare, Math.max(0, input.waterShare + (held.waterKg - budget.surfaceWaterKg) / held.massKg));
  const asked: InsideBodyInput = {
    ...input, massKg: held.massKg, radiusM, ageGyr, gasShare: held.gasShare,
    surfaceWarmthK: Math.max(3, measuredGroundK(body, make, warmthK, held.airPa) ?? (make === 'cloud' ? groundUnderCloudK(warmthK, held.airPa) : warmthK)), surfacePressurePa: held.airPa, insolationWm2: lightWm2,
    waterShare,
  };
  const solved = solveInside(atRecord ? input : asked);
  if (!solved.ok) return failed({ kind: 'no-inside', why: solved.error.kind });
  return succeeded(stateOf(budget, held, solved.value, space, { make, warmthK, lightWm2, radiusM, asked: atRecord ? input : asked }, totals, ageGyr));
}

function radiusAlong(budget: Budget, held: Reservoirs, lightWm2: number, warmthK: number, ageGyr: number) {
  const { body, input } = budget;
  const iron = input.ironShare, water = Math.min(input.waterShare, 1 - iron);
  const then = radiusOf(held.massKg / EARTH_KG, iron, water, held.gasShare, lightWm2 / 1361, warmthK, ageGyr);
  const now = radiusOf(body.mass / EARTH_KG, iron, water, input.gasShare, budget.todayLightWm2 / 1361, body.warmth, budget.todayGyr);
  return then / now;
}

function seaOf(make: Make, waterKg: number, asked: InsideBodyInput): SeaState {
  if (!(waterKg > 0) || make === 'giant' || make === 'neptune') return 'none';
  if (make === 'sea' && seaStandsOpen(seaClimateOf(asked))) return 'liquid';
  return asked.surfaceWarmthK < 273.15 ? 'ice' : 'vapour';
}

interface Surface { readonly make: Make; readonly warmthK: number; readonly lightWm2: number; readonly radiusM: number; readonly asked: InsideBodyInput }

// source: the energy-limited loss of universe/systems/air/escape.ts, as a rate by a small step in age.
function energyLimitedKgS(massKg: number, radiusM: number, lightWm2: number, ageGyr: number) {
  const stepGyr = 1e-3 * Math.max(ageGyr, 0.01);
  const share = (age: number) => escapedShare(massKg / EARTH_KG, radiusM / EARTH_M, lightWm2 / 1361, age);
  return (share(ageGyr + stepGyr) - share(ageGyr)) * massKg / (stepGyr * 1e9 * YEAR_S);
}

function secondaryKgS(space: Space | null, radiusM: number) {
  if (!space) return 0;
  const wider = radiusM / space.radiusM;
  return space.xuvLossKgS * wider * wider * wider + space.windLossKgS;
}

function stateOf(budget: Budget, held: Reservoirs, profile: InsideProfile, space: Space | null, surface: Surface, totals: Totals, ageGyr: number): Solved {
  const { make, warmthK, lightWm2, radiusM, asked } = surface;
  const sea = seaOf(make, held.waterKg, asked);
  const enveloped = held.gasShare > 0;
  const strippable = enveloped || sea === 'vapour';
  const boiledKgS = strippable ? energyLimitedKgS(held.massKg, radiusM, lightWm2, ageGyr) : 0;
  const zone = (name: string) => profile.zones.find(z => z.name === name);
  const crust = zone('Crust');
  const inner = zone('Inner core');
  const core = zone('Outer core') ?? zone('Liquid core') ?? inner;
  const ice = zone('Ice shell');
  const state: WorldState = {
    ageGyr, moment: 0n, surface: make, lightWm2, warmthK, airPa: held.airPa, airLostPa: totals.airLostPa,
    sea, waterKg: held.waterKg, seaDepthM: held.waterKg / (1000 * 4 * Math.PI * radiusM * radiusM),
    gasShare: held.gasShare, radiusM, heatWm2: profile.heat.surfaceFluxWm2, tectonics: profile.heat.tectonicRegime,
    plateSpeedMmYr: profile.heat.plateSpeedMmYr, magmaKm3Yr: profile.heat.volcanicFluxKm3Yr,
    crustM: crust ? crust.outerRadiusM - crust.innerRadiusM : 0,
    coreRadiusM: core ? core.outerRadiusM : 0,
    innerCoreM: inner ? inner.outerRadiusM : 0,
    iceShellM: ice ? ice.outerRadiusM - ice.innerRadiusM : 0,
    dynamo: profile.dynamo.active,
    fieldT: space?.fieldT ?? 0, shield: space?.shield ?? 'not-formed',
  };
  const airKgS = enveloped || !(budget.body.air > 0) ? 0 : sea === 'vapour' ? boiledKgS * 0.5 : secondaryKgS(space, radiusM);
  return {
    state,
    rates: {
      magmaKm3Yr: state.magmaKm3Yr, airPaPerS: airKgS * budget.airPaPerKg,
      waterKgS: sea === 'vapour' ? boiledKgS * 0.5 : 0, gasKgS: enveloped ? boiledKgS : 0,
    },
  };
}
