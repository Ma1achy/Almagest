import { expect, it } from 'vitest';
import { SORTS, findGround, mayGrow, type Sort } from '../../src/flora/sites/find';
import { growthOf } from '../../src/flora/sites/grown';
import { placeOf } from '../../src/photometric/body/arrive-worker';
import { livingPlanet } from '../../src/photometric/body/system';
import { faceOf } from '../../src/photometric/body/land/cube';
import { globeOf } from '../../src/photometric/body/living/relief';
import type { Planet } from '../../src/photometric/body/living/record';
import { makeSystem } from '../../src/universe/systems/make';

/** Worlds as they come, about suns of four sizes. */
const worlds: { name: string; planet: Planet; radiusM: number }[] = [];
let bare = 0;
for (let seed = 1; seed < 4000 && worlds.length < 10; seed++) { const s = makeSystem({ seed, mass: [1, 0.8, 0.3, 1.2][seed % 4]!, age: 4.6, metals: 0 }); for (const b of s.bodies) if (b.make === 'sea' && worlds.length < 10) { const planet = livingPlanet(s, b); if (mayGrow(planet).length) worlds.push({ name: `${seed} ${b.id}`, planet, radiusM: b.radius }); else bare++; } }

it('there are worlds with plants and seas without', () => { expect(worlds.length).toBe(10); expect(bare).toBeGreaterThan(0); });
it('the record alone says it at once', () => { const t = performance.now(); for (let i = 0; i < 2000; i++) mayGrow(worlds[i % 10]!.planet); const us = (performance.now() - t) / 2; console.log(`mayGrow ${us.toFixed(1)} us a world`); expect(us).toBeLessThan(500); });
it('where one is led what was asked for stands, on dry ground, and always at the same place', () => {
  const found = new Map<Sort, number>();
  for (const { name, planet, radiusM } of worlds) {
    const t = performance.now(), w = { planet, radiusM, globe: globeOf(planet, radiusM) }, map = (performance.now() - t) / 1e3, may = mayGrow(planet), told: string[] = [];
    for (const sort of SORTS) {
      const t0 = performance.now(), at = findGround(w, sort), s = (performance.now() - t0) / 1e3; told.push(`${sort}${may.includes(sort) ? '' : ' not possible'} ${at ? `${at.lat.toFixed(1)} ${at.lon.toFixed(1)}` : 'none'} ${s.toFixed(1)} s`); if (!at) continue;
      found.set(sort, (found.get(sort) ?? 0) + 1); expect(may).toContain(sort); if (sort === 'trees') expect(findGround(w, sort)).toEqual(at);
      const a = at.lat * Math.PI / 180, o = at.lon * Math.PI / 180, f = faceOf([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]), g = growthOf(w), [x, y] = g.causes.onFace(f.face, f.u, f.v), h = g.causes.at(f.face, x, y), near = g.stand(f.face).in(x - 21, y - 21, x + 21, y + 21); expect(h.bank).toBeGreaterThan(3); expect(h.h).toBeGreaterThan(1);
      if (sort === 'forest') expect(near.filter(q => !q.bush && q.age > 0.3).length).toBeGreaterThan(10); if (sort === 'trees') expect(near.some(q => !q.bush)).toBe(true); if (sort === 'bushes') expect(near.filter(q => q.bush).length).toBeGreaterThan(2); if (sort === 'grass') expect(g.light(f.face, x, y)).toBeGreaterThan(0.2);
    }
    console.log(`FIND ${name} T ${planet.warmth.toFixed(0)}${planet.still ? ' one face' : ''}, map ${map.toFixed(1)} s: ${told.join('; ')}`);
  }
  for (const sort of SORTS) expect(found.get(sort) ?? 0, sort).toBeGreaterThan(4);
}, 1800000);

it('the worker answers with the number of the question, also where there is nothing or something fails', () => {
  const { planet, radiusM } = worlds[0]!;
  expect(placeOf({ id: 7, find: { planet, radiusM, sort: 'trees' } })).toEqual({ id: 7, place: findGround({ planet, radiusM, globe: globeOf(planet, radiusM) }, 'trees') });
  expect(placeOf({ id: 8, find: { planet: { ...planet, gases: { co2: 1 } }, radiusM, sort: 'forest' } })).toEqual({ id: 8, place: null });
  expect(placeOf({ id: 9, find: { planet: null as never, radiusM, sort: 'grass' } })).toMatchObject({ id: 9, error: expect.any(String) });
}, 600000);
