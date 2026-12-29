import { escapedShare } from '../../../../universe/systems/air/escape';
import { balance } from '../../../../universe/systems/bodies';
import { AU, EARTH_KG, EARTH_M, bodyOf, gravity, starsUnder, type Body, type StarSystem } from '../../../../universe/systems/record';
import { totalMass } from '../../../../universe/elements';
import { starBodyAtAge } from '../../../../universe/ages/stellar-track';
import { solarLuminosityW } from '../../../../core/physics/constants';
import { insideInputFromBody } from '../face';
import type { InsideBodyInput } from '../records';
import type { PastAsked } from './record';

export interface Budget {
  readonly system: StarSystem;
  readonly body: Body;
  readonly input: InsideBodyInput;
  readonly orbitM: number;
  readonly eccentricity: number;
  readonly todayGyr: number;
  readonly todayLightWm2: number;
  readonly gravityMS2: number;
  readonly airPaPerKg: number;
  readonly surfaceWaterKg: number;
  readonly strippedGasKg: number;
  readonly volatileCapPa: number;
  lightWm2(ageGyr: number): number;
  starLightW(ageGyr: number): number;
  strippedShare(ageGyr: number): number;
  bareK(ageGyr: number, albedo: number): number;
}

export function budgetOf({ system, body }: PastAsked): Budget | null {
  const host = body.kind === 'moon' && body.about ? bodyOf(system, body.about) : body;
  const orbit = host?.orbit;
  if (!orbit || !(orbit.a > 0) || !host.about) return null;
  const input = insideInputFromBody(system, body);
  const todayGyr = system.spec.age, metals = system.spec.metals;
  const suns = starsUnder(system, host.about!);
  const starLightW = (ageGyr: number) => suns.reduce((sum, star) => sum + starBodyAtAge(star, todayGyr, metals, ageGyr).luminositySuns, 0) * solarLuminosityW;
  const areaM2 = 4 * Math.PI * orbit.a * orbit.a;
  const lightWm2 = (ageGyr: number) => starLightW(ageGyr) / areaM2;
  const gravityMS2 = gravity(body);
  const airPaPerKg = gravityMS2 / (4 * Math.PI * body.radius * body.radius);
  const mix = body.mix;
  const surfaceWaterKg = !mix ? 0 : body.make === 'ice' ? mix.water * body.mass : totalMass(mix.layers.sea) * body.mass;
  const strippedGasKg = mix && mix.gas <= 0 ? (mix.lostPerKg.H + mix.lostPerKg.He) * body.mass : 0;
  const volatileCapPa = mix ? (mix.lostPerKg.C + mix.lostPerKg.N + mix.lostPerKg.O) * body.mass * airPaPerKg : 0;
  const massEarth = body.mass / EARTH_KG, radiusEarth = body.radius / EARTH_M;
  const todayLightWm2 = lightWm2(todayGyr);
  const escapeByToday = escapedShare(massEarth, radiusEarth, todayLightWm2 / 1361, todayGyr);
  const strippedShare = (ageGyr: number) => escapeByToday > 0
    ? Math.min(1, escapedShare(massEarth, radiusEarth, todayLightWm2 / 1361, ageGyr) / escapeByToday) : 1;
  const bareK = (ageGyr: number, albedo: number) => balance(starLightW(ageGyr) / solarLuminosityW, orbit.a / AU, albedo, orbit.e);
  return {
    system, body, input, orbitM: orbit.a, eccentricity: orbit.e, todayGyr, todayLightWm2, gravityMS2, airPaPerKg,
    surfaceWaterKg, strippedGasKg, volatileCapPa, lightWm2, starLightW, strippedShare, bareK,
  };
}
