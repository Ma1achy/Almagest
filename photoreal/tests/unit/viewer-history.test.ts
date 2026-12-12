import { expect, test } from 'vitest';
import { encodeStateToHash } from '../../src/photometric/export';
import type { PersistentGalaxyState } from '../../src/photometric/types';
import { MERGER_DEFAULT_MTIME } from '../../src/photometric/sim/merger-sim';
import { migration, readLink } from '../../src/ui/history';

test('legacy stage and bleed migrate only when their replacement is absent', () => {
  const legacy = {
    version: 'galaxy-jepa-s0-v3', params: {mStage: 2.35}, camera: {},
    obs: {enableSaturationBleed: true, spikeStrength: .8, starRings: .4, displayPsfSigmaPx: .5},
  } as unknown as PersistentGalaxyState;
  const decode = () => readLink(encodeStateToHash(legacy))!;
  expect(decode().params).toMatchObject({mStage: 2.35, mTime: MERGER_DEFAULT_MTIME});
  expect(decode().obs).toMatchObject({...legacy.obs, ccdBleed: 1});
  legacy.params.mTime = 0;
  legacy.obs.ccdBleed = 0;
  expect(decode()).toMatchObject(legacy);
  expect(migration).toMatchObject({starRings: null, spikeMode: null, spikeStrength: null, displayPsfSigmaPx: null});
  expect(readLink('#state=invalid')).toBeNull();
});
