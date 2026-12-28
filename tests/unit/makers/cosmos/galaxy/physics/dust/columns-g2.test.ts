import { vi } from 'vitest';

vi.mock('../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model')>(), USE_GAS_FIELD: true,
}));

import './column-checks';
