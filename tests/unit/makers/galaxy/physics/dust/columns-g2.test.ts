import { vi } from 'vitest';

vi.mock('../../../../../../src/makers/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../../../src/makers/galaxy/physics/galaxy-model')>(), USE_GAS_FIELD: true,
}));

// Exercise the same aperture, camera independence and aspect checks
// under both flags without replacing any of the G0 numerical pins.
import './column-checks';
