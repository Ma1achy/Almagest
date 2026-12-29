import { texelM } from '../../../core/math/geometry/cube';
import { succeeded } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { surfaceFault } from '../../../engine/simulate/matter/surface/fault';
import { standingWater } from '../../../makers/shared/particles/cover';
import type { Field, Sample } from '../../../search/field';
import { gravity } from '../../../universe/systems/record';
import { overhead } from '../../../engine/render/volume/clouds/shadow';
import { cloudAt, overSurface } from './probe';

const common = {
  family: 'physics', shape: 'globe', scale: 'planet', range: 'sample', colour: 'linear', state: 'used',
  finest: 'ground cell', cost: 'one weather column', source: 'Dated weather and surface at the requested footprint',
} as const;

export const cloudFields: Field[] = [{
  ...common, id: 'planet.cloudDepth', name: 'Cloud optical depth', unit: '1', reads: ['clouds'], faces: ['clouds'],
  async from(asked, take) {
    const field = await atPlace(take, 'clouds', asked);
    if (!field.ok) return field;
    const sample: Sample = ({ point, body }) => {
      const world = body();
      if (!world || !point.dir) return;
      const cellM = texelM(world.radius, point.groundLevel ?? 0);
      const sky = field.value.column({ direction: point.dir, cellM });
      if (!sky.ok) return surfaceFault(sky.error);
      const path = overhead(sky.value, 0, sky.value.up, 0);
      return path.ok ? path.value.opticalDepth : surfaceFault(path.error);
    };
    return succeeded(sample);
  },
}, {
  ...common, id: 'planet.weatherFog', name: 'Fog depth', unit: 'm', reads: ['weather'], faces: ['weather'],
  async from(asked, take) {
    const air = await atPlace(take, 'weather', asked);
    if (!air.ok) return air;
    const sample: Sample = ({ point, body }) => {
      const world = body();
      if (!world || !point.dir) return;
      const reading = air.value.at({ direction: point.dir, heightM: 0, cellM: texelM(world.radius, point.groundLevel ?? 0) }, 'sustained');
      return reading.ok ? reading.value.sky.fog.depthM : surfaceFault(reading.error);
    };
    return succeeded(sample);
  },
}, ...(['poolDepthM', 'floodOffsetM'] as const).map((key): Field => ({
  ...common, id: key === 'poolDepthM' ? 'planet.poolDepth' : 'planet.floodOffset',
  name: key === 'poolDepthM' ? 'Puddle depth' : 'Flood level change', unit: 'm', cost: 'one water column',
  reads: ['waters'], faces: ['waters'],
  async from(asked, take) {
    const water = await atPlace(take, 'waters', asked);
    if (!water.ok) return water;
    const sample: Sample = ({ point, body }) => {
      const world = body();
      if (!world || !point.dir) return;
      const reading = water.value.at({ direction: point.dir, cellM: texelM(world.radius, point.groundLevel ?? 0) });
      return reading.ok ? standingWater(reading.value)[key] : surfaceFault(reading.error);
    };
    return succeeded(sample);
  },
})), ...(['cloudWater', 'particleRate'] as const).map((key): Field => {
  const cloud = key === 'cloudWater';
  const faces = cloud ? ['clouds', 'waters'] as const : ['particles', 'waters'] as const;
  return {
    ...common, id: 'planet.' + key, name: cloud ? 'Cloud water equivalent' : 'Particle births nearby',
    unit: cloud ? 'kg/m³' : 'particles/s', reads: faces, faces,
    async from(asked, take) {
      const water = await atPlace(take, 'waters', asked);
      if (!water.ok) return water;
      const field = await atPlace(take, faces[0], asked);
      if (!field.ok) return field;
      const sample: Sample = ({ point, body }) => {
        const world = body();
        if (!world || !point.dir) return;
        const cellM = texelM(world.radius, point.groundLevel ?? 0);
        const spot = overSurface(water.value, { direction: point.dir, cellM, heightM: point.altitudeM, radiusM: world.radius, gravityMS2: gravity(world) });
        if (!spot.ok) return surfaceFault(spot.error);
        if ('brick' in field.value) {
          const reading = cloudAt(field.value, spot.value);
          return reading.ok ? reading.value.waterKgM3 : surfaceFault(reading.error);
        }
        const sources = field.value.sources(spot.value, 0);
        return sources.ok ? sources.value.reduce((rate, s) => rate + s.peakRatePerS * s.activeRateShare, 0) : surfaceFault(sources.error);
      };
      return succeeded(sample);
    },
  };
})];
