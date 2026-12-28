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
    'c3331d5bb570869fa5a09e0aa7102754a15f463a119ec9ea00e42ce2232d7079',
    '9c687ee879b600eb7c019e9ced41f8cbf8ddb6ad273d43954d657c3b89558d1f',
    'f7b2b4d937c7c2725dbcd705539a1a6c735e0cfdb23971d7b6f15c68f5387b29',
    '97a4de507ca50729c2b1b66cdf2e334f1e01b67acfc558af3bb93751205fdc29',
  ]);
});
