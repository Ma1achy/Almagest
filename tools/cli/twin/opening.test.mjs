import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const watch = async () => JSON.parse((await promisify(execFile)(process.execPath, [fileURLToPath(new URL('./opening.mjs', import.meta.url)), '30'], { maxBuffer: 64 << 20 })).stdout);
const kept = (over, before) => before ? over.filter(({ names }) => before.some(other => names.slice(0, 40).some(name => other.names.includes(name)))) : over;

it('opens on a galaxy with no task that holds the page over 16 ms in two runs, no frame that sends over 3.5 MB and no answer that copies over 1', async () => {
  const first = await watch();
  expect(first.faults).toEqual([]);
  expect(first.volumes).toBeGreaterThan(20e6);
  expect(first.heavy).toEqual([]);
  expect(first.copied).toEqual([]);
  let over = first.over;
  for (let again = 0; over.length && again < 2; again++) over = kept(over, (await watch()).over);
  expect(over.map(({ task, ms, names }) => `${task} ${ms} ms: ${names.join(', ')}`)).toEqual([]);
}, 1_200_000);
