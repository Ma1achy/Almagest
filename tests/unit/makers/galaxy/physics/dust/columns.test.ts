import { vi } from 'vitest';

// These measurements were made on D1, before S0 became the control.
vi.mock('../../../../../../src/makers/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../../../src/makers/galaxy/physics/galaxy-model')>(), USE_D1_DUST: true,
}));

import './column-checks';
