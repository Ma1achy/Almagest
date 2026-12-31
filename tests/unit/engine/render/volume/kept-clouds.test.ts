import { expect, it } from 'vitest';
import { childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { keptClouds } from '../../../../../src/engine/render/volume/air/part';
import { VOLUME_FLAG_PORTED_SKY, type VolumeBoundRecord, type VolumeSpace } from '../../../../../src/engine/render/volume/march/layout';
import { valueOf } from '../../../names/value';

const frame = childFrame(universeFrame(), { id: 'world', kind: 'body', unitPc: 1 });
const record = (leastM: VolumeBoundRecord['leastM']): VolumeBoundRecord => ({ leastM, sizeM: [1, 1, 1], maxExtinctionPerM: 1, maxEmissionPerM: 0, minStepM: 0, up: [0, 0, 1],
  surfaceM: 1, recordFirst: 0, recordCount: 1, lamps: [], flags: VOLUME_FLAG_PORTED_SKY, maxSteps: 1, offsets: [], extras: Array.from({ length: 5 }, () => new Float32Array(4)) });
const space = (...volumes: VolumeBoundRecord[]): VolumeSpace => ({ cell: [0, 0, 0], frame, volumes });

it('copies clouds again only when they have changed, so that a standing sky is not sent to the chip each frame', () => {
  const held = keptClouds(), one = record([0, 0, 0]), read = (from: VolumeSpace) => { held.begin(); return valueOf(held.of(from, 'world'))!.block; };
  const first = read(space(one));
  expect(read(space(one))).toBe(first);
  const next = read(space(one, record([2, 0, 0])));
  expect(next).not.toBe(first);
  expect(next.revision).toBeGreaterThan(first.revision);
});
