/** Where small finds stand when one flies through the universe (src/guide/nods/stand.ts). */
import { expect, it } from 'vitest';
import { steps } from '../../../../src/universe/time/clock';
import { writeFileSync } from 'node:fs';
import homes from '../../../../src/guide/nods/homes.json';
import { LONE, lonely, numbered, walk, hostOf, laidOn, lineAt, nodOn, site, type Ground } from '../../../../src/guide/nods/stand';
import { all, fits } from '../../../../src/guide/nods/rule';
import { makeSystem } from '../../../../src/universe/systems/make';
import { livingPlanet } from '../../../../src/kinds/planet/living/of-body';
import { outward } from '../../../../src/engine/worlds/system/index';

const systems = Array.from({ length: 1500 }, (_, i) => makeSystem({ seed: 1000 + 7919 * i, mass: 0.7 + (i % 7) / 10, age: 4.6, metals: 0 }));
it('are few, fit their world, and are the same when asked again', () => {
  const found = systems.flatMap(s => s.bodies.filter(b => b.kind !== 'star').flatMap(b => { const p = b.make === 'sea' ? livingPlanet(s, b) : null, n = nodOn(s, b, p); return n ? [{ s, b, n, p }] : []; })), worlds = systems.reduce((a, s) => a + s.bodies.length, 0);
  console.log('worlds', worlds, 'with a find', found.length, [...new Set(found.map(f => f.n.id))].join(' ')); expect(found.length).toBeGreaterThan(2); expect(found.length / worlds).toBeLessThan(0.01);
  for (const { s, b, n, p } of found) { expect(fits(n, hostOf(s, b, p))).toBe(true); expect(nodOn(makeSystem(s.spec), makeSystem(s.spec).bodies.find(x => x.id === b.id)!, p)?.id).toBe(n.id); expect(laidOn(s, b, n).find).toEqual({ id: n.id, address: `${s.spec.seed}/${b.id}` }); }
});
it('stand on even dry ground, or on the line of the water, and stay away where there is none', () => {
  // A ball with steep ground in the north, and a sea on one side.
  const R = 5e6, g: Ground = { height: p => p.dir[2] > 0 ? 3000 * Math.sin(p.dir[0] * R / 40) : 5, water: p => p.dir[0] > 0.2 ? 0 : null }, land = all().find(n => n.id === 'long-table')!, shore = all().find(n => n.id === 'pegs')!;
  const a = site({ id: land.id, address: '5/b' }, 'b', R, g)!; expect(a.dir[2]).toBeLessThan(0); expect(a.dir[0]).toBeLessThanOrEqual(0.2); expect(a.height).toBe(5); expect(site({ id: land.id, address: '5/b' }, 'b', R, g)).toEqual(a);
  const c = site({ id: shore.id, address: '5/b' }, 'b', R, g)!; expect(Math.abs(c.dir[0] - 0.2) * R).toBeLessThan(2); expect(c.dir[0]).toBeLessThanOrEqual(0.2);
  expect(site({ id: land.id, address: '5/b' }, 'b', R, { height: p => 3000 * Math.sin(p.dir[0] * R / 40), water: () => null })).toBeNull(); expect(site({ id: shore.id, address: '5/b' }, 'b', R, { height: () => 5, water: () => null })).toBeNull();
});
it('come nearer from day to day, by the clock alone: once a day, the same after a jump, and only the stones', () => {
  const l = { line: 'finds slow-stones', find: { id: 'slow-stones', address: '5/b' } }, at = (h: number) => lineAt(l, steps(h * 3600)), n = (q: string) => Number(/days=(\d+)/.exec(q)?.[1] ?? 0);
  const hours = Array.from({ length: 24 * 6 }, (_, h) => n(at(h))), moves = hours.filter((x, i) => i && x !== hours[i - 1]).length; expect(moves).toBe((hours.at(-1)! - hours[0]! + 48) % 48); expect([5, 6]).toContain(moves); expect(at(100)).toBe(at(100));
  expect(n(at(24 * 48 + 30))).toBe(n(at(30))); expect(n(at(-30))).toBeGreaterThan(40); expect(lineAt({ line: 'finds ranks' }, steps(1e7))).toBe('finds ranks');
});
const planetOf = (s: Parameters<typeof livingPlanet>[0], b: Parameters<typeof livingPlanet>[1]) => b.make === 'sea' ? livingPlanet(s, b) : null;
it.runIf(process.env.NOD_HOMES)('writes the homes', () => { const o: Record<string, unknown> = {}; for (const id of LONE) o[id] = walk(id, planetOf); writeFileSync(new URL('../../../../src/guide/nods/homes.json', import.meta.url), `${JSON.stringify(o)}\n`); console.log('LOG', JSON.stringify(o)); }, 600_000);
it('have one home each, by the walk of the rule, on a world that fits or on a way round its sun', () => {
  for (const id of LONE) {
    const h = (homes as Record<string, { seed: number; body?: string }>)[id]!; expect(h, id).toEqual(walk(id, planetOf)); const s = numbered(h.seed), far = lonely(s, 'near', outward(s));
    if (h.body) { const b = s.bodies.find(x => x.id === h.body)!; expect(nodOn(s, b, planetOf(s, b))?.id).toBe(id); expect(far).toEqual([]); } else { expect(far).toHaveLength(1); expect(far[0]!.way!.a).toBeGreaterThan(1e10); expect(far[0]!.line).toContain(id); }
  }
  expect(lonely(numbered(1), 'near', outward(numbered(1)))).toEqual([]);
}, 600_000);
