import { texelM } from '../../../core/math/geometry/cube';
import { succeeded } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { surfaceFault } from '../../../engine/simulate/matter/surface/fault';
import { standingWater } from '../../../makers/shared/particles/cover';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { gravity, type Body } from '../../../universe/systems/record';
import type { CloudColumn } from '../../../engine/render/volume/clouds/gives';
import { overhead } from '../../../engine/render/volume/clouds/shadow';
import { cloudAt, overSurface } from './probe';

type FieldSite = {
  readonly point: { readonly dir?: [number, number, number]; readonly groundLevel?: number; readonly altitudeM?: number };
  body(): Body | undefined;
};
type Sample = (site: FieldSite) => number | string | null | undefined;

const common = {
  family: 'physics', shape: 'globe', scale: 'planet', range: 'sample', colour: 'linear', state: 'used',
  finest: 'ground cell', cost: 'one weather column', source: 'Dated weather and surface at the requested footprint',
} as const;

function columnField(id: string, name: string, unit: string, read: (column: CloudColumn) => number | string) {
  return {
    ...common, id, name, unit, reads: [] as const, faces: ['clouds'] as const,
    async from(asked: PlaceAsked, take: Take): Promise<Answer<Sample>> {
      const clouds = await atPlace(take, 'clouds', asked);
      if (!clouds.ok) return clouds;
      const sample: Sample = ({ point, body }) => {
        const world = body();
        if (!world || !point.dir) return;
        const cellM = texelM(world.radius, point.groundLevel ?? 0);
        const sky = clouds.value.column({ direction: point.dir, cellM });
        return sky.ok ? read(sky.value) : surfaceFault(sky.error);
      };
      return succeeded(sample);
    },
  };
}

export const cloudFields = [
  columnField('planet.cloudDepth', 'Cloud optical depth', '1', sky => {
    const path = overhead(sky, 0, sky.up, 0);
    return path.ok ? path.value.opticalDepth : surfaceFault(path.error);
  }),
  columnField('planet.weatherFog', 'Fog depth', 'm', sky =>
    sky.fogDepthM ?? surfaceFault({ kind: 'part-not-in-yet', what: 'fog depth' })),
  ...(['poolDepthM', 'floodOffsetM'] as const).map(key => ({
  ...common, id: key === 'poolDepthM' ? 'planet.poolDepth' : 'planet.floodOffset',
  name: key === 'poolDepthM' ? 'Puddle depth' : 'Flood level change', unit: 'm', cost: 'one water column',
  reads: [] as const, faces: ['waters'] as const,
  async from(asked: PlaceAsked, take: Take): Promise<Answer<Sample>> {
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
})), ...(['cloudWater', 'particleRate'] as const).map(key => {
  const cloud = key === 'cloudWater';
  const faces = cloud ? ['clouds', 'waters'] as const : ['particles', 'waters'] as const;
  return {
    ...common, id: 'planet.' + key, name: cloud ? 'Cloud water equivalent' : 'Particle births nearby',
    unit: cloud ? 'kg/m³' : 'particles/s', reads: [] as const, faces,
    async from(asked: PlaceAsked, take: Take): Promise<Answer<Sample>> {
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
