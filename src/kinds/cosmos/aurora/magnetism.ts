import type { Vector3 } from '../../../core/physics/light/sunlight';
import { fieldSystemContextOf, solveBodyEnvironment, windInContext, type BodyEnvironment, type Magnet } from '../../../makers/cosmos/magnetism/face';
import type { OwnGlobe } from '../../../makers/cosmos/aurora/curtains';
import type { Moment } from '../../../universe/time/clock';

function worldEnvironment({ system, body }: Magnet, moment: Moment) {
  const solved = solveBodyEnvironment(system, body.id, moment);
  return solved.ok && solved.value.kind === 'world' ? solved.value : null;
}

export function fieldOf(world: Magnet, moment: Moment = 0n) {
  const field = worldEnvironment(world, moment)?.field;
  return field ? { g: [...field.gaussG], h: [...field.gaussH], surfaceT: field.surfaceEquatorialDipoleT } : null;
}

export function windAt({ system, body }: Magnet, moment: Moment = 0n) {
  const wind = windInContext(fieldSystemContextOf(system, body, moment), moment);
  return { speedKmS: wind.speedKmS, densityCm3: wind.protonDensityCm3, fieldNt: wind.fieldMagnitudeNt, pressurePa: wind.dynamicPressurePa };
}

export function ovalOf(world: Magnet, star: Vector3, moment: Moment = 0n): OwnGlobe | null {
  const environment = worldEnvironment(world, moment);
  return environment ? ovalFromEnvironment(environment, star) : null;
}

export function ovalFromEnvironment(environment: BodyEnvironment, star: Vector3): OwnGlobe | null {
  if (environment.kind !== 'world' || environment.oval.kind !== 'global-oval') return null;
  const { field, oval } = environment;
  const hydrogen = oval.airSpecies === 'hydrogen';
  return {
    which: 5, radiusKm: field.radiusM / 1e3, star, cam: [0, 0, 0], look: [0, 0, 0], fov: 0,
    sends: oval.airSpecies, z: oval.altitudeRangeKm, peak: oval.peakAltitudeKm, back: 0.3, thick: 0.14,
    own: {
      g: [...field.gaussG], h: [...field.gaussH], seed: field.seed % 1000,
      colat: oval.centerColatitudeDeg, width: oval.widthDeg, flux: oval.energyFluxMwM2,
      energy: oval.electronEnergyKeV, stormS: oval.substormPeriodS,
      noon: hydrogen ? 0.5 : 0.12, broad: hydrogen ? 1.7 : 1,
    },
  };
}
