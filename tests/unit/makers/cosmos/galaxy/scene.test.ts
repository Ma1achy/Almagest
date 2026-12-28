import { describe, vi } from 'vitest';
import { checkComposition } from './scene/composition';
import { checkDeformation } from './scene/deformation';

vi.mock('../../../../../src/makers/cosmos/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../../src/makers/cosmos/galaxy/physics/galaxy-model')>(), USE_GAS_FIELD: false,
}));

describe('N galaxies, one system: GalaxySpec progenitors placed by deformation maps', () => {
  checkComposition();
  checkDeformation();
});
