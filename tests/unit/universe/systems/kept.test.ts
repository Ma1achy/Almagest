import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import accepted from '../../../../src/ui/universe/accepted.json';
import { PLACES } from '../../../../src/ui/place/index';
import { livingPlanet } from '../../../../src/kinds/planet/living/of-body';
import { placed, systemFrame } from '../../../../src/engine/worlds/system/index';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { KEPT } from '../../../../src/universe/systems/kept';
import { keptAs, makeSystem } from '../../../../src/universe/systems/make';
import type { V3 } from '../../../../src/universe/systems/record';
import SUMS from './sums.json';
import TABLES from './tables.json';

/** Places that came later have tests of their own. */
const SEEN = PLACES.filter(p => p.id in SUMS);
/** Of every system that a visitor can be led to by name: its whole record, its worlds and what is drawn of it from two places, as the maker of commit bf76037e6 had them, with these changes since: seas have moving plates, every world has its land and air from any distance, det.ts gives the last digit, a world that goes round a star has its sky (year, day, lean and suns), and a small body has the shape, stuff, colour and centre of mass of its own kind. */
const say = (x: unknown) => JSON.stringify(x, (k, v: unknown) => k === 'moon' || k === 'land' && typeof v === 'number' ? undefined : typeof v === 'bigint' ? String(v) : v);
it('systems that people were led to are the same to the last bit, planets, moons, ground and picture', () => {
  expect(Object.keys(SUMS).filter(id => !PLACES.some(p => p.id === id))).toEqual([]);
  for (const p of SEEN) {
    const { at, bent: _b, ...spec } = p.system, s = makeSystem(spec), f = systemFrame(s, sceneFrame(1), at); void _b;
    // Holes and young discs are made by laws nobody changed, and their pictures' tables differ in the last bits between machines: their records count to ten digits here, and what is drawn of them in the next test.
    const plain = spec.fed || spec.birth, out = plain ? JSON.stringify([s, f.radius], (_, v: unknown) => typeof v === 'number' ? Number(v.toPrecision(10)) : v) : say([s, f.radius, s.bodies.filter(b => b.kind !== 'star').map(b => livingPlanet(s, b)), ...[null, [1e11, 2e10, 3e10] as V3].map(e => placed(s, f, 123456789012345n, e).spheres), s.bodies.map(b => b.id)]);
    expect(createHash('sha256').update(out).digest('hex').slice(0, 16), p.id).toBe((SUMS as Record<string, string>)[p.id]);
  }
});
it('every accepted system is one of them', () => { for (const p of PLACES) if (p.id in accepted && !p.system.fed && !p.system.birth) { const { at: _a, bent: _b, ...spec } = p.system; void _a; void _b; expect(KEPT[keptAs(spec)], p.id).toBeDefined(); } });
/** All numbers of a thing in order, tables too, and its words. */
function* told(x: unknown): Generator<number | string> { if (typeof x === 'number') yield x; else if (typeof x === 'string' || typeof x === 'bigint') yield String(x); else if (ArrayBuffer.isView(x)) yield* x as unknown as Iterable<number>; else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (!Array.isArray(x)) yield k; yield* told(v); } }
/** How many numbers, their words, and 32 sums over stretches of them: a number moved by more than the last digits moves its sum. */
function gist(x: unknown): { n: number; words: string; sums: number[] } {
  const all = [...told(x)], v = all.filter((q): q is number => typeof q === 'number'), sums = Array.from({ length: 32 }, () => 0), words = createHash('sha256').update(all.filter(q => typeof q === 'string').join(' ')).digest('hex').slice(0, 16);
  v.forEach((q, i) => { const k = Math.floor(32 * i / v.length); sums[k]! += (Number.isFinite(q) ? Math.sign(q) * Math.log1p(Math.abs(q)) : 7) * (1 + i % 7 / 10); }); return { n: v.length, words, sums: sums.map(q => Number(q.toPrecision(12))) };
}
it('holes and young discs are drawn from the same tables, to a part in ten million', () => {
  for (const p of SEEN) {
    if (!p.system.fed && !p.system.birth) continue;
    const { at, bent: _b, ...spec } = p.system, s = makeSystem(spec), f = systemFrame(s, sceneFrame(1), at), got = gist(placed(s, f, 123456789012345n, [1e11, 2e10, 3e10]).spheres), was = (TABLES as Record<string, ReturnType<typeof gist>>)[p.id]!; void _b;
    expect(got.n, p.id).toBe(was.n); expect(got.words, p.id).toBe(was.words); got.sums.forEach((q, i) => expect(Math.abs(q - was.sums[i]!), `${p.id} ${i}`).toBeLessThan(1e-7 * (1 + Math.abs(was.sums[i]!))));
  }
});
