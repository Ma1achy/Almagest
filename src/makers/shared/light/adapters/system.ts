import { isSmallBody } from '../../../cosmos/small-bodies/population';
import { magnitude, sub } from '../../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault } from '../../../../universe/address/faces';
import { gravity, ownSeed, stars, type Body, type StarSystem } from '../../../../universe/systems/record';
import type { Gases } from '../../../../universe/systems/air/sea';
import type { GroundMean } from '../../../land/planet-sites/living/gives';
import type { Hole } from '../../../cosmos/discs/gives';
import type { AirWindowsRecord, HoleJetRecord, PhysicalLightRecord, Vec3 } from '../records';
import { worldEmitter } from './emit';

export function airColumn(address: string, body: Body, gases: Gases, heightM: number, areaM2: number): AirWindowsRecord {
  return {
    kind: 'air-windows', address, areaM2, surfacePressurePa: body.air, observerAltitudeM: heightM,
    gravityMS2: gravity(body), temperatureK: body.warmth, gases, wetSurface: body.make === 'sea',
  };
}

export const isHole = (body: Body) => body.make === 'hole' || body.gone?.kind === 'black hole';

export function holeLight(address: string, seed: number, hole: Hole): HoleJetRecord {
  return {
    kind: 'holes-and-jets', address, seed, massSun: hole.massSun, eddington: hole.eddington,
    spin: hole.spin, jetAxis: hole.axis, jetPowerW: hole.jetPowerW, dustyTorusCover: hole.torusCover,
  };
}

export function bodyLight(address: string, body: Body, system: StarSystem, ageGyr: number,
  positions: ReadonlyMap<string, Vec3>, hole?: Hole, ground?: GroundMean): Result<PhysicalLightRecord, AnswerFault> {
  const seed = ownSeed(system, body);
  if (isHole(body)) {
    if (!hole) return failed({ kind: 'part-not-in-yet', what: 'accretion and jets at ' + address });
    return succeeded(holeLight(address, seed, hole));
  }
  const common = { address, seed, ageGyr, massKg: body.mass, radiusM: body.radius, rotationDayS: Math.abs(body.day) };
  const remnantKind = body.gone?.kind ?? body.compact?.kind;
  if (remnantKind === 'neutron star' || remnantKind === 'white dwarf') {
    return succeeded({
      ...common, kind: 'dead-stars', remnantKind, ageGyr: body.gone?.since ?? ageGyr,
      temperatureK: body.temperature, magneticFieldG: body.compact?.field, novaShellYears: body.shell?.years,
      accretingKgS: system.bodies.find(b => b.feeds?.to === body.id)?.feeds?.rate,
    });
  }
  if (body.kind === 'star' || body.make === 'star') {
    return succeeded({ ...common, kind: 'stars-and-corona', temperatureK: body.temperature, metalsDex: system.spec.metals });
  }
  const here = positions.get(body.id);
  const suns = stars(system).filter(sun => !isHole(sun));
  const primary = suns[0];
  if (!here || !primary || body.make === 'hole') return failed({ kind: 'part-not-in-yet', what: 'illumination of ' + address });
  const illuminants = [];
  for (const sun of suns) {
    const at = positions.get(sun.id);
    if (!at) return failed({ kind: 'nothing-there', what: sun.name, address });
    illuminants.push({ starRadiusM: sun.radius, starTemperatureK: sun.temperature, starDistanceM: magnitude(sub(here, at)) });
  }
  return succeeded(worldEmitter({
    ...common, worldMake: body.make, size: isSmallBody(body) ? 'small' : body.kind === 'dwarf' ? 'dwarf' : undefined, waterShare: body.mix?.water, warmthK: body.warmth, pressurePa: body.air,
    ...illuminants[0]!, otherSuns: illuminants.slice(1), starAgeGyr: ageGyr, tidalHeatWm2: body.tide, gases: body.mix?.gases, ground,
  }));
}
