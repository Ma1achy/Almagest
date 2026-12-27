import { expect, it } from 'vitest';
import { show } from '../../../../../src/makers/fauna/beasts/cast';
import { Scene } from '../../../../../src/makers/fauna/plans/kit';
import { beastOf } from '../../../../../src/makers/fauna/plans/words';
import { REEF, swims } from '../../../../../src/makers/fauna/reef/index';
import old from './animals.reference.json';

/** Written by the old programs (cloud/alien-beasts: beasts of seeds 1, 4 and 9 on a plain; cloud/reef-life, swim.ts: every swimmer): points, triangles, and the mean and the mean square of places, slopes and colours. */
interface Skin { nv: number; nt: number; place: number[]; way: number[]; colour: number[] }
type Mesh = { nv: number; nt: number; p: { a: ArrayLike<number> }; q: { a: ArrayLike<number> }; c: { a: ArrayLike<number> } };
const OLD = old as unknown as Record<string, Skin & { skin?: Skin; hair?: { n: number; p: number; w: number } | null; size: number }>;
const told = (M: Mesh, size = 1, paint = 1): Skin => { const s = (a: ArrayLike<number>, z: number) => [0, 1, 2].flatMap(c => { let v = 0, w = 0; for (let i = 0; i < M.nv; i++) { v += a[3 * i + c]! * z; w += (a[3 * i + c]! * z) ** 2; } return [v / M.nv, w / M.nv]; }); return { nv: M.nv, nt: M.nt, place: s(M.p.a, size), way: s(M.q.a, 1), colour: s(M.c.a, paint) }; };
const same = (a: Skin, b: Skin, what: string) => { expect([a.nv, a.nt], what).toEqual([b.nv, b.nt]); for (const k of ['place', 'way', 'colour'] as const) a[k].forEach((v, i) => expect(Math.abs(v - b[k][i]!), `${what}, ${k} ${i}`).toBeLessThan(2e-6)); };

it.each([1, 4, 9])('grows the beast of seed %i as the old program did, with its hair', seed => {
  const g = beastOf({ home: { seed, g: 1, air: 1.2, T: 14, wet: 0.65, wind: 0.2, star: 5600, light: 1 } as never, seed }), sc = new Scene(), was = OLD[`beast ${seed}`]!; show(sc, g, g.ask, { cell: 0.02, hairs: 9000, wide: 0.32 / 800 });
  expect(g.size).toBeCloseTo(was.size, 9); same(told(sc.mesh[0]! as never, g.size), was.skin!, 'skin');
  const r = sc.rods[0]; expect(r?.n ?? 0).toBe(was.hair?.n ?? 0); if (r && was.hair) { let p = 0, w = 0; for (let i = 0; i < 12 * r.n; i++) p += r.p[i]! * g.size; for (let i = 0; i < r.n; i++) w += r.w[i]! * g.size; expect(p / r.n).toBeCloseTo(was.hair.p, 4); expect(w / r.n).toBeCloseTo(was.hair.w, 6); }
}, 300_000);
it('has every swimmer of the reef', () => { expect(Object.keys(OLD).filter(k => !k.startsWith('beast ')).sort()).toEqual([...REEF].sort()); });
it.each([...REEF])('shapes the %s as the old program did', kind => { same(told(swims({ kind, seed: 1, phase: 0.3, turn: ['jelly', 'ray', 'turtle', 'whale'].includes(kind) ? 0 : 0.2 }, 2).mesh[0]! as never, 1, 2), OLD[kind]!, kind); });
