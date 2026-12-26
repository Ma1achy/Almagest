// A galaxy's key: the same for the same data, however often copied; another as soon as anything in it differs.
import { expect, it } from 'vitest';
import { findScenario } from '../../src/makers/galaxy/presets';
import { buildGalaxyStructureContext } from '../../src/makers/galaxy/subsystems/galaxy-field';
import { contentKey, contentKeySteps } from '../../src/engine/volume/galaxy-key';

it('tells plain data apart by all that is in them, and by nothing else', () => {
  const a = { n: 1, list: [1, 2], text: 'ab', table: Float32Array.of(1, 2, 3), none: null };
  expect(contentKey(structuredClone(a))).toBe(contentKey(a));
  expect(contentKey({ none: null, table: a.table, text: 'ab', list: [1, 2], n: 1, gone: undefined, act: () => 1 })).toBe(contentKey(a));
  // A table that is a part of a longer one, beginning off a whole word.
  expect(contentKey(new Uint8Array([9, 1, 2, 3, 4, 5]).subarray(1))).toBe(contentKey(Uint8Array.of(1, 2, 3, 4, 5)));
  const others = [{ ...a, n: 1 + 2 ** -52 }, { ...a, list: [2, 1] }, { ...a, list: [1, 2, 0] }, { ...a, text: 'ba' }, { ...a, table: Float32Array.of(1, 2, 4) }, { ...a, none: 0 }, { ...a, more: false }, { ...a, n: '1' }];
  expect(new Set([a, ...others].map(x => contentKey(x))).size).toBe(others.length + 1);
  expect(contentKey(['ab', 'c'])).not.toBe(contentKey(['a', 'bc'])); expect(contentKey(0)).not.toBe(contentKey(-0));
  const ring: { me?: unknown } = {}; ring.me = ring; expect(contentKey(ring)).toBe(contentKey(structuredClone(ring)));
});

it('stays with a galaxy that was copied, and changes with every one of its settings', () => {
  const params = findScenario('milky_way')!.params, make = (p: typeof params) => buildGalaxyStructureContext(p, true), galaxy = make(params), key = contentKey(galaxy);
  expect(contentKey(structuredClone(galaxy))).toBe(key); expect(contentKey(make(params))).toBe(key);
  const names = Object.keys(galaxy.params), other = (v: unknown) => typeof v === 'number' ? v + 1e-6 : typeof v === 'boolean' ? !v : 'other';
  expect(names.length).toBeGreaterThan(40);
  for (const name of names) expect(contentKey({ ...galaxy, params: { ...galaxy.params, [name]: other((galaxy.params as unknown as Record<string, unknown>)[name]) } }), name).not.toBe(key);
}, 60000);

it('yields inside a nested gas table while keeping the complete key', () => {
  const words = new Uint32Array(65536);
  words[0] = 7;
  words[words.length - 1] = 1719;
  const gas = { gas: { tables: { rings: [{ column: words }] } } };
  const steps = contentKeySteps(gas);
  let result = steps.next(), count = 0;
  while (!result.done) { count++; result = steps.next(); }
  expect(result.value).toBe('17lskj6.p0cgxm');
  expect(count).toBeGreaterThan(4);
  expect(result.value).toBe(contentKey(gas));
});
