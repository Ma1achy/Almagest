/** A few grown trees of each species, shared by all that stand anywhere: skeleton, and its shoots in bunches that lie close together. Growing one takes some 0.3 s: workers only. */
import { type ShootAt, type Skel, type Species, grow, wood } from '../../flora/grow';
import { Mesh, Rand, type V3, sat } from '../../flora/kit';
import { type Shoot, drawShoot, shoot } from '../../flora/leaf';
import { type Put, bunches, corners, triangles } from '../../flora/pack';
import type { Skin } from '../../flora/bark';
import { SPECIES, type SpeciesId } from '../../flora/species';
import type { Made } from '../../engine/kind';

/** How the tree stood: share of its age, and 0 in the open to 1 in a closed wood. */
export const STANDS = [{ age: 1, crowd: 0.15 }, { age: 0.85, crowd: 0.55 }, { age: 0.6, crowd: 0.55 }, { age: 0.35, crowd: 0.4 }] as const;
/** Which tree: everything its shape depends on. `g`: gravity over the Earth's, in tenths. */
export interface FormKey { species: SpeciesId; stand: number; g: number }
/** Shoots in a bunch at the fine levels. */
export const EACH = 64;
const WOOD = 0, LEAF = 1, VARIANTS = 4;

export interface Bunch { at: V3; reachM: number }
export interface Form { S: Species; K: Skel; puts: (Put | null)[]; bunches: Bunch[]; /** Radius round the foot that holds all of it, m. */ reachM: number; shoots: Shoot[] }
const held = new Map<string, Form>();
export function formOf(k: FormKey): Form {
  const name = JSON.stringify([k.species, k.stand, k.g]), had = held.get(name);
  if (had) return had;
  const S: Species = SPECIES[k.species], stand = STANDS[k.stand]!, K = grow(S, { ...stand, seed: 17 + 31 * k.stand, g: k.g / 10 }), made = { S, K, shoots: Array.from({ length: VARIANTS }, (_, i) => shoot(S.shoot, S.leaf, 31 * i + 7)), ...gather(S, K) };
  held.set(name, made);
  return made;
}

/** The crown halved along its longest side until each part is one bunch: neighbours lie together. Within a bunch in any order, so that the first few stand for all. */
function gather(S: Species, K: Skel): Pick<Form, 'puts' | 'bunches' | 'reachM'> {
  const parts: ShootAt[][] = [], out: (Put | null)[] = [], list: Bunch[] = [], long = 1.35 * S.shoot.len + S.leaf.L;
  const halve = (all: ShootAt[]): void => {
    if (all.length <= EACH) { if (all.length) parts.push(all); return; }
    const wide = [3, 7, 11].map(q => { const v = all.map(a => a.m[q]!); return v.reduce((a, b) => Math.max(a, b)) - v.reduce((a, b) => Math.min(a, b)); }), q = 3 + 4 * wide.indexOf(Math.max(...wide));
    // Whole bunches on the left: only the last one is not full.
    const at = EACH * Math.ceil(all.length / EACH / 2), order = all.map((a, i) => ({ a, i })).sort((x, y) => x.a.m[q]! - y.a.m[q]! || x.i - y.i).map(x => x.a);
    halve(order.slice(0, at)); halve(order.slice(at));
  };
  halve(K.at);
  let reach = 0;
  for (const [n, part] of parts.entries()) {
    const R = new Rand(n + 5), some = part.map(a => ({ a, u: R.u() })).sort((p, q) => p.u - q.u), at = [3, 7, 11].map(q => some.reduce((t, x) => t + x.a.m[q]!, 0) / some.length) as V3;
    let far = 0;
    for (const { a } of some) {
      const m = a.m, size = Math.hypot(m[2]!, m[6]!, m[10]!), p: V3 = [m[3]!, m[7]!, m[11]!];
      out.push({ at: p, along: [m[2]! / size, m[6]! / size, m[10]! / size], up: [m[0]! / size, m[4]! / size, m[8]! / size], size, tone: sat((a.tint[1] - 0.8) / 0.4), lit: a.lit, variant: a.kind % VARIANTS });
      far = Math.max(far, Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) + long * size);
    }
    for (let i = some.length; i < EACH; i++) out.push(null);
    list.push({ at, reachM: far }); reach = Math.max(reach, Math.hypot(...at) + far);
  }
  for (let i = 0; i < K.n; i++) if (K.r[i]! > 0) reach = Math.max(reach, Math.hypot(...K.P[i]!) + 1.8 * K.r[i]!);
  for (const q of K.roots) q.p.forEach((p, i) => { reach = Math.max(reach, Math.hypot(...p) + q.r[i]!); });
  return { puts: out, bunches: list, reachM: reach + 0.3 * K.D };
}

/** Leaves at a level, 1 to 5: how each shoot is drawn (leaf.ts `drawShoot`), and how many of a bunch stand for the rest. */
const LEAVES = [{ draw: 3, each: EACH / 4 }, { draw: 3, each: EACH }, { draw: 2, each: EACH }, { draw: 1, each: EACH }, { draw: 0, each: EACH }] as const;
export function leaves(k: FormKey, level: number): Made {
  const f = formOf(k), { draw, each } = LEAVES[level - 1]!, grown = Math.sqrt(EACH / each);
  const forms = f.shoots.map(s => { const mesh = drawShoot(s, { leaf: LEAF, wood: WOOD }, draw), wooden = new Uint8Array(mesh.nv); for (let i = 0; i < mesh.nt; i++) if (mesh.m[i] === WOOD) for (let q = 0; q < 3; q++) wooden[mesh.f.a[3 * i + q]!] = 1; return { mesh, four: (i: number) => [wooden[i] ? 1 : 0, sat(mesh.c.a[3 * i + 1]! / 2), sat(0.5 + 0.5 * mesh.t.a[3 * i]!), sat(mesh.t.a[3 * i + 1]!)] as const }; });
  // Fewer shoots stand for all of a bunch, each as much larger.
  const puts: (Put | null)[] = [];
  for (let b = 0; b < f.bunches.length; b++) for (let i = 0; i < each; i++) { const p = f.puts[b * EACH + i]!; puts.push(p && { ...p, size: p.size * grown }); }
  return bunches(forms, puts, each);
}
/** Wood at a level, 1 to 5: `wood` in grow.ts, the thinnest drawn, and the size of a face on the trunk; all m. */
const WOODS = [{ level: 3, cut: 0.05, fine: 0 }, { level: 2, cut: 0.02, fine: 0 }, { level: 1, cut: 0.006, fine: 0.08 }, { level: 1, cut: 0.0035, fine: 0.03 }, { level: 1, cut: 0.0025, fine: 0.011 }] as const;
export function timber(k: FormKey, level: number): Made {
  const f = formOf(k), o = WOODS[level - 1]!, skins = new Map<number, Skin>(), M = wood(f.S, f.K, WOOD, o.level, { fine: o.fine, top: 3.2, cut: o.cut, seed: 40 + k.stand, note: (i, s) => skins.set(i, s) }, new Mesh());
  return { index: triangles(M), words: corners(M, i => { const s = skins.get(i); return s ? [s.furrow, s.crust, s.moss, 1] : [0, 0.25, 0, 0]; }) };
}
