import { expect, it, vi } from 'vitest';
import { airTables } from '../../../src/photometric/body/air';
import { airFor } from '../../../src/photometric/body/pass';
import { livingScene } from '../../../src/photometric/body/living/scenes';
import type { Bands } from '../../../src/photometric/body/frame';
import type { V3 } from '../../../src/photometric/body/light';

const HEAT: Bands = { channels: [[[12, 1]], [[11, 1]], [[10, 1]]], z: 0 }, ground: V3 = [.1, .1, .1];
const world = (name: 'wet' | 'dry') => livingScene(name).spheres.find(s => s.id === 'world')!;

it('who lights things in the air of a living planet is told when it is there, and gets the same air as the trace: known far into the infrared', async () => {
  const wet = world('wet'), ready = vi.fn();
  expect(airFor(wet, HEAT, ground, ready)).toBeNull();
  // Made in slices, never inside the call.
  expect(ready).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(ready).toHaveBeenCalledTimes(1), { timeout: 30000, interval: 20 });
  const got = airFor(wet, HEAT, ground, ready)!;
  const far = airTables(wet.air!, wet.radiusM, wet.gravity!, HEAT, ground, 1e7), near = airTables(wet.air!, wet.radiusM, wet.gravity!, HEAT, ground);
  expect([...got]).toEqual([...far]); expect([...got]).not.toEqual([...near]);
  // There now: nobody is told twice.
  await new Promise(r => setTimeout(r, 50)); expect(ready).toHaveBeenCalledTimes(1);
}, 60000);
