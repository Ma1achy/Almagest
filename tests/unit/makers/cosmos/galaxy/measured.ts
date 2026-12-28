import { PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/galaxies';

const measured = (key: keyof typeof PRESETS) => ({ ...PRESETS[key], generator: 'measured' as const });

export const MEASURED = {
  spiral: measured('spiral'),
  barred: measured('barred'),
  elliptical: measured('elliptical'),
  antennae_merger: measured('antennae_merger'),
};
