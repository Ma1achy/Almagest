import { steps, type Moment } from '../../../../../universe/time/clock';
import { giantVortexCenterAt } from '../../giant/index';
import type { GiantRecord, WeatherWorld } from '../../records';
import { stormName, type StormRecord } from './storm-record';

export function giantVortexRecordsAt(giant: GiantRecord, world: WeatherWorld, moment: Moment): StormRecord[] {
  return giant.vortices.map((vortex, index) => {
    const centerDir = giantVortexCenterAt(vortex, moment);
    const cosLat = Math.cos(vortex.latDeg * (Math.PI / 180));
    const driftEastMS = (vortex.driftDegPerDay * (Math.PI / 180) * world.radiusM * cosLat) / 86400;
    const hemi: 1 | -1 = vortex.latDeg >= 0 ? 1 : -1;
    return {
      id: `giant:${index}`,
      name: stormName(world.seed, 'giant-vortex', index, 0n),
      kind: 'giant-vortex',
      slot: index,
      windowNumber: 0n,
      birthMoment: moment - steps(365 * 86400),
      deathMoment: moment + steps(365 * 86400),
      ageShare: 0.5,
      centerDir,
      radiusM: vortex.radiusM,
      peakWindMS: vortex.peakSpeedMS,
      centralPressureAnomalyPa: (vortex.anticyclonic ? 1 : -1) * 1400 * (vortex.peakSpeedMS / 100),
      hemisphereSign: hemi,
      steeringEastMS: driftEastMS,
      steeringNorthMS: 0,
      frontStrength: 0,
      strength: 1,
    };
  });
}
