import { onSite } from '../../../src/engine/scene';
import { kind } from '../../../src/engine/kind';
import { bonesOf, limbs, type Bone } from '../../../src/makers/fauna/plans/anatomy';
import { DESIGNS, body } from '../../../src/makers/fauna/plans/bodies';
import { wear } from '../../../src/makers/fauna/plans/cover';
import { Scene, cross, dot, mad, sub, unit, type V3 } from '../../../src/makers/fauna/plans/kit';
import { strike } from '../../../src/makers/fauna/plans/stance';
import { dressed, filmOf, hairWords, plateWords, skinWords, type Being, type Fine } from '../../../src/makers/fauna/plans/words';
import { animalAt } from '../../../src/makers/fauna/kind';
import { alienAnimal } from '../../../src/kinds/alien-animal/index';
import { steps } from '../../../src/universe/clock';
import { posed } from '../engine/pose';

const place = onSite(0, [0, 0, 0], 0).place;
/** The kind with its jobs grown coarse, so that a test is over in seconds. */
const FINE: Fine = { cell: 5, hairs: 0.0005 };
const coarse = kind({ ...alienAnimal, id: 'alien-animal', jobs: Object.fromEntries(Object.entries(alienAnimal.jobs!).map(([n, j]) => [n, { ...j, run: (f: { being: Being }) => (n.startsWith('skin') ? skinWords : n.startsWith('hair') ? hairWords : plateWords)(f.being, FINE, 1) }])) } as typeof alienAnimal);
/** Every corner the shader puts out, a few hundred of them, beside the makers' own. */
export function beside(being: Being, mesh: number, t: number): { off: number; mean: number; turn: number; n: number; size: number } {
  const film = being.pose === 'clip' ? filmOf(being.design)! : undefined, item = { ...animalAt(1, place, being), pieces: [{ number: 0 }], groups: undefined }, got = posed(coarse, item, 3, 1, 700, mesh, steps(t))[0]!;
  const d = dressed(being, FINE), plan = body(JSON.stringify([being.design, undefined, undefined, undefined, FINE.cell, false])).P, sc = new Scene(), coat = DESIGNS[being.design]!.coat!;
  const s = film ? (() => { let q = film.pose(0); for (let i = 1; i <= Math.round(t * 24); i++) q = film.pose(i / 24); return q; })() : undefined, L = strike(plan, limbs(plan), s ? s.s as never : DESIGNS[being.design]!.poses[being.pose]), at = (s as { at?: readonly number[] } | undefined)?.at;
  // A climber's clip puts the whole body on its wall.
  const put = (p: readonly number[], w: number) => at ? [0, 1, 2].map(k => at[4 * k]! * p[0]! + at[4 * k + 1]! * p[1]! + at[4 * k + 2]! * p[2]! + w * at[4 * k + 3]!) : p;
  // Its triangles, without the scales' list: then they are drawn out by the maker.
  const R = { P: plan, S: body(JSON.stringify([being.design, undefined, undefined, undefined, FINE.cell, false])).S, B: body(JSON.stringify([being.design, undefined, undefined, undefined, FINE.cell, false])).B };
  wear(sc, R, coat, L, { seed: 1, hairs: FINE.hairs, dust: 0, wet: 0, glow: DESIGNS[being.design]!.glow, soil: DESIGNS[being.design]!.soil });
  const scales = d.plates.length ? sc.mesh.findIndex(m => m.nt === 60 * d.plates.length) : -1, list = mesh === 2 ? [sc.mesh[scales]!] : sc.mesh.filter((_, i) => i !== scales); let off = 0, turn = 0, n = 0;
  // A body on film is dressed at rest, once. How many hairs find a place on it hangs on its stance, so the hairs of another stance are others: on film they are held to those of rest, each carried by its own bones.
  const film1 = film && mesh === 1, rest = R.B, now = bonesOf(L), axes = (b: Bone): [V3, V3, V3] => { const t = unit(sub(b.b, b.a)), u = unit(mad(b.up, t, -dot(b.up, t))); return [t, cross(u, t), u]; };
  const carried = (p: readonly number[], h: ArrayLike<number>, o: number) => { const out = [0, 0, 0]; for (let j = 0; j < 4; j++) { const w = h[o + 2 * j + 1]!; if (!w) continue; const x = rest[h[o + 2 * j]!]!, y = now[h[o + 2 * j]!]!, X = axes(x), Y = axes(y), l = X.map(a => a.reduce((s, v, k) => s + v * (p[k]! - x.a[k]!), 0)); for (let k = 0; k < 3; k++) out[k]! += w * (y.a[k]! + l[0]! * Y[0]![k]! + l[1]! * Y[1]![k]! + l[2]! * Y[2]![k]!); } return out; };
  const r = film1 ? d.scene.rods : sc.rods, count = mesh === 1 ? 18 * r.reduce((a, x) => a + x.n, 0) : 3 * list.reduce((a, m) => a + m.nt, 0), step = Math.ceil(count / 700); let all = 0;
  got.forEach((c, k) => {
    const v = k * step;
    if (mesh === 1) { let i = Math.floor(v / 18), x = 0; while (i >= r[x]!.n) i -= r[x++]!.n; const slip = Math.floor(v % 18 / 6), q = r[x]!.p, a = [0, 1, 2].map(j => q[12 * i + 3 * slip + j]!), b = [0, 1, 2].map(j => q[12 * i + 3 * slip + 3 + j]!), far = [2, 3, 5].includes(v % 6), at1 = far ? b : a, m = put(film1 ? carried(at1, r[x]!.hold, 8 * i) : at1, 1), w = r[x]!.w[i]! * [1, 0.92, 0.66, 0.08][slip + +far]!; const e = Math.abs(Math.hypot(...c.p.map((p, j) => p - m[j]!)) - w); off = Math.max(off, e); all += e; n++; return; }
    let i = Math.floor(v / 3), m = 0; while (i >= list[m]!.nt) i -= list[m++]!.nt; const M = list[m]!, j = M.f.a[3 * i + v % 3]!;
    const P = put([0, 1, 2].map(k => M.p.a[3 * j + k]!), 1), N = put([0, 1, 2].map(k => M.q.a[3 * j + k]!), 0); const e = Math.hypot(...c.p.map((p, k) => p - P[k]!)); off = Math.max(off, e); all += e; turn = Math.max(turn, 1 - c.n.reduce((a, x, k) => a + x * N[k]!, 0)); n++;
  });
  return { off, mean: all / n, turn, n, size: Math.max(...[0, 1, 2].map(k => { const v = sc.mesh.flatMap(m => Array.from({ length: m.nv }, (_, i) => m.p.a[3 * i + k]!)); return v.reduce((a, x) => Math.max(a, x), -1e9) - v.reduce((a, x) => Math.min(a, x), 1e9); })) };
}
/** Which of skin (0), hairs (1) and scales (2) a design wears. */
export function worn(design: string): number[] { const d = dressed({ design, pose: Object.keys(DESIGNS[design]!.poses)[0]! }, FINE); return [0, ...d.scene.rods.some(r => r.n) ? [1] : [], ...d.plates.length ? [2] : []]; }
/** One design in the shader, standing and in its clip, beside the makers' own corners. */
export function holds(design: string, expect: typeof import('vitest').expect): void {
  const poses = Object.keys(DESIGNS[design]!.poses).slice(0, 2);
  for (const mesh of worn(design)) for (const [pose, t] of [...poses.map(p => [p, 0] as const), ['clip', 1] as const, ['clip', 2.5] as const]) {
    const o = beside({ design, pose }, mesh, t), tag = `${design} ${pose} ${t} s, part ${mesh}, ${o.size.toFixed(2)} m`;
expect(o.n, tag).toBeGreaterThan(100);
    // A skin that bends with its bones is not quite the one that is grown anew in that stance: where a limb folds it differs. Measured over the sixteen: 2.5 percent of its size at the worst point (veil), far less in the mean.
    if (pose === 'clip' && mesh !== 1) { expect(o.off / o.size, tag).toBeLessThan(0.035); expect(o.mean / o.size, tag).toBeLessThan(0.004); }
    else { expect(o.off / o.size, tag).toBeLessThan(pose === 'clip' ? 2e-3 : 2e-4); if (pose !== 'clip') expect(o.turn, tag).toBeLessThan(1e-3); }
  }
}
