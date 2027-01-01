import { expect, it } from 'vitest';
import { compactAir, install, maker } from './air-table';

function solved(open: (core: ReturnType<typeof maker>) => number) {
  const core = maker(), air = compactAir();
  expect(install(core, air)).toBe(0);
  expect(install(core, new Float32Array(4 * 1025).fill(1), 1)).toBe(0);
  const beam = [0, 0.6, 0.8, air[8]!, ...air.slice(14, 18)], ice = 4 * 1025;
  new Float32Array(core.memory.buffer, core.air_room(ice), ice).set(air.subarray(10, 14));
  expect(core.air_ice(air[8]!, 1024)).toBe(0);
  const at = core.air_room(beam.length);
  new Float32Array(core.memory.buffer, at, beam.length).set(beam);
  const index = open(core);
  expect(index).toBeGreaterThanOrEqual(0);
  const sweeps = new Float32Array(core.memory.buffer, at, 1)[0]!, words = core.air_pack(index);
  return { sweeps, packed: new Uint8Array(core.memory.buffer, core.air_ptr(), 4 * words).slice() };
}

it('solves the same air to the last bit a sweep at a time as in one call', () => {
  const whole = solved(core => core.air_open(6, 2, 2));
  let steps = 0;
  const parts = solved(core => {
    expect(core.air_begin(6, 2, 2, 96)).toBe(0);
    expect(core.air_close()).toBeLessThan(0);
    expect(core.air_begin(6, 2, 2, 96)).toBe(0);
    while (core.air_step() > 0) steps++;
    return core.air_close();
  });
  expect(steps).toBe(whole.sweeps + 1);
  expect(parts.sweeps).toBe(whole.sweeps);
  expect(Buffer.compare(parts.packed, whole.packed)).toBe(0);
});

it('refuses a step or an end of an air that nobody began', () => {
  const core = maker();
  core.air_room(8);
  expect(core.air_step()).toBeLessThan(0);
  expect(core.air_close()).toBeLessThan(0);
});

it('dresses a kept air to the last bit as the one that it solves', () => {
  let kept = new Float32Array(0);
  const open = (core: ReturnType<typeof maker>) => {
    expect(core.air_begin(12, 2, 2, 12)).toBe(0);
    let steps = 0;
    while (core.air_step() > 0) steps++;
    return { index: core.air_close(), steps };
  };
  const whole = solved(core => {
    const { index } = open(core), words = core.air_keep(index);
    kept = new Float32Array(core.memory.buffer, core.air_ptr(), words).slice();
    return index;
  });
  let sweeps = -1;
  const again = solved(core => {
    expect(install(core, kept, 5)).toBe(0);
    const { index, steps } = open(core);
    sweeps = steps;
    return index;
  });
  expect(sweeps, 'the light of the ice alone').toBe(1);
  expect(Buffer.compare(again.packed, whole.packed)).toBe(0);
});
