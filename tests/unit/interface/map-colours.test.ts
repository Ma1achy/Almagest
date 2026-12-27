import { expect, it } from 'vitest';
import { systemMap } from '../../../src/session/system-map';
import { GREEN } from '../../../src/ui/screen';
import { encode, oklab, type RGB } from '../../../src/engine/camera/observe/dark-matter-look';
import { labOf, portraitLight, separation, systemColours } from '../../../src/ui/map-colours';
import { KEPT } from '../../../src/universe/systems/kept';
import { makeSystem } from '../../../src/universe/systems/make';
import type { Spec, StarSystem } from '../../../src/universe/systems/record';

const known = Object.keys(KEPT).map(key => {
  const [seed, mass, age, metals, stars, light] = JSON.parse(key);
  return { seed, mass, age, metals, stars: stars ?? undefined, light: light ?? undefined } as Spec;
});

it('separates the whole record in Oklab across epochs, order and added craft', () => {
  let least = Infinity, adjacent = Infinity, pair = '', count = 0, ships = 0;
  for (const spec of [...known, ...Array.from({length: 200}, (_, i) => ({seed: i + 1, mass: 1, age: 4.6, metals: 0, planets: 1}))]) {
    const s = makeSystem(spec);
    const colours = (s: StarSystem, time = 0n) => systemColours(s, systemMap(s, time));
    const first = colours(s), other = structuredClone(s);
    other.bodies.reverse();
    for (const b of other.bodies) b.carries = { peoples: spec.seed };
    const later = colours(other, 987654321000000000n);
    for (const [id, c] of first) expect(later.get(id)).toBe(c);
    const again = structuredClone(other);
    again.bodies.reverse();
    expect(colours(again)).toEqual(later);
    count += later.size;
    ships += later.size - first.size;
    const labs = [...later].map(([id, c]) => [id, labOf(c)] as const);
    for (const [a, lab] of labs) {
      expect(separation(lab, labOf(GREEN))).toBeGreaterThan(.14);
      expect(lab[0]).toBeGreaterThan(.61);
      for (const [b, other] of labs) if (a !== b) {
        const distance = separation(lab, other);
        if (distance < least) { least = distance; pair = [spec.seed, a, b].join(' '); }
      }
    }
    const previous = new Map<string | null, number>();
    for (const b of s.bodies.sort((a, b) => (a.orbit?.a ?? 0) - (b.orbit?.a ?? 0) || a.id.localeCompare(b.id))) {
      const c = first.get(b.id)!, prev = previous.get(b.about);
      if (prev) adjacent = Math.min(adjacent, separation(labOf(prev), labOf(c)));
      previous.set(b.about, c);
    }
  }
  console.log({kept: known.length, count, ships, least, pair, adjacent});
  expect(ships).toBeGreaterThan(0);
  expect(least).toBeGreaterThan(.075);
  expect(adjacent).toBeGreaterThan(.2);
});

it('keeps the record colours when a newly arrived craft is closer than all the others', () => {
  const s = makeSystem({seed: 1, mass: 1, age: 4.6, metals: 0});
  for (const b of s.bodies) b.carries = {peoples: 1};
  const map = systemMap(s, 0n), before = systemColours(s, map);
  const extra = {...map.ships[0]!, id: 'arrival', heightM: 1};
  const after = systemColours(s, {...map, ships: [extra, ...map.ships]});
  expect(after.size).toBe(before.size + 1);
  for (const [id, c] of before) expect(after.get(id)).toBe(c);
  expect(new Set(after.values()).size).toBe(after.size);
});

it('starts at the portrait hue for an isolated coloured world', () => {
  const s = makeSystem({seed: 10, mass: 1, age: 4.6, metals: 0});
  const b = s.bodies.find(b => b.make === 'sea')!;
  s.bodies = [{...b, about: null, orbit: null}];
  s.belts = [];
  const raw = oklab(portraitLight(b).map(encode) as RGB);
  const ink = labOf(systemColours(s, systemMap(s, 0n)).get(b.id)!);
  const shift = Math.atan2(raw[2], raw[1]) - Math.atan2(ink[2], ink[1]);
  expect(Math.acos(Math.cos(shift))).toBeLessThan(3 * Math.PI / 180);
});
