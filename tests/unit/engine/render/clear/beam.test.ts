import { expect, it } from 'vitest';
import { PANE_M } from '../../../../../src/core/physics/matter/substances/glass';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { measureClear } from '../../../../../src/engine/render/clear/measure';
import { opticalRecordFromSubstance } from '../../../../../src/engine/render/clear/optics';
import plug from '../../../../../src/engine/render/clear/plug';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';
import { nativeAble, runNativeClear } from './native-clear';

const take = facesFor([], { seed: 1, how: NONE })(plug);
const measure = async (...args: string[]) => valueOf(await measureClear({ args, take, flags: {}, address: null, moment: 0n })) as {
  beamTransmittance: number[];
  surfaceReflectance: number;
  pathLengthM: number;
  scatteringPerM: number[];
  thicknessM: number;
};

it.runIf(nativeAble)('counts scattering out of a direct ice beam at the refracted path length', async () => {
  const ice = valueOf(opticalRecordFromSubstance('clear ice', visibleBands));
  const reading = await measure('ice', '0.5', '45');
  expect(ice.scatteringPerM[0]).toBeGreaterThan(0);
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 1 }, visibleBands, valueOf(channelsOf(visibleBands)));
  scene.addMedium({ ...ice, address: 'ice', molecularScatteringPerM: [0, 0, 0], ambientIrradianceWm2: [0, 0, 0],
    emissionWm3Sr: [0, 0, 0], shape: { type: 'slab', fromM: 0, toM: reading.pathLengthM } });
  const ray = runNativeClear(scene);
  for (let i = 0; i < 3; i++) {
    expect(reading.beamTransmittance[i]).toBeCloseTo((1 - reading.surfaceReflectance) * ray.transmission[i]!, 6);
  }
});

it('distinguishes ice with and without inclusions using the substance records', async () => {
  const bulk = await measure('sheet', 'clear ice', '0.5');
  const crystal = await measure('sheet', 'bubble-free ice', '0.5');
  expect(crystal.beamTransmittance[2]).toBeGreaterThan(bulk.beamTransmittance[2]!);
  const pane = await measure('slab');
  expect(pane.thicknessM).toBe(PANE_M);
  expect(pane.scatteringPerM).toEqual(valueOf(opticalRecordFromSubstance('window glass', visibleBands)).scatteringPerM);
});

it('reports a missing material without supplying a glass substitute', async () => {
  const missing = await measureClear({ args: ['sheet', 'absent'], take, flags: {}, address: null, moment: 0n });
  expect(missing).toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'clear-substance', says: expect.stringContaining('absent') } });
});
