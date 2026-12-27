/** Ground of worlds that a seed made (engine/worlds/grown.ts, kinds/planet/land/inside.ts): each has the law of its causes, laid out by its own seed. */
import { expect, it } from 'vitest';
import { groundLaw, noon, tide } from '../../../../src/engine/worlds/grown';
import { FIRST, insideOf } from '../../../../src/kinds/planet/land/inside';
import { world, sheet, BOTTOM_M, TOP_M } from '../../../../src/kinds/planet/land/ground/relief';
import { places, turnOf } from '../../../../src/universe/systems/orbits/orbit';
import { makeSystem } from '../../../../src/universe/systems/make';
import type { Body, StarSystem } from '../../../../src/universe/systems/record';

const all: [StarSystem, Body][] = Array.from({ length: 400 }, (_, i) => makeSystem({ seed: 1000 + 7 * i, mass: 0.6 + (i % 9) * 0.1, age: 0.5 + (i % 11), metals: 0 })).flatMap(s => s.bodies.filter(b => ['rock', 'ice', 'cloud'].includes(b.make) && b.radius > 2.5e5).map(b => [s, b] as [StarSystem, Body]));
it('gives every solid world a ground that follows from its causes', () => {
  const count: Record<string, number> = {}; for (const [s, b] of all) { const g = groundLaw(s, b, 3.9), k = `${b.make} ${b.kind}: ${g?.grown ?? 'dry'}`; count[k] = (count[k] ?? 0) + 1; if (g) { expect(Number.isFinite(g.star.flux) && g.star.radius > 0 && g.age > 0, `${s.spec.seed} ${b.id}`).toBe(true); } if (b.make === 'ice') expect(g!.grown).toBe('ice'); if (b.make === 'cloud') expect(g!.grown).toBe('lava'); if (g?.grown === 'magma') expect(noon(g.star)).toBeGreaterThan(2100); if (g?.grown === 'io') expect(tide(s, b)).toBeGreaterThan(0.8); }
  console.log(JSON.stringify(count)); expect(Object.keys(count).some(k => /magma|lava/.test(k) && k.startsWith('rock'))).toBe(true);
});
it('knows which way the star of a locked world stands', () => {
  const [s, b] = all.find(([s, b]) => b.locked && b.kind === 'planet' && ['lava', 'magma'].includes(groundLaw(s, b, 3)?.grown ?? '') && b.make === 'rock')!, t = 0n as never, where = places(s, t), p = where.get(b.id)!, q = where.get(b.about!)!, to = [0, 1, 2].map(i => q[i]! - p[i]!), l = Math.hypot(...to), [x] = turnOf(s, b, t);
  expect(x.reduce((a, v, i) => a + v * to[i]! / l, 0)).toBeGreaterThan(0.98);
});
it.each(['ice', 'lava', 'magma', 'io', 'moon'] as const)('%s: other seeds lay it out otherwise, between the bounds, without a hole in the numbers', grown => {
  const made = { grown, radiusM: 2.6e6, gravity: 2, age: grown === 'moon' ? 3.9 : 0.05, star: { T: 5200, flux: 3e5, radius: 0.0874 }, axis: [1, 0, 0] as [number, number, number] }, h = [3, 4].map(seed => [0, 1, 2, 3, 4, 5].flatMap(f => [...sheet(world({ seed, gravity: 2, oldestGyr: 3.9, made }, 2.6e6), f, 0, 0, 0, 33, 33).h]));
  for (const a of h) for (const x of a) expect(x > BOTTOM_M && x < TOP_M).toBe(true); expect(h[0]!.some((x, i) => Math.abs(x - h[1]![i]!) > 50)).toBe(true);
});
it('lays a dry world out by its seed, and keeps the records that are like Mars as they are', () => {
  expect(world({ seed: 9, gravity: 3.71, oldestGyr: 3.9 }, 3.39e6).inside).toBe(FIRST); expect(FIRST.shields.length).toBe(5); expect(FIRST.shields[0]!.height).toBe(15500); expect(FIRST.swells[0]!.at[0]).toBeCloseTo(-0.633, 2);
  const some = Array.from({ length: 40 }, (_, i) => insideOf(i + 1, 3.71)), small = Array.from({ length: 40 }, (_, i) => insideOf(i + 1, 1));
  expect(new Set(some.map(l => l.low.map(x => x.toFixed(2)).join())).size).toBe(40); expect(new Set(some.map(l => l.shields.length)).size).toBeGreaterThan(4); for (const l of small) { expect(l.swells).toEqual([]); expect(l.shields).toEqual([]); expect(l.rift).toBeNull(); }
  for (let i = 0; i < 6; i++) { const h = [0, 1, 2, 3, 4, 5].flatMap(f => [...sheet(world({ seed: 9, gravity: 3.71, oldestGyr: 3.9, inside: i + 1 }, 3.39e6), f, 0, 0, 0, 33, 33).h]); expect(Math.min(...h)).toBeGreaterThan(BOTTOM_M); expect(Math.max(...h)).toBeLessThan(TOP_M); }
});
