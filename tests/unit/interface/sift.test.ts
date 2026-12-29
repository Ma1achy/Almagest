import { expect, it } from 'vitest';
import { Sift, fitOf, type Entry } from '../../../src/ui/sift';

const entry = (name: string, words: string[], also = '', group = ''): Entry => ({ row: { id: name, name, ...group ? { group } : {} }, words, also });
const ALL = [entry('Harbour 400', ['film', 'small'], 'colour negative', 'Film'), entry('Hillside 100', ['film', 'large'], '', 'Film'), entry('Space camera', ['digital', 'large'], 'ideal', 'Digital')];
const begun = () => { let n = 0; const s = new Sift(() => { n++; }); s.words = [{ id: 'film', name: 'Film', of: 'Kind' }, { id: 'digital', name: 'Digital', of: 'Kind' }, { id: 'small', name: 'Small', of: 'Size' }, { id: 'large', name: 'Large', of: 'Size' }]; return { s, told: () => n }; };
const names = (s: Sift) => s.best(ALL).map(r => r.name);

it('joins words: of one sort they widen, of two they narrow, and one press takes one off', () => {
  const { s, told } = begun(); expect(names(s)).toHaveLength(3); s.press('film'); expect(names(s)).toEqual(['Harbour 400', 'Hillside 100']); s.press('large'); expect(names(s)).toEqual(['Hillside 100']); s.press('digital'); expect(names(s)).toEqual(['Hillside 100', 'Space camera']);
  expect(s.chosen.map(w => w.id)).toEqual(['film', 'digital', 'large']); s.press('film'); expect(names(s)).toEqual(['Space camera']); s.press('nothing'); expect(s.chosen).toHaveLength(2); s.clear(); expect(names(s)).toHaveLength(3); expect(told()).toBe(6);
});
it('finds by name, by another name and with a slip, the best first', () => {
  const { s } = begun(); s.type('h'); expect(names(s)).toEqual(['Harbour 400', 'Hillside 100']); s.type('negative'); expect(names(s)).toEqual(['Harbour 400']); s.type('habrour'); expect(names(s)).toEqual(['Harbour 400']); s.type('zzzz'); expect(names(s)).toEqual([]);
  expect(fitOf('Harbour 400', 'harbour')).toBeLessThan(fitOf('Harbour 400', '400')); expect(fitOf('', 'a')).toBe(9);
});
it('puts headings over what is left, and offers only words that leave something', () => {
  const { s } = begun(); expect(s.rows(ALL).map(r => r.name)).toEqual(['Film', 'Harbour 400', 'Hillside 100', 'Digital', 'Space camera']); s.press('digital'); expect(s.open(ALL).map(w => w.id)).toEqual(['film', 'digital', 'large']);
});
it('shows a line that rests, undoes it when it is left, and leaves it when it was chosen', () => {
  const { s } = begun(), log: string[] = [], a: Entry = { ...ALL[0]!, attempt: () => { log.push('a'); return () => { log.push('not a'); }; } }, b: Entry = { ...ALL[1]!, attempt: () => { log.push('b'); return () => { log.push('not b'); }; } };
  s.rest(a); s.rest(a); s.rest(b); s.leave(); s.leave(); expect(log).toEqual(['a', 'not a', 'b', 'not b']); s.rest(a); s.keep(); s.leave(); expect(log.slice(4)).toEqual(['a']);
});
