import { describe, expect, it } from 'vitest';
import { onSite } from '../../../src/engine/scene';
import { bulk } from '../../../src/fauna/plans/anatomy';
import { DESIGNS, body } from '../../../src/fauna/plans/bodies';
import { wear } from '../../../src/fauna/plans/cover';
import { Scene } from '../../../src/fauna/plans/kit';
import { limbs } from '../../../src/fauna/plans/anatomy';
import { strike } from '../../../src/fauna/plans/stance';
import { dressed, filmOf, hairWords, plateWords, skinWords, type Being, type Fine } from '../../../src/fauna/plans/words';
import { kind } from '../../../src/engine/kind';
import { animalAt } from '../../../src/fauna/kind';
import { alienAnimal } from '../../../src/kinds/alien-animal/index';
import { steps } from '../../../src/universe/clock';
import { posed } from '../engine/pose';
import old from './alien-bodies.old.json';

const place = onSite(0, [0, 0, 0], 0).place, OLD = old as unknown as Record<string, { cell: number; n: number; nt: number; V: number; c: number[]; lo: number[]; hi: number[] }>;
describe('the bodies of the designs', () => {
  it('has all thirty-six, and the sixteen that were drawn out', () => { expect(Object.keys(DESIGNS).filter(n => n.startsWith('first ')).length).toBe(36); expect(Object.keys(DESIGNS).filter(n => DESIGNS[n]!.coat).length).toBe(16); });
  it('grows them as the old program did: the same points, triangles, room and volume', () => {
    for (const [id, o] of Object.entries(OLD)) { const S = body(id, o.cell).S, B = bulk(S); expect([S.n, S.nt], id).toEqual([o.n, o.nt]); expect(Math.abs(B.V / o.V - 1), id).toBeLessThan(1e-6); for (const [a, b] of [[B.c, o.c], [B.lo, o.lo], [B.hi, o.hi]] as const) a.forEach((v, k) => expect(Math.abs(v - b[k]!), id).toBeLessThan(1e-5 * Math.max(1, o.cell))); }
  }, 300_000);
});

/** The kind with its jobs grown coarse, so that a test is over in seconds. */
const FINE: Fine = { cell: 5, hairs: 0.0005 };
const coarse = kind({ ...alienAnimal, id: 'alien-animal', jobs: Object.fromEntries(Object.entries(alienAnimal.jobs!).map(([n, j]) => [n, { ...j, run: (f: { being: Being }) => (n.startsWith('skin') ? skinWords : n.startsWith('hair') ? hairWords : plateWords)(f.being, FINE, 1) }])) } as typeof alienAnimal);
/** Every corner the shader puts out, a few hundred of them, beside the makers' own. */
function beside(being: Being, mesh: number, t: number): { off: number; turn: number; n: number } {
  const film = being.pose === 'clip' ? filmOf(being.design)! : undefined, item = { ...animalAt(1, place, being), pieces: [{ number: 0 }], groups: undefined }, got = posed(coarse, item, 3, 1, 700, mesh, steps(t))[0]!;
  const d = dressed(being, FINE), plan = body(JSON.stringify([being.design, undefined, undefined, undefined, FINE.cell, false])).P, sc = new Scene(), coat = DESIGNS[being.design]!.coat!;
  const s = film ? (() => { let q = film.pose(0); for (let i = 1; i <= Math.round(t * 24); i++) q = film.pose(i / 24); return q; })() : undefined, L = strike(plan, limbs(plan), s ? s.s as never : DESIGNS[being.design]!.poses[being.pose]);
  // Its triangles, without the scales' list: then they are drawn out by the maker.
  const R = { P: plan, S: body(JSON.stringify([being.design, undefined, undefined, undefined, FINE.cell, false])).S, B: body(JSON.stringify([being.design, undefined, undefined, undefined, FINE.cell, false])).B };
  wear(sc, R, coat, L, { seed: 1, hairs: FINE.hairs, dust: 0, wet: 0, glow: DESIGNS[being.design]!.glow, soil: DESIGNS[being.design]!.soil });
  const scales = d.plates.length ? sc.mesh.findIndex(m => m.nt === 60 * d.plates.length) : -1, list = mesh === 2 ? [sc.mesh[scales]!] : sc.mesh.filter((_, i) => i !== scales), r = sc.rods; let off = 0, turn = 0, n = 0;
  const count = mesh === 1 ? 18 * r.reduce((a, x) => a + x.n, 0) : 3 * list.reduce((a, m) => a + m.nt, 0), step = Math.ceil(count / 700);
  got.forEach((c, k) => {
    const v = k * step;
    if (mesh === 1) { let i = Math.floor(v / 18), x = 0; while (i >= r[x]!.n) i -= r[x++]!.n; const slip = Math.floor(v % 18 / 6), q = r[x]!.p, a = [0, 1, 2].map(j => q[12 * i + 3 * slip + j]!), b = [0, 1, 2].map(j => q[12 * i + 3 * slip + 3 + j]!), far = [2, 3, 5].includes(v % 6), m = far ? b : a, w = r[x]!.w[i]! * [1, 0.92, 0.66, 0.08][slip + +far]!; off = Math.max(off, Math.abs(Math.hypot(...c.p.map((p, j) => p - m[j]!)) - w)); n++; return; }
    let i = Math.floor(v / 3), m = 0; while (i >= list[m]!.nt) i -= list[m++]!.nt; const M = list[m]!, j = M.f.a[3 * i + v % 3]!;
    off = Math.max(off, Math.hypot(...c.p.map((p, k) => p - M.p.a[3 * j + k]!))); turn = Math.max(turn, 1 - c.n.reduce((a, x, k) => a + x * M.q.a[3 * j + k]!, 0)); n++;
  });
  return { off, turn, n };
}
describe('an imagined animal in the shader', () => {
  it('stands where the makers put every corner, hair and scale', () => {
    for (const [design, pose, mesh] of [['threestep', 'alert', 0], ['threestep', 'alert', 2], ['glazier', 'watch', 1], ['twain', 'stand', 0], ['weir', 'comb', 1]] as const) { const o = beside({ design, pose }, mesh, 0); expect(o.n, design).toBeGreaterThan(300); expect(o.off, `${design} ${mesh}`).toBeLessThan(design === 'weir' ? 2e-3 : 1.5e-4); expect(o.turn, design).toBeLessThan(1e-3); }
  }, 300_000);
  it('moves as in the makers\' film', () => {
    const o = beside({ design: 'threestep', pose: 'clip' }, 0, 2); expect(o.off).toBeLessThan(0.05);
  }, 300_000);
});
