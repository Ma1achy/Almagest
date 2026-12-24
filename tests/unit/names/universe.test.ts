import { expect, it } from 'vitest';
import { LAST_UNIVERSE, isUniverse, universeOf } from '../../../src/names/universe';

it('a whole number stays itself, and one that no universe has is refused', () => {
  for (const [text, n] of [['1', 1], [' 42 ', 42], ['+7', 7], ['007', 7], ['2147483647', LAST_UNIVERSE]] as const) expect(universeOf(text), text).toBe(n);
  for (const text of ['', '   ', '0', '-3', '2147483648', '99999999999999999999']) expect(universeOf(text), text).toBeNull();
});
it('words stand for one number, the same for everybody', () => {
  // Links and pictures hold these numbers: a change of the function would send the same words elsewhere.
  expect(['rainy tuesday', 'seven grey kettles', 'ß', '3.5', 'żółw'].map(universeOf)).toMatchInlineSnapshot(`
    [
      819124411,
      2052798428,
      2070394181,
      1657996728,
      1999281142,
    ]
  `);
  expect(universeOf('  Rainy\t TUESDAY ')).toBe(universeOf('rainy tuesday')); expect(universeOf('ｒａｉｎｙ tuesday')).toBe(universeOf('rainy tuesday')); expect(universeOf('rainytuesday')).not.toBe(universeOf('rainy tuesday'));
  const all = new Set<number>(); for (let i = 0; i < 20000; i++) { const n = universeOf(`word ${i}`)!; expect(isUniverse(n)).toBe(true); all.add(n); }
  expect(all.size).toBeGreaterThan(19990);
});
