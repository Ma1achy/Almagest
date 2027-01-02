import { draw } from '../../../../core/random/chain';
import { rotateZ } from '../../../../core/physics/dynamics/harmonics';
import { airglowOf, visibleGlowR } from '../../../cosmos/aurora/airglow';
import type { AuroralOval } from '../../../cosmos/magnetism/records';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { HappeningLaw } from '../record';
import { hourlyLaw } from './hourly';
import { HOUR, hourStart, type PlaceHours } from './place-hours';
import { seconds } from '../../../../universe/time/clock';

export interface AuroraWorld {
  readonly seed: number;
  readonly radiusM: number;
  readonly oval: AuroralOval;
  readonly fieldTurnRad: number;
  readonly starShare: number;
}

const DEG = 180 / Math.PI, DARK_DEG = -6, CLEAR = 0.8;

// source: an oval at height h is seen over the horizon from up to acos(R / (R + h)) of arc away.
export const seenAcrossDeg = (radiusM: number, heightKm: number): number => Math.acos(radiusM / (radiusM + 1e3 * heightKm)) * DEG;

export function ovalAwayDeg(world: AuroraWorld, direction: Vector3): number | undefined {
  const { oval } = world;
  if (!oval.present) return undefined;
  if (oval.kind === 'crustal-patches') {
    return Math.min(...oval.crustalPatches.map(p => {
      const cos = direction[0] * p.centerDir[0] + direction[1] * p.centerDir[1] + direction[2] * p.centerDir[2];
      return Math.max(0, (Math.acos(Math.min(1, Math.max(-1, cos))) - p.angularRadiusRad) * DEG);
    }));
  }
  const axis = rotateZ(oval.magneticAxis, -world.fieldTurnRad);
  const along = Math.abs(direction[0] * axis[0] + direction[1] * axis[1] + direction[2] * axis[2]);
  const colatitude = Math.acos(Math.min(1, along)) * DEG;
  return Math.max(0, oval.polewardColatitudeDeg - colatitude, colatitude - oval.equatorwardColatitudeDeg);
}

const dark = (place: PlaceHours, hour: number) => {
  const sample = place.at(hour)?.sample;
  return sample && sample.solarElevationDeg < DARK_DEG && sample.sky.cloudCoverLow < CLEAR ? sample : undefined;
};

export function auroraLaws(address: string, world: AuroraWorld, placeFor: Parameters<typeof hourlyLaw>[1]): HappeningLaw[] {
  const reach = seenAcrossDeg(world.radiusM, world.oval.peakAltitudeKm);
  const laws = [hourlyLaw(address, placeFor, {
    kind: 'airglow',
    label: 'Airglow',
    unit: 'rayleighs',
    showing(place, hour) {
      if (!dark(place, hour)) return undefined;
      const glows = airglowOf(world.oval.airSpecies, world.starShare);
      return { strength: visibleGlowR(glows), why: `the air gives back the day's sunlight as ${glows[0]!.name}` };
    },
  })];
  if (!world.oval.present) return laws;
  return [...laws, hourlyLaw(address, placeFor, {
    kind: 'aurora',
    label: 'Aurora',
    unit: 'mW/m²',
    showing(place, hour) {
      if (!dark(place, hour)) return undefined;
      const away = ovalAwayDeg(world, place.direction);
      if (away === undefined || away > reach) return undefined;
      const storm = Math.floor(seconds(hourStart(hour)) / Math.max(world.oval.substormPeriodS, seconds(HOUR)));
      const stirred = draw(world.seed, 'happenings.size', storm);
      const flux = world.oval.energyFluxMwM2 * (0.3 + 1.4 * stirred) * (1 - 0.6 * away / reach);
      return flux < 0.3 ? undefined : {
        strength: flux,
        label: away > 0 ? 'Aurora low on the horizon' : 'Aurora overhead',
        why: `electrons of some ${world.oval.electronEnergyKeV.toFixed(1)} keV stream down along the field into ${world.oval.airSpecies}`,
      };
    },
  })];
}
