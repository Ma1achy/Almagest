/** Where one comes down who names no place (engine/body/ashore.ts), on worlds as they come. */
import { expect, it } from 'vitest';
import { LOW_SUN, ashore, roughly } from '../../../../../../src/kinds/planet/living/sea/shore';
import { groundHeight, world } from '../../../../../../src/kinds/planet/land/ground/relief';
import { finestLevel } from '../../../../../../src/core/math/cube';
import type { V3 } from '../../../../../../src/core/light/sunlight';
import { WORLDS, landOf, wet, type Planet } from '../../../../../../src/kinds/planet/living/record';
import { livingPlanet } from '../../../../../../src/kinds/planet/living/of-body';
import { makeSystem } from '../../../../../../src/universe/systems/make';

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], worlds: { name: string; planet: Planet; radiusM: number }[] = [{ name: 'wet', planet: WORLDS.wet, radiusM: 6.2e6 }];
for (let seed = 1; seed < 2000 && worlds.length < 6; seed++) { const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 }); for (const b of s.bodies) if (b.make === 'sea' && worlds.length < 6) { const planet = livingPlanet(s, b); if (wet(planet)) worlds.push({ name: `${seed} ${b.id}`, planet, radiusM: b.radius }); } }
it('on every world with land one stands over the sea, in low sun, from wherever one looks', () => {
  let easy = 0, all = 0; for (const { name, planet, radiusM } of worlds) {
    const height = groundHeight(world(landOf(planet)!, radiusM), finestLevel(radiusM)), told: string[] = [];
    for (const sun of [[1, 0, 0], [-.6, .75, .28]] as V3[]) for (const near of [[1, 0, 0], [0, -1, .1], [-.7, .1, .7]] as V3[]) {
      const t = performance.now(), at = ashore({ near, sun, radiusM, planet, height })!, ms = performance.now() - t, h = height(at), l = Math.hypot(...sun), up = Math.asin(dot(at, sun) / l) * 180 / Math.PI; told.push(`${h.toFixed(0)} m sun ${up.toFixed(0)} in ${ms.toFixed(0)} ms`); expect(h, name).toBeGreaterThan(3); all++; if (up > LOW_SUN[0] && up < LOW_SUN[1]) easy++;
      expect(ashore({ near, sun, radiusM, planet, height })).toEqual(at);
    }
    console.log(`ASHORE ${name} water ${planet.water.toFixed(2)}: ${told.join('; ')}`);
  }
  expect(easy / all).toBeGreaterThan(.8);
}, 240000);
it('a world that is all sea has none, and a guess before the map is there is mostly right', () => {
  expect(ashore({ near: [1, 0, 0], sun: [0, 1, 0], radiusM: 6e6, planet: { ...WORLDS.wet, water: 1 } })).toBeNull();
  const p = WORLDS.wet, height = groundHeight(world(landOf(p)!, 6.2e6), 4), rough = roughly(p); let same = 0; for (let i = 0; i < 300; i++) { const z = 1 - 2 * (i + .5) / 300, r = Math.sqrt(1 - z * z), d: V3 = [r * Math.cos(2.4 * i), r * Math.sin(2.4 * i), z]; if (rough(d) > 0 === height(d) > 0) same++; } expect(same).toBeGreaterThan(270);
}, 120000);
