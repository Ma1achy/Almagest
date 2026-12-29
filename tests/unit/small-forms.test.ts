/** Shapes of small bodies from their causes (body/land/small.ts). */
import { expect, it } from 'vitest';
import { formOf, longOver, reach, shortestDay, waysRound, type SmallBody, type Sort } from '../../src/photometric/body/land/small';
import { pullOf } from '../../src/photometric/body/land/pull';
import { type Crater, exposure, gather } from '../../src/land-makers/planet-elements/ground/craters';
import { stuffOf } from '../../src/land-makers/planet-elements/small';
import { madeWorld, reachOf } from '../../src/photometric/body/land/made';
import { madePage } from '../../src/photometric/body/land/made-page';
import { isSmallBody, smallLook } from '../../src/photometric/body/small-bodies';
import { outward, placed, systemFrame } from '../../src/photometric/body/system';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { makeSystem } from '../../src/universe/systems/make';
import { places } from '../../src/universe/systems/orbit';
import { childOf, draw } from '../../src/core/chain';

const body = (i: number, radiusM: number, hours: number, o: Partial<SmallBody> = {}): SmallBody => ({ seed: childOf(5, 'world', i), radiusM, massKg: 4.18879 * radiusM ** 3 * (o.icy ? 500 : 2300), dayS: 3600 * hours, ageGyr: 4, from: 'belt', icy: false, ...o });
const many = (f: (i: number) => SmallBody, n = 300) => Array.from({ length: n }, (_, i) => f(i));
const count = (all: SmallBody[]) => all.reduce((n, b) => { const s = formOf(b).sort; n[s] = (n[s] ?? 0) + 1; return n; }, {} as Partial<Record<Sort, number>>);

it('puts the shortest day where it is seen: 2.2 hours for rock, under 6 for comets', () => {
  expect(shortestDay(4.18879 * 2250, 1) / 3600).toBeCloseTo(2.2, 2); expect(shortestDay(4.18879 * 500, 1) / 3600).toBeCloseTo(4.67, 2);
});
it('makes splinters, heaps, tops, two lobes and round ones where their causes are', () => {
  const small = count(many(i => body(i, 40, .5))), belt = count(many(i => body(i, 5000, 9))), fast = count(many(i => body(i, 800, 3.2))), comet = count(many(i => body(i, 2500, 13, { icy: true, from: 'comet' }))), great = count(many(i => body(i, 4e5, 9))), large = count(many(i => body(i, 9e4, 9)));
  console.log(JSON.stringify({ small, belt, fast, comet, large, great }));
  expect(small).toEqual({ 'one piece': 300 }); expect(great).toEqual({ round: 300 }); expect(Math.abs(comet['two lobes']! / 300 - .5)).toBeLessThan(.09); expect(large['two lobes'] ?? 0).toBeLessThan(4); expect(belt['two lobes']! / 300).toBeLessThan(.2); expect(belt.top).toBeUndefined(); expect(fast.top! / 300).toBeGreaterThan(.6);
}, 60000);
it('keeps the volume of its ball, and is the same body for the same seed', () => {
  const D = waysRound(2500);
  for (const b of [...many(i => body(i, 3000, 4 + 20 * draw(i, 'test.day')), 12), ...many(i => body(i, 2000, 14, { icy: true, from: 'comet' }), 12), ...many(i => body(i, 30, 1), 6)]) {
    const f = formOf(b), r = D.map(d => reach(f, d)); expect(Math.abs(r.reduce((a, x) => a + x ** 3 / D.length, 0) - 1), f.sort).toBeLessThan(.02); expect(formOf(b)).toEqual(f); expect(Math.min(...r)).toBeGreaterThan(.1); expect(Math.max(...r)).toBeLessThan(3.2);
  }
}, 60000);
it('is no longer than its turning lets it be: nothing flies off', () => {
  const out: string[] = [], D = waysRound(300); let lost = 0, all = 0;
  for (const b of [...many(i => body(i, 3000, 2.4 + 9 * draw(i, 'test.day')), 14), ...many(i => body(i, 2000, 5.5 + 12 * draw(i, 'test.day'), { icy: true, from: 'comet' }), 14)]) {
    const f = formOf(b), g = pullOf(d => b.radiusM * reach(f, d), b.massKg, b.dayS), off = D.filter(d => g.at(d).reduce((a, x, k) => a + x * d[k]!, 0) > 0).length; all += D.length; lost += off;
    out.push(`${f.sort} ${longOver(f).toFixed(1)} : 1, ${(b.dayS / 3600).toFixed(1)} h${off ? `, ${off} of 300 places where things fly off` : ''}`);
  }
  console.log(out.join('\n')); expect(lost / all).toBeLessThan(.002);
}, 90000);
it('lays the old craters where a ball is a ball, to the bit, and on a long body where its ground is', () => {
  const c: [number, number, number] = [6000, 5000, Math.sqrt(9000 ** 2 - 6000 ** 2 - 5000 ** 2)], law = { g: .5, ice: false, mars: false, wear: .6, dmin: 0 }, all = (far?: (d: [number, number, number]) => number) => { const out: Crater[] = []; gather(c, 700, 9000, exposure(3.6), law, 904, 60, out, far); return out; };
  const old = all(), same = all(() => 9000); expect(old.length).toBeGreaterThan(20); expect(same).toEqual(old);
  const long = (d: readonly number[]) => 9000 / Math.hypot(d[0]! / 1.7, d[1]! / .8, d[2]! / .75), tip: [number, number, number] = [long([1, 0, 0]), 0, 0], out: Crater[] = []; gather(tip, 700, 9000, exposure(3.6), law, 904, 60, out, long);
  expect(out.length).toBeGreaterThan(10); for (const k of out) { const l = Math.hypot(...k.c); expect(l / long(k.c.map(x => x / l))).toBeCloseTo(1, 9); }
});
it('makes pages of a body from its causes, whole ones, and as quickly as the old asteroids', () => {
  for (const b of [body(3, 3000, 7), body(4, 2500, 15, { icy: true, from: 'comet' }), body(9, 700, 3.1), body(2, 30, .4)]) {
    const kind = { small: b, stuff: stuffOf(b, 180) }, w = madeWorld(kind, b.radiusM), ends = reachOf({ made: kind })!, from = performance.now(); let n = 0;
    for (const level of [0, 2, 5]) for (const face of [0, 3, 4]) { const i = Math.floor(2 ** level * .4), p = madePage(w, face, level, i, i); n++; expect([...p.height].every(Number.isFinite)).toBe(true); expect(p.lowM).toBeGreaterThan(ends.bottom); expect(p.highM).toBeLessThan(ends.top); }
    console.log(`${formOf(b).sort} of ${b.radiusM} m, class ${kind.stuff}: ${((performance.now() - from) / n).toFixed(0)} ms a page`);
  }
}, 120000);
it('gives the small bodies of a generated system their ground, and lets them turn about the middle of their mass', () => {
  const twins: number[] = []; let moons = 0;
  for (let seed = 1; seed < 14; seed++) {
    const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 }), frame = systemFrame(s, sceneFrame(3), [1, 2, .1]), go = outward(s);
    for (const b of s.bodies.filter(isSmallBody)) {
      const middle = go(places(s, 0n).get(b.id)!), near = placed(s, frame, 0n, [middle[0] + 8 * b.radius, middle[1], middle[2]], 16).spheres.find(x => x.id === b.id)!, l = smallLook(s, b), a = near.spin!.axes!;
      expect(near.land, b.id).toBe(l.land); expect(near.reflects).toBe(l.reflects); if (b.kind === 'moon') moons++;
      const back = [0, 1, 2].map(q => near.position[q]! + [0, 1, 2].reduce((t, k) => t + l.form.mass[k]! * b.radius * a[3 * k + q]!, 0)); back.forEach((x, q) => expect(Math.abs(x - middle[q]!)).toBeLessThan(1e-3 * b.radius + 1e-4)); if (l.form.sort === 'two lobes') twins.push(Math.hypot(...l.form.mass));
      const far = placed(s, frame, 0n, [middle[0] + 900 * b.radius, middle[1], middle[2]], 16).spheres.find(x => x.id === b.id); expect(far?.land).toBeUndefined();
    }
  }
  // Two lobes alike balance where they join; most are not alike, and their middle lies in the greater one.
  console.log(`middle of the mass of two lobes, in radii from where they join: ${twins.map(x => x.toFixed(3)).join(' ')}`); expect(twins.length).toBeGreaterThan(2); expect(twins.filter(x => x > .05).length).toBeGreaterThan(twins.length / 2); expect(moons).toBeGreaterThan(5);
}, 60000);
