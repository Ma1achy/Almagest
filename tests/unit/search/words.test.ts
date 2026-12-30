import { expect, it } from 'vitest';
import { read, spelled } from '../../../src/search/ask';
import { apart, forgiven, meant } from '../../../src/search/spell';

it('understands a kind and a wish together', () => {
  const q = (t: string) => { const { question, rest } = read(spelled(t)); expect(rest, t).toBe(''); return question!; };
  expect(q('ringed planet with seas')).toMatchObject({ aim: { of: 'world', kinds: ['ocean world'] }, ringed: true });
  expect(q('red star near by').aim).toEqual({ of: 'star', kinds: ['red dwarf', 'giant star'] });
  expect(q('barred galaxy over 4e10 suns').aim).toEqual({ of: 'galaxy', wish: { bar: true, logStars: [Math.log10(4e10), Infinity] } });
  expect(q('barred spiral').aim).toEqual({ of: 'galaxy', kinds: ['barred spiral'] });
  expect(q('gas giant with rings')).toMatchObject({ aim: { kinds: ['gas giant', 'hot giant'] }, ringed: true }); expect(q('moon with ice').aim).toMatchObject({ moon: true, kinds: ['ice world'] });
});
it('forgives a slip, and guesses nothing', () => {
  expect(spelled('bared galxy')).toBe('barred galaxy'); expect(spelled('rigned plante')).toBe('ringed planet'); expect(spelled('ringed planet')).toBe('ringed planet');
  expect([0, 3, 4, 7, 8].map(forgiven)).toEqual([0, 0, 1, 1, 2]); expect(apart('ab', 'ba', 2)).toBe(1); expect(apart('planet', 'galaxy', 2)).toBe(3);
  expect(meant('cold', new Set(['bold', 'gold']))).toBe('cold'); expect(spelled('loronot')).toBe('loronot');
});
