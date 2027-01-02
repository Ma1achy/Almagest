import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { atOnce } from '../../../../../../../src/core/workers/steps';
import { historyOwed, historySteps, holdHistory, plateHistory } from '../../../../../../../src/makers/land/planet-sites/living/crust-fields';
import { atAge, crustCause, heatOf, type Crust } from '../../../../../../../src/makers/land/planet-sites/living/crust';
import { GLOBE_SIDE, globeSteps, readAt, type Globe } from '../../../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS, type Planet } from '../../../../../../../src/makers/land/planet-sites/living/record';
import { globeOf, livingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { OLD_LANDS, livingPlanet } from '../../../../../../../src/makers/land/planet-sites/living/of-body';
import { belowMaps } from '../../../../../../../src/kinds/land/planet/maps/below';
import type { Vector3 } from '../../../../../../../src/core/physics/light/sunlight';
import { makeSystem } from '../../../../../../../src/universe/systems/make';

const R = 6.371e6, round = (n: number): Vector3[] => Array.from({ length: n }, (_, i) => { const z = 1 - (2 * i + 1) / n, a = i * 2.399963, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
// source: this planet as the solved climate has it (3922090e5, with rain that piles into no one cell, and rivers of 5228c7818 that flow by it): its coasts are the old ones to the last bit, and warmth, rain, wind and what flows from them are the climate's.
it('leaves a planet without a crust as it was, to the last bit', () => {
  const g = globeOf(WORLDS.wet as Planet, R), h = createHash('sha256'); expect(g.crust).toBeUndefined();
  for (const k of ['warmth', 'rain', 'rivers', 'lakes', 'start', 'list', 'moist', 'flows'] as const) h.update(new Uint8Array(g[k].buffer)); expect(h.digest('hex').slice(0, 16)).toBe('4b67daf4401ee105');
});
it('gives a world heat by its mass and age, and by its seed one great land or many', () => {
  const at = (gravity: number, age: number) => heatOf({ gravity, age }); expect(at(9.81, 4.5)).toBeCloseTo(.092, 3); expect(at(9.81, 1)).toBeGreaterThan(1.6 * at(9.81, 4.5)); expect(at(3.7, 4.5)).toBeLessThan(.04);
  const grains = Array.from({ length: 200 }, (_, seed) => crustCause({ ...WORLDS.wet, seed } as Planet).grain); expect(Math.min(...grains)).toBeLessThan(.6); expect(Math.max(...grains)).toBeGreaterThan(2.5); for (const g of grains) expect(g >= .45 && g <= 3).toBe(true);
});
describe('a world with a crust', () => {
  let planet: Planet, g: Globe, c: Crust; const places = round(12000);
  beforeAll(() => {
    const p = { ...WORLDS.wet, seed: 5 } as Planet;
    planet = { ...p, tectonics: crustCause(p) };
    let slices = 0;
    const steps = globeSteps(planet, R);
    for (;;) {
      const next = steps.next();
      if (next.done) { g = next.value; break; }
      slices++;
    }
    expect(slices).toBeGreaterThan(10);
    c = g.crust!;
  });
  it('has the share of land that its water leaves, chains, shelves and an old floor that lies deep', () => {
    const h = places.map(d => readAt(c.h, c.n, d)), land = h.filter(x => x > 0); expect(land.length / h.length).toBeCloseTo(1 - planet.water, 1); expect(Math.max(...h)).toBeGreaterThan(4000); expect(Math.min(...h)).toBeLessThan(-6000); expect(h.filter(x => x < 0 && x > -200).length / h.length).toBeGreaterThan(.008);
    const deep = (from: number, to: number) => { const l = places.filter(d => { const a = readAt(c.floorAge, c.n, d); return a > from && a < to && readAt(c.thickKm, c.n, d) < 3; }).map(d => readAt(c.h, c.n, d)); return l.reduce((a, b) => a + b, 0) / l.length; }; expect(deep(0, 10)).toBeGreaterThan(deep(100, 160) + 1500);
  });
  it('fills no shut basin with the sea', () => {
    const b = g.basins!, W = GLOBE_SIDE + 1; expect(b.level.length).toBeGreaterThan(1); for (const l of b.level.slice(1)) expect(l === -1 || l > 0).toBe(true);
    for (let f = 0; f < 6; f++) { const s = livingSheet({ planet, radiusM: R, globe: g }, f, 1, 0, 0, 129, 129); for (let i = 0; i < s.h.length; i++) { expect(Number.isFinite(s.h[i]!)).toBe(true); const x = Math.round(i % 129 * GLOBE_SIDE / 128), y = Math.round(Math.floor(i / 129) * GLOBE_SIDE / 128); if (b.shut[(f * W + y) * W + x] && b.at[(f * W + y) * W + x]) expect(s.h[i]!, `face ${f}, ${x} ${y}`).toBeGreaterThan(0); } }
  });
  it('gives its maps, whose numbers are in their scales', () => {
    const maps = belowMaps({ planet, radiusM: R, globe: g }), of = (id: string) => maps.find(m => m.id === id)!; expect(maps.map(m => m.id)).toEqual(['plates', 'active', 'quakes', 'floor-age', 'folded', 'uplift', 'fires', 'crust', 'heat']); expect(belowMaps({ planet: WORLDS.wet as Planet, radiusM: R })).toEqual([]);
    const p = of('plates'), n = (p.scale as { count: number }).count; for (const d of places.slice(0, 2000)) { const k = p.read(d); expect(Number.isInteger(k) && k >= 0 && k < n).toBe(true); expect(Math.hypot(...p.way!(d))).toBeLessThan(p.fastest! * 1.001); expect(p.says!(d)).toMatch(/mm a year$/); }
    expect(new Set([...p.edges!.all()].map(e => e.kind))).toEqual(new Set([0, 1, 2])); expect([...of('fires').spots!.all()].length).toBeGreaterThan(50); for (const d of places) { const a = of('active').read(d); expect(a >= 0 && a <= 5).toBe(true); }
    expect(new Set(places.map(d => of('active').read(d))).size).toBeGreaterThan(4);
  });
  it('carries lands with their plates between two kept times', () => {
    holdHistory(c, atOnce(historySteps(historyOwed(c)!)));
    const l = plateHistory(c), a = l[4]!, b = l[5]!, mid = (a.ago + b.ago) / 2; expect(a.ago - b.ago).toBe(40); let same = 0, whole = 0;
    for (const d of places.slice(0, 3000)) { const x = atAge(c, d, mid), y = atAge(c, d, a.ago), z = atAge(c, d, b.ago); expect(Number.isFinite(x.h) && x.plate >= 0).toBe(true); if (y.plate === z.plate) { whole++; if (x.plate === y.plate) same++; } } expect(same / whole).toBeGreaterThan(.97);
    expect(l[l.length - 1]!.ago).toBe(0); expect(l[0]!.ago).toBeGreaterThan(400);
  });
});

it('digs no trench far from where plates meet', () => {
  const p = { ...WORLDS.wet, seed: 4 } as Planet, c = globeOf({ ...p, tectonics: crustCause(p) }, R).crust!, w = c.n + 1; let deepest = 0, looked = 0;
  for (let f = 0; f < 6; f++) for (let j = 4; j < w - 4; j++) for (let i = 4; i < w - 4; i++) {
    const o = (f * w + j) * w + i; if (c.edgeKm[o]! < 500) continue;
    let open = true; for (let b = -4; b <= 4 && open; b++) for (let a = -4; a <= 4; a++) if (c.thickKm[o + b * w + a]! > 2) { open = false; break; } if (!open) continue; looked++;
    const round = [o - 4, o + 4, o - 4 * w, o + 4 * w].map(k => c.h[k]!).sort((a, b) => a - b); deepest = Math.max(deepest, (round[1]! + round[2]!) / 2 - c.h[o]!);
  }
  expect(looked).toBeGreaterThan(5000); expect(deepest).toBeLessThan(1500);
});
it('keeps the old lands where places were chosen on them, and gives other wet worlds a crust', () => {
  let old = 0, other = 0; for (const seed of [594, 498, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) { const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 } as never); for (const b of s.bodies) { if (b.make !== 'sea') continue; const p = livingPlanet(s, b); if (OLD_LANDS.has(`${seed} ${b.id}`)) { old++; expect(p.tectonics, `${seed} ${b.id}`).toBeUndefined(); } else if (p.tectonics) other++; } }
  expect(old).toBeGreaterThan(0); expect(other).toBeGreaterThan(0);
});
