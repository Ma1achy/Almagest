import { expect, it } from 'vitest';
import { Ground, Growth, HERBS } from '../../../../../../src/makers/life/flora/sites/grown';
import { livingPlanet } from '../../../../../../src/makers/land/planet-sites/living/of-body';
import { placed, systemFrame } from '../../../../../../src/session/star-systems/scene';
import { WORLDS, wet } from '../../../../../../src/makers/land/planet-sites/living/record';
import { globeOf } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { keyOf } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { level, levelAt } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { steps } from '../../../../../../src/universe/time/clock';
import { periodOf } from '../../../../../../src/universe/systems/record';
import { makeSystem } from '../../../../../../src/universe/systems/make';

const R = 6e6, still = { ...WORLDS.wet, still: true, day: 10 * 86164 };
it('the star of a world that keeps one face to it stands over the first axis all year, to some degrees on an oval orbit', () => {
  let seen = 0;
  for (let seed = 1; seed < 400 && seen < 4; seed++) {
    const s = makeSystem({ seed, mass: 0.3, age: 4.6, metals: 0 }), frame = systemFrame(s, sceneFrame(1), [1, 1, 1]); for (const b of s.bodies) if (b.make === 'sea' && b.kind === 'planet') { const p = livingPlanet(s, b); if (!p.still || !wet(p)) continue; seen++;
      let least = 1; const mean = [0, 0, 0], year = periodOf(s, b.id), n = 48; for (let k = 0; k < n; k++) { const all = placed(s, frame, steps(Math.round(year * k / n)), null, 32).spheres, w = all.find(x => x.id === b.id)!, /* Its own, not the first of the system. */ sun = all.find(x => x.id === b.about)!, v = sun.position.map((x, i) => x - w.position[i]!), l = Math.hypot(...v), A = w.spin!.axes!, to = [0, 1, 2].map(r => (v[0]! * A[3 * r]! + v[1]! * A[3 * r + 1]! + v[2]! * A[3 * r + 2]!) / l); least = Math.min(least, to[0]!); to.forEach((x, i) => { mean[i]! += x / n; }); }
      expect(least, `${seed} ${b.id}`).toBeGreaterThan(0.95);
      expect(mean[0]! / Math.hypot(...mean), `${seed} ${b.id}`).toBeGreaterThan(0.97); } }
  expect(seen).toBeGreaterThan(0);
});
it('its warmth goes by the height of the star, with the same mean, and every other world keeps its own', () => {
  let all = 0, n = 0; for (let i = 0; i < 4000; i++) { const z = 1 - 2 * (i + 0.5) / 4000, q = Math.sqrt(1 - z * z), a = 2.399963 * i; all += levelAt(still, [q * Math.cos(a), q * Math.sin(a), z]); n++; } expect(all / n).toBeCloseTo(still.warmth, 0);
  expect(levelAt(still, [1, 0, 0]) - levelAt(still, [-1, 0, 0])).toBeGreaterThan(30); expect(levelAt(WORLDS.wet, [0.6, 0, 0.8])).toBe(level(WORLDS.wet, 0.8)); expect(keyOf(still, R)).not.toBe(keyOf({ ...still, still: undefined }, R));
});
it('nothing green stands where the star never rises, and there is some where it does', () => {
  const count = (warmth: number, day: boolean) => { const planet = { ...still, warmth, pressure: 5e5 }, g = new Growth({ planet, radiusM: R, globe: globeOf(planet, R) }); let n = 0, places = 0; for (let k = 0; k < 4000 && places < 5; k++) { const face = k % 6, x = ((k * 0.61803) % 1 - 0.5) * 1.5 * R, y = ((k * 0.41421) % 1 - 0.5) * 1.5 * R, d = g.causes.dir(face, x, y); if (day ? d[0] < 0.4 : d[0] > -0.2) continue; const h = g.causes.at(face, x, y); if (h.h < 10 || h.bank < 30) continue; places++; const G = new Ground(g, face, { high: () => 0, deep: () => 0 }); for (const _ of G.trees(x, y, x + 40, y + 40)) n++; HERBS.forEach((_, q) => { for (const p of G.plants(q, 0, x, y, x + 4, y + 4)) { void p; n++; } }); } expect(places).toBe(5); return n; };
  expect(count(300, false)).toBe(0); expect(count(288, true)).toBeGreaterThan(20);
});
