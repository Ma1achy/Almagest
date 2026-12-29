import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { ALL_SCENARIOS } from '../../src/photometric/presets';
import { PRESETS, defaultParams } from '../../src/photometric/procedural';
import records from './preset-records.json';

const order = (v: unknown): unknown => Array.isArray(v) ? v.map(order) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, order((v as Record<string, unknown>)[k])])) : v;
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(order(v))).digest('hex').slice(0, 16);

// Taken at f400cb108, before the spiral preset got values of its own (chosen-presets.ts). The Milky Way, the measured
// galaxies, the Galaxy Zoo archetypes and every scenario we did not change start from the same numbers, so they must stay as they were.
it('no scene moves with the spiral preset', () => {
  const presets = PRESETS as Record<string, unknown>, scenarios = Object.fromEntries(ALL_SCENARIOS.map(s => [s.id, [s.params, s.camera, s.obsPatch]]));
  expect(hash(defaultParams())).toBe(records.defaults);
  expect(Object.fromEntries(Object.keys(records.presets).map(k => [k, hash(presets[k])]))).toEqual(records.presets);
  expect(Object.fromEntries(Object.keys(records.scenarios).map(k => [k, hash(scenarios[k])]))).toEqual(records.scenarios);
  expect(Object.keys(records.scenarios)).toEqual(expect.arrayContaining(['milky_way', 'real_m31', 'real_m51', 'gz2_spiral']));
});
