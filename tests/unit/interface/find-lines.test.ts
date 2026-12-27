import { expect, it } from 'vitest';
import { differs, farOnce, findLines } from '../../../src/ui/find-lines';
import { TAG_SIFT_WORDS, askedOf, offered, sortsOf } from '../../../src/ui/find-tags';
import { Sift, grouped } from '../../../src/ui/sift';
import { worthSeeing } from '../../../src/ui/worth-seeing';
import { FAMILIES, TAGS, groupOf, tagOf } from '../../../src/universe/tags';
import { heldStars } from './held-stars';
import { rig } from './rig';

const thing = (id: string, group: string, more = {}) => ({ id, name: id, group, sign: { kind: 'rock' as const }, ...more });
it('finds things and places only: no camera, film, setting or command', () => {
  const l = findLines([thing('Ring world', 'Near other stars'), { id: 'do-camera', name: 'Camera' }, { id: 'device-Polaroid', name: 'Polaroid' }, { id: 'program', name: 'Exposure' }, { id: 'spot', name: '10° N', spot: [10, 0] }, { id: 'date', name: '1 May 2030' }], [], false);
  expect(l.filter(r => /^(do|device)-|^(path|program)$/.test(r.id))).toEqual([]); expect(l.every(r => r.head || r.sign || r.spot || r.id === 'date')).toBe(true); expect(l.filter(r => !r.head)).toHaveLength(3);
});
it('stands in groups, and says what is worth seeing before one types', () => {
  expect(grouped([{ id: 'a', name: 'a', group: 'X' }, { id: 'b', name: 'b', group: 'Y' }, { id: 'c', name: 'c', group: 'X' }]).map(r => r.name)).toEqual(['X', 'a', 'c', 'Y', 'b']);
  const r = rig(756, 473), stars = heldStars(r); Object.assign(r.session.renderer, { heldStars: () => stars }); r.m.attach(r.engine); r.engine.loadScene('system:1719'); r.run(20);
  const l = r.engine.surroundings(), here = worthSeeing(l, 1); expect(worthSeeing(l, 1)).toEqual(here); expect(here.length).toBeGreaterThan(2); expect(here.length).toBeLessThan(5);
  // Other places and other universes offer others; where no star is at hand nothing of stars is offered.
  expect(new Set(Array.from({ length: 12 }, (_, i) => worthSeeing({ ...l, galaxy: { scene: 'spiral', seed: i } }, 1).map(w => w.ask).join())).size).toBeGreaterThan(4); expect(worthSeeing({ ...l, stars: [], place: undefined }, 1)).toEqual([]);
});
it('says a distance once where it is the same for all, and then what sets them apart', () => {
  const row = (name: string, lead: string, d: string) => ({ id: name, name, lead, differs: d }), head = { id: 'h', name: 'Near other stars', head: true };
  expect(farOnce([head, row('A', '9 light years', '2 moons'), row('B', '9 light years', '1.4 Earths'), row('C', '9 light years', '')]).map(r => [r.name, r.lead])).toEqual([['Near other stars, 9 light years', undefined], ['A', '2 moons'], ['B', '1.4 Earths'], ['C', undefined]]);
  const mixed = [head, row('A', '9 light years', 'x'), row('B', '9 light years', 'y'), row('C', '11 light years', 'z')]; expect(farOnce(mixed)).toEqual(mixed);
  const hit = { name: 'b', full: 'b', number: null, kind: 'rock world', distance: 1, where: {} as never };
  expect([differs({ ...hit, kelvin: 5772 }), differs({ ...hit, moons: 2, earths: 1.01 }), differs({ ...hit, moons: 1, earths: 11.2 }), differs({ ...hit, moons: 0, earths: .53 })]).toEqual(['5,800 K', '2 moons, 1.0 Earth', '1 moon, 11 Earths', '0.5 Earths']);
});
it('offers the nearest when nothing is like it, and says that it still looks', () => {
  const near = ['Sun', 'Planet', 'Moon', 'Comet'].map(n => thing(n, 'This system'));
  expect(findLines([], near, true).map(r => r.id)).toEqual(['searching']);
  const l = findLines([], near, false); expect(l.map(r => r.name).slice(0, 2)).toEqual(['Nothing like that', 'Nearest']); expect(l.filter(r => !r.head)).toHaveLength(3);
});
it('asks by tags as the search joins them, and offers what still finds something', () => {
  expect(TAG_SIFT_WORDS.map(w => w.id)).toEqual(TAGS.map(t => t.id)); for (const w of TAG_SIFT_WORDS) expect(w.of).toBe(groupOf(tagOf(w.id)!));
  const s = new Sift(() => {}); s.words = TAG_SIFT_WORDS; s.press('hot'); s.press('mild'); s.deny('cold'); expect(askedOf(s)).toEqual({ tags: [{ id: 'hot' }, { id: 'mild' }, { id: 'cold', not: true }] });
  const open = { total: 9, tags: [{ id: 'rings', count: 2 }, { id: 'hot', count: 9 }, { id: 'moons', count: 5 }, { id: 'plants', count: 0 }], without: [], more: false };
  expect(offered(s, open).map(c => [c.id, c.count])).toEqual([['moons', '5'], ['rings', '2']]); expect(offered(s, { ...open, more: true })[0]!.count).toBe('many');
  s.type('ring'); expect(offered(s, open)[0]!.id).toBe('rings');
  const sorts = sortsOf(s, open); expect(sorts.map(x => x.name)).toEqual(FAMILIES.map(f => f.word)); const all = sorts.flatMap(x => x.chips); expect(all).toHaveLength(TAGS.length); expect(all.find(c => c.id === 'cold')!.not).toBe(true); expect(all.find(c => c.id === 'rings')!.count).toBe('2');
});
