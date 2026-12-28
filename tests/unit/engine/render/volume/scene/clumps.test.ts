import { expect, it } from 'vitest';
import { defaultCosmology } from '../../../../../../src/core/physics/cosmology';
import { clumpConcentration, trim } from '../../../../../../src/engine/render/volume/dark/clumps';
import { galaxyHalo } from '../../../../../../src/makers/cosmos/galaxy/physics/dark-matter';

it('sets each clump scale from the census critical radius before tidal stripping', () => {
  const host = galaxyHalo(1e12, 8), distanceKpc = 35;
  for (const massSolar of [1e6, 1e7, 1e8]) {
    const concentration = clumpConcentration(massSolar, distanceKpc / host.shape.r200);
    const clump = trim(host, distanceKpc, massSolar);
    expect(clump.rs).toBe(defaultCosmology().r200Kpc(massSolar, 0) / concentration);
  }
});
