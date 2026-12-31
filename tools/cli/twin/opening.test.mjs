import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const watch = async () => JSON.parse((await promisify(execFile)(process.execPath, [fileURLToPath(new URL('./opening.mjs', import.meta.url)), '30'], { maxBuffer: 64 << 20 })).stdout);

it('opens on a galaxy with no frame that sends over 3.5 MB to the chip and no answer that copies over 1 MB of objects', async () => {
  const first = await watch();
  expect(first.faults).toEqual([]);
  expect(first.volumes).toBeGreaterThan(20e6);
  expect(first.heavy).toEqual([]);
  expect(first.copied).toEqual([]);
}, 1_200_000);
