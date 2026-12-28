import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { MEASURED } from '../measured';

it('keeps the seeded stellar, nebular and dust buffers byte for byte', () => {
  const models = [
    { ...PRESETS.barred, generator: 'accepted', regionMaker: 'showcase' },
    MEASURED.barred,
    { ...PRESETS.elliptical, generator: 'accepted' },
    MEASURED.elliptical,
  ] as const;
  const digests = models.map(params => {
    const { splats, residuals } = generateProceduralSplats({ ...params, nStellar: 2400, nDustEmit: 480 });
    return createHash('sha256').update(splats).update(residuals).digest('hex');
  });
  expect(digests).toEqual([
    '870b68f4bdf35d9e26982fee633b9d3cb8432fb8d753b21e06a2b45f4bc8fa16',
    'b1edd33f74cef7b0a08c1ff5a47e192338bc3a30b90ece58f1fd05eb34fbd915',
    '8aa1f206d7e7fd9efe4e6b2f9480f0d6fb6d276283fee903288d6a7fccc64ec8',
    '1a4ef519323f10152673a82393aa78e9c311f07f2cdf562edd77cc2a80a8cc3a',
  ]);
});
