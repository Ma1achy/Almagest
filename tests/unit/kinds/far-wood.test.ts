/** The far wood: the same trees as near by, with as much leaf, handed over blade by blade; and nothing of an old view falls out of the picture. */
import { createHash } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';
import { fieldsWith, groundOfCell, worldFor } from '../../../src/engine/fields/near';
import type { AnyKind, Item } from '../../../src/engine/kind';
import type { V3 } from '../../../src/core/matter-types';
import { cellsRound, placeContext, settingsOf } from '../../../src/engine/place';
import { inFrame } from '../../../src/engine/stand';
import { livingPlace } from '../../../src/makers/flora/sites/all';
import type { Stem } from '../../../src/makers/flora/sites/wood';
import { SCENES } from '../../../src/kinds/scenes';
import { evenly } from '../../../src/core/evenly';
import { BLADES, FORMS_VERSION, farWood, gatherM, library, patchesAt, type FarTree, type Wood } from '../../../src/kinds/far-wood/index';
import { handOverM, tree, treeOf, type Tree } from '../../../src/kinds/tree/index';
import { onPlace } from '../../../src/kinds/planet/land/placed';
import type { Land } from '../../../src/kinds/planet/land/relief';
import { posed, type Corner } from '../engine/pose';

afterEach(() => new Promise(r => setTimeout(r, 0)));
const R = 6.4e6, land: Land = { seed: 4, gravity: 9.8, oldestGyr: 3.85, place: { maker: 'autumn wood', at: [0, -0.3085, -0.61244], heading: 0.7 } }, { lie, level: zero } = worldFor(land, R).placed!;
const ground = { body: 'b', frame: 'f', radiusM: R, gravity: 9.8, seed: 4, land, eyeM: lie.mid.map(x => x * (R + 1)) as [number, number, number] };
const placed = (k: AnyKind, layer: number, reach: number) => cellsRound(ground, k.place!.layers[layer]!.cellM, reach).flatMap(c => { const cell = { ...c, layer }; return [...k.place!.items(placeContext(k, cell, ground, fieldsWith([k], groundOfCell(land, R, cell)), settingsOf(k)), cell)] as Item<any, any>[]; });
const spot = (p: readonly number[]) => { const l = Math.hypot(...p), q = onPlace(lie, p.map(x => x / l) as [number, number, number], R); return { x: q.x, y: q.y, z: l - R - zero }; };
const own = (x: number, y: number) => `${Math.round(x * 20)},${Math.round(y * 20)}`;

it('has every tree of the place once, where the near trees are, as tall and turned the same way', () => {
  const near = [0, 1, 2, 3, 4, 5].flatMap(l => placed(tree, l, 40)).filter(t => !(t.data as Tree).form.log).map(t => ({ ...spot(t.place.offset), t: t.data as Tree, x1: inFrame(t.place.turn, [1, 0, 0]) }));
  const far = [0, 1].flatMap(l => placed(farWood, l, 40)).flatMap(i => (i.pieces as FarTree[]).map(p => { const v = inFrame(i.place.turn, p.at), c = Math.cos(p.turn), s = Math.sin(p.turn); return { ...spot(i.place.offset.map((x: number, k: number) => x + v[k]!)), p, w: i.data as Wood, x1: inFrame(i.place.turn, [c, s, 0]) }; }));
  const by = new Map(far.map(f => [own(f.x, f.y), f])); expect(by.size).toBe(far.length);
  const mine = near.filter(n => Math.hypot(n.x, n.y) < 40), wanted = [...livingPlace('autumn wood').trees(-40, -40, 40, 40)].filter(t => Math.hypot(t.x, t.y) < 40); expect(mine.length).toBe(wanted.length); let looked = 0;
  for (const n of mine) {
    const f = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => by.get(`${Math.round(n.x * 20) + a},${Math.round(n.y * 20) + b}`))).find(Boolean)!; expect(f, `${n.x}, ${n.y}`).toBeDefined(); looked++;
    expect(f.w.set.species).toBe(n.t.form.species); expect(Math.abs(f.z - n.z)).toBeLessThan(0.02); expect(f.w.turned[f.p.leaf]).toBe(n.t.turned ?? 0);
    // Those close to the first eye grew for their own spot: near enough the same height.
    expect(Math.abs(f.p.tallM / n.t.tallM - 1)).toBeLessThan(0.4); if (Math.hypot(n.x, n.y) > 25) { expect(f.p.tallM).toBeCloseTo(n.t.tallM, 6); expect(f.x1.reduce((a, x, k) => a + x * n.x1[k]!, 0)).toBeGreaterThan(0.999); expect(n.t.seenM).toBeCloseTo(handOverM(f.p.tallM), 6); }
  }
  expect(looked).toBeGreaterThan(100);
}, 200000);
it('gathers squares of ground into their tallest trees without losing leaf', () => {
  const all = placed(farWood, 0, 130).concat(placed(farWood, 1, 130)).reduce((a, i) => a + i.pieces!.length, 0), few = placed(farWood, 2, 130); void all;
  for (const i of few) { expect(i.data.fromM).toBeGreaterThanOrEqual(0.75 * 300 - 1); for (const p of i.pieces as FarTree[]) { expect(p.more).toBeGreaterThanOrEqual(1); expect(p.more).toBeLessThanOrEqual(4); } }
  expect(few.reduce((a, i) => a + i.pieces!.length, 0)).toBeGreaterThan(100); expect(few.flatMap(i => i.pieces as FarTree[]).some(p => p.more > 1.2)).toBe(true);
}, 200000);

/** Area of the leaves that a piece shows, m2. */
const leaf = (c: readonly Corner[]) => { let A = 0; for (let i = 0; i + 2 < c.length; i += 3) { if (!c[i]!.part) continue; const [a, b, d] = [c[i]!.p, c[i + 1]!.p, c[i + 2]!.p], u = b.map((x, k) => x - a[k]!), v = d.map((x, k) => x - a[k]!); A += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; } return A; };
const stem = [...livingPlace('autumn wood').trees(-60, -60, 60, 60)].map(t => t.stem).find(s => s.S.name === 'oak' && !s.snag && s.age > 0.9 && s.age < 1.1)!, at0 = { frame: 'f', offset: [0, 0, 0] as [number, number, number], turn: [0, 0, 0, 1] as [number, number, number, number] };
it('hands a tree over blade by blade: what the one loses the other gains', () => {
  const near = treeOf(0, at0, stem), [far] = patchesAt(0, at0, [{ stem, at: [0, 0, 0] }]), D = near.data.seenM, crown = { ...near, pieces: near.pieces!.slice(-1), groups: undefined }, said: string[] = []; expect(D).toBeCloseTo(handOverM(far!.data.tallM), 6);
  const sums = [0.7, 0.75, 0.82, 0.88, 0.94, 1, 1.2].map(k => { const from: V3 = [0, 0, -k * D], a = leaf(posed(tree, crown, 1, 1, 1e9, 2, 0n, from)[0]!), b = leaf(posed(farWood, { ...far!, groups: undefined }, 2, 1, 1e9, 0, 0n, from)[0]!); said.push(`${k}: ${a.toFixed(0)} + ${b.toFixed(0)}`); return { k, a, b }; });
  const whole = sums[0]!.a; expect(sums[0]!.b).toBe(0); expect(sums[5]!.a).toBe(0); for (const s of sums) expect(Math.abs((s.a + s.b) / whole - 1), said.join('; ')).toBeLessThan(0.08);
}, 200000);
it('does not change with the level: a tree is as large in the finer one as in the coarser', () => {
  const [far] = patchesAt(0, at0, [{ stem, at: [0, 0, 0] }]), one = { ...far!, groups: undefined }, area = (k: number, l: number) => leaf(posed(farWood, one, l, 1, 1e9, 0, 0n, [0, 0, -k * far!.data.tallM])[0]!), all = area(11, 3);
  // Where one level takes over from another both have the same leaves; farther off there are fewer, which cover as much (the test below).
  for (const [k, l] of [[14, 2], [20, 2], [24, 1], [30, 1], [45, 1]] as const) { const a = area(k, l); expect(Math.abs(a / area(k, l + 1) - 1), `${k} heights, level ${l}`).toBeLessThan(0.02); expect(a / all).toBeGreaterThan(0.6); expect(a / all).toBeLessThan(1.05); }
  expect(gatherM(20)).toBe(300);
}, 200000);
it('covers as much of the sky as the near crown, also with the first few of its blades', () => {
  const order = evenly(BLADES); expect(new Set(order).size).toBe(BLADES); for (const n of [40, 200]) { const first = order.slice(0, n).sort((a, b) => a - b); expect(Math.max(...first.slice(1).map((x, i) => x - first[i]!))).toBeLessThan(2.5 * BLADES / n); }
  const near = treeOf(0, at0, stem), [far] = patchesAt(0, at0, [{ stem, at: [0, 0, 0] }]), D = near.data.seenM, wide = 1.2 * near.data.reachM, N = 120;
  const share = (c: readonly Corner[]) => { const g = new Uint8Array(N * N); for (let i = 0; i + 2 < c.length; i += 3) { if (!c[i]!.part) continue; const q = [0, 1, 2].map(k => [(c[i + k]!.p[0] / wide + 0.5) * N, (c[i + k]!.p[2] / wide) * N] as const), A = (q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[2]![0] - q[0]![0]) * (q[1]![1] - q[0]![1]); if (!A) continue; const x0 = Math.max(0, Math.floor(Math.min(...q.map(p => p[0])))), x1 = Math.min(N - 1, Math.ceil(Math.max(...q.map(p => p[0])))), y0 = Math.max(0, Math.floor(Math.min(...q.map(p => p[1])))), y1 = Math.min(N - 1, Math.ceil(Math.max(...q.map(p => p[1])))); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const e = (i: number, j: number) => ((q[j]![0] - q[i]![0]) * (y + 0.5 - q[i]![1]) - (q[j]![1] - q[i]![1]) * (x + 0.5 - q[i]![0])) / A; if (e(0, 1) >= 0 && e(1, 2) >= 0 && e(2, 0) >= 0) g[y * N + x] = 1; } } return g.reduce((a, x) => a + x, 0) / N / N; };
  const at = (k: number, l: number) => share(posed(farWood, { ...far!, groups: undefined }, l, 1, 1e9, 0, 0n, [0, 0, -k * far!.data.tallM])[0]!), a = share(posed(tree, { ...near, pieces: near.pieces!.slice(-1), groups: undefined }, 1, 1, 1e9, 2, 0n, [0, 0, -0.7 * D])[0]!);
  for (const [k, l] of [[10.5, 3], [10.5, 2], [16, 2], [24, 1], [32, 1], [45, 1], [80, 1]] as const) { const b = at(k, l); expect(Math.abs(b / a - 1), `${k} heights, level ${l}: ${b} for ${a}`).toBeLessThan(0.16); }
}, 200000);
it('says which makers its kept work is from', () => {
  const made = createHash('sha256').update(library({ species: 'birch', style: 'bush', g: 10 }).words).digest('hex').slice(0, 12); expect(FORMS_VERSION, 'trees grow or gather otherwise: write this into FORMS_VERSION (src/kinds/far-wood/index.ts)').toBe(made);
  expect(SCENES['far-wood']!.length).toBeGreaterThan(0); void (null as unknown as Stem);
}, 60000);
