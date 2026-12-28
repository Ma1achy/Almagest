import { execFileSync } from 'node:child_process';
import { it } from 'vitest';

it('finds the camera, band and survey tables as the instrument data makes them', () => {
  execFileSync(process.execPath, ['tools/build/instruments/generate.mjs', '--check']);
});
