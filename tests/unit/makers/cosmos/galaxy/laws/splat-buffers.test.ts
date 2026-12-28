import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { MEASURED } from '../../../../helpers/presets';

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
    '99e3a55b5e30efabe78e682f23a9d7be74ad621b369ad5323731f251fbf01424',
    '0d4c481b399f398a63906efb5d246b6c20b0839a204f699616160434fb0ef452',
    '8aa1f206d7e7fd9efe4e6b2f9480f0d6fb6d276283fee903288d6a7fccc64ec8',
    '1a4ef519323f10152673a82393aa78e9c311f07f2cdf562edd77cc2a80a8cc3a',
  ]);
});
