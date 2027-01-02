import { succeeded } from '../../../core/result';
import { rockWallSurfaceSampleAt } from '../../../makers/land/terrain/rock-look/weathering';
import type { Answer, FaceName, PlaceAsked, Take } from '../../../universe/address/faces';
import { rockWallFromFaces } from './adapter';

export interface RockWallFieldSite {
  readonly point: {
    readonly dir?: readonly [number, number, number];
    readonly altitudeM?: number;
    readonly groundLevel?: number;
  };
}

export type RockWallFieldSample = (site: RockWallFieldSite) => number | null | undefined;

const FACES: readonly FaceName[] = ['ground', 'crust', 'substances', 'climate', 'weather'];

export const rockWallCliffField = {
  id: 'ground.rockWallRelief',
  name: 'Cliff overhang and relief',
  unit: 'm',
  scale: 'ground' as const,
  family: 'physics' as const,
  science: 'geology' as const,
  range: [0, 30] as const,
  colour: 'linear' as const,
  shape: 'ground' as const,
  finest: '0.01 m',
  cost: 'low',
  state: 'used' as const,
  source: 'rock-wall vertical sheet',
  reads: [],
  faces: FACES,
  async from(asked: PlaceAsked, take: Take): Promise<Answer<RockWallFieldSample>> {
    const opened = await rockWallFromFaces(take, asked, { direction: [1, 0, 0], cellM: 1 });
    if (!opened.ok) return opened;
    const { record } = opened.value;
    return succeeded((site: RockWallFieldSite) => {
      const dir = site.point.dir;
      if (!dir) return null;
      const alongM = Math.atan2(dir[1], dir[0]) * record.wallLengthM;
      const heightM = Math.max(0.5, Math.min(record.wallHeightM, (site.point.altitudeM ?? record.wallHeightM * 0.4)));
      const level = site.point.groundLevel ?? 10;
      const cellM = Math.max(0.01, 4096 / (2 ** Math.min(18, Math.max(0, level))));
      const sample = rockWallSurfaceSampleAt(record, alongM, heightM, cellM);
      return Math.max(0, Math.abs(sample.outM) + sample.weathering.overhangM + sample.cleftDepthM);
    });
  },
};
