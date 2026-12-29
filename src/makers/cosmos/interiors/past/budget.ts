import { escapedShare } from '../../../../universe/systems/air/escape';
import { balance, radiusOf } from '../../../../universe/systems/bodies';
import { AU, EARTH_KG, bodyOf, gravity, starsUnder, type Body, type StarSystem } from '../../../../universe/systems/record';
import { initialHelium, totalMass } from '../../../../universe/elements';
import { starBodyAtAge } from '../../../../universe/ages/stellar-track';
import { lifeOfSystem, type SystemChange } from '../../../../universe/ages/system';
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
  readonly gone?: SystemChange;
}

const GONE: readonly SystemChange['kind'][] = ['swallowed', 'thrown out', 'moon torn apart', 'moon let go'];

export function budgetOf({ system, body }: PastAsked): Budget | null {
  const host = body.kind === 'moon' && body.about ? bodyOf(system, body.about) : body;
  const orbit = host?.orbit;
  if (!orbit || !(orbit.a > 0) || !host.about) return null;
  const input = insideInputFromBody(system, body);
  const todayGyr = system.spec.age, metals = system.spec.metals;
  const suns = starsUnder(system, host.about!);
  const starLightW = (ageGyr: number) => suns.reduce((sum, star) => sum + starBodyAtAge(star, todayGyr, metals, ageGyr).luminositySuns, 0) * solarLuminosityW;
  const life = lifeOfSystem(system.spec);
  const starDiesGyr = Math.min(Infinity, ...life.changes.filter(c => c.kind === 'planetary nebula' || c.kind === 'supernova').map(c => c.ageGyr));
  const orbitAt = (ageGyr: number) => {
    if (ageGyr <= starDiesGyr) return orbit.a;
    const then = life.at(life.momentOf(ageGyr));
    return then.ok ? bodyOf(then.value.system, host.id)?.orbit?.a ?? orbit.a : orbit.a;
  };
  const lightWm2 = (ageGyr: number) => { const at = orbitAt(ageGyr); return starLightW(ageGyr) / (4 * Math.PI * at * at); };
  const gone = life.changes.find(c => c.body === body.id && GONE.includes(c.kind));
  const gravityMS2 = gravity(body);
  const airPaPerKg = gravityMS2 / (4 * Math.PI * body.radius * body.radius);
  const mix = body.mix;
  const surfaceWaterKg = !mix ? 0 : body.make === 'ice' ? mix.water * body.mass : totalMass(mix.layers.sea) * body.mass;
  // source: helium comes only with the gas of the disc (universe/systems/air/retain.ts), so what was lost of it tells of an envelope.
  const strippedGasKg = mix && mix.gas <= 0 ? mix.lostPerKg.He * body.mass / initialHelium : 0;
  const volatileCapPa = mix ? (mix.lostPerKg.C + mix.lostPerKg.N + mix.lostPerKg.O) * body.mass * airPaPerKg : 0;
  const massEarth = body.mass / EARTH_KG;
  const todayLightWm2 = lightWm2(todayGyr);
  const wasShare = strippedGasKg / (body.mass + strippedGasKg);
  const strippedShare = (ageGyr: number) => {
    if (!(strippedGasKg > 0)) return 1;
    // source: universe/systems/air/retain.ts, the envelope goes by the energy limited law at the width that it gives the world.
    const fluxEarth = todayLightWm2 / 1361, iron = input.ironShare, water = Math.min(input.waterShare, 1 - iron);
    const wideEarth = radiusOf(massEarth, iron, water, wasShare, fluxEarth, body.warmth, Math.max(ageGyr, 0.1));
    return Math.min(1, escapedShare(massEarth, wideEarth, fluxEarth, ageGyr) * body.mass / strippedGasKg);
  };
  const bareK = (ageGyr: number, albedo: number) => balance(starLightW(ageGyr) / solarLuminosityW, orbitAt(ageGyr) / AU, albedo, orbit.e);
  return {
    system, body, input, orbitM: orbit.a, eccentricity: orbit.e, todayGyr, todayLightWm2, gravityMS2, airPaPerKg,
    surfaceWaterKg, strippedGasKg, volatileCapPa, lightWm2, starLightW, strippedShare, bareK, gone,
  };
}
