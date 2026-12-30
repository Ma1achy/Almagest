import { len, sub } from '../../../core/math/vec';
import { blackBodySurfaceWatts, type SpectralBand } from '../../../core/physics/light/spectrum/bands';
import { exitanceWm2, irradianceWm2 } from '../../../core/physics/light/stellar';
import { failed, succeeded, type Result } from '../../../core/result';
import { places } from '../../../universe/systems/orbits/orbit';
import { luminosity, stars, type StarSystem } from '../../../universe/systems/record';
import type { SpaceWorkFault } from './faults';
import type { SystemSpaceWorks } from './levels';
import type { Kelvin, Metres, Watts } from './units';

export interface SwarmThermalSource {
  readonly address: string;
  readonly radiusM: Metres;
  readonly temperatureK: Kelvin;
  readonly powerW: Watts;
  readonly radiatingAreaM2: number;
}

export interface WorkedStarLight {
  readonly starId: string;
  readonly temperatureK: Kelvin;
  readonly naturalLuminosityW: Watts;
  readonly transmittedLuminosityW: Watts;
  readonly thermal: readonly SwarmThermalSource[];
}

export interface WorkedWorldLight {
  readonly bodyId: string;
  readonly starId: string;
  readonly directSunlightFactor: number;
}

export interface WorksLight {
  readonly stars: readonly WorkedStarLight[];
  readonly worlds: readonly WorkedWorldLight[];
  directShare(starId: string, bodyId?: string): number;
}

export function worksLight(system: StarSystem, works: SystemSpaceWorks): WorksLight {
  const sinks = new Map<string, string>();
  for (const { record } of works.greatWorks) {
    if (record.kind === 'stellar-swarm') sinks.set(record.id, record.hostBodyId);
  }
  const lights = stars(system);
  const primary = lights[0];
  const reading = {
    stars: lights.map(star => {
      const naturalLuminosityW = luminosity(star);
      const shells = works.swarmShells.filter(shell => sinks.get(shell.swarmId) === star.id && shell.activeHeatOutW > 0);
      const collectedW = shells.reduce((sum, shell) => sum + shell.activeHeatOutW, 0);
      const interceptedW = Math.min(naturalLuminosityW, collectedW), share = collectedW > 0 ? interceptedW / collectedW : 0;
      return {
        starId: star.id, temperatureK: star.temperature, naturalLuminosityW,
        transmittedLuminosityW: naturalLuminosityW - interceptedW,
        thermal: shells.map(shell => {
          const powerW = shell.activeHeatOutW * share;
          return {
            address: shell.addressPrefix, radiusM: shell.radiusM, temperatureK: shell.temperatureK, powerW,
            radiatingAreaM2: powerW / exitanceWm2(shell.temperatureK),
          };
        }),
      };
    }),
    worlds: primary ? works.greatWorks.flatMap(({ record, state }) => {
      if (record.lightChange === undefined || state.builtShare === 0) return [];
      return [{ bodyId: record.hostBodyId, starId: primary.id, directSunlightFactor: 1 + record.lightChange * state.builtShare * state.intactShare }];
    }) : [],
  };
  return { ...reading, directShare(starId, bodyId) {
    const star = reading.stars.find(source => source.starId === starId);
    const transmitted = star && star.naturalLuminosityW > 0 ? star.transmittedLuminosityW / star.naturalLuminosityW : 1;
    return reading.worlds.reduce((share, world) => world.bodyId === bodyId && world.starId === starId
      ? share * world.directSunlightFactor : share, transmitted);
  } };
}

export interface SwarmObservation {
  readonly naturalStarlightWm2: number;
  readonly transmittedStarlightWm2: number;
  readonly interceptedStarlightWm2: number;
  readonly thermalWm2: number;
}

export function observeSwarm(star: WorkedStarLight, distanceM: Metres, band: SpectralBand): Result<SwarmObservation, SpaceWorkFault> {
  if (!(Number.isFinite(distanceM) && distanceM > 0)) return failed({ kind: 'invalid-parameter', name: 'distance in metres', value: distanceM });
  const flux = (temperatureK: Kelvin, powerW: Watts) => {
    if (!(powerW > 0 && temperatureK > 0)) return 0;
    const areaM2 = powerW / exitanceWm2(temperatureK);
    return irradianceWm2(blackBodySurfaceWatts(band, temperatureK, areaM2).watts, distanceM);
  };
  return succeeded({
    naturalStarlightWm2: flux(star.temperatureK, star.naturalLuminosityW),
    transmittedStarlightWm2: flux(star.temperatureK, star.transmittedLuminosityW),
    interceptedStarlightWm2: flux(star.temperatureK, star.naturalLuminosityW - star.transmittedLuminosityW),
    thermalWm2: star.thermal.reduce((sum, shell) => sum +
      irradianceWm2(blackBodySurfaceWatts(band, shell.temperatureK, shell.radiatingAreaM2).watts, distanceM), 0),
  });
}

export function directSunlightChangeWm2(system: StarSystem, works: SystemSpaceWorks, bodyId: string): number | undefined {
  const positions = places(system, works.moment), positionM = positions.get(bodyId);
  if (!positionM) return undefined;
  const light = worksLight(system, works);
  let deltaWm2 = 0;
  for (const star of light.stars) {
    const sourceM = positions.get(star.starId);
    if (!sourceM) continue;
    const distanceM = len(sub(positionM, sourceM));
    if (!(distanceM > 0)) continue;
    const factor = light.directShare(star.starId, bodyId);
    deltaWm2 += irradianceWm2(star.naturalLuminosityW * (factor - 1), distanceM);
  }
  return deltaWm2;
}
