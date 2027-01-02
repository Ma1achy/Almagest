import { expect, it, vi } from 'vitest';
import { madeGalaxy } from '../../../../src/engine/render/web/galaxy-work';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/procedural';
import * as catalogue from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/catalogue';

it('packs the regional rows only once when ordering the field', () => {
  const pack = vi.spyOn(catalogue, 'regionStars');
  try {
    madeGalaxy({ ...PRESETS.elliptical, nStellar: 1200 });
    expect(pack.mock.calls.length).toBe(1);
  } finally { pack.mockRestore(); }
});
