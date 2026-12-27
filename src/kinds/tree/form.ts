/** A few grown trees of each species, shared by all that stand anywhere: skeleton, and its shoots in bunches that lie close together. Growing one takes some 0.3 s: workers only. */
import { type Place, Skel, type Species, grow, leafArea, wood } from '../../makers/flora/grow';
import { GOLD, Mesh, Rand, type V3, dot, mad, noise, sat, unit } from '../../makers/flora/kit';
import { type Shoot, shoot } from '../../makers/flora/leaf';
import { shootForm, shootMaterial, shootRadiiM } from './detail';
import { type Put, bunches, corners, repeatBunches, triangles } from '../../makers/flora/pack';
import { sharedMesh } from '../../engine/surface/level/mesh';
import type { Skin } from '../../makers/flora/bark';
import { TREES } from '../../makers/flora/trees/all';
import { skinOf } from '../../makers/flora/trees/bark';
import type { Made } from '../../engine/kind';
import { thin } from '../../engine/surface/reduce';

/** How the tree stood: share of its age, and 0 in the open to 1 in a closed wood. */
export const STANDS = [{ age: 1, crowd: 0.15 }, { age: 0.85, crowd: 0.55 }, { age: 0.6, crowd: 0.55 }, { age: 0.35, crowd: 0.4 }] as const;
/** Which tree: everything its shape depends on. `g`: gravity over the Earth's, in tenths. */
export interface FormKey { species: string; stand: number; g: number; /** Grown so, and not as one of STANDS; `stand` then only tells the bark of one from the next. */ as?: Place; /** Share of its leaves already down; then nor flowers nor catkins either. */ bare?: number; /** Not a tree but a piece of one lying down: half its width at the thick end, length, the ground's height at five places along it, m, and its own number. */ log?: { r: number; L: number; ground: readonly number[]; id: number } }
export const nameOf = (k: FormKey): string => JSON.stringify([k.species, k.stand, k.g, ...k.as || k.bare || k.log ? [k.as ?? 0, k.bare ?? 0, k.log ?? 0] : []]);
/** Shoots in a bunch at the fine levels. */
export const EACH = 64;
const { wood: WOOD, leaf: LEAF } = shootMaterial, VARIANTS = 4;
export const speciesOf = (id: string): Species => { const S = TREES[id]; if (!S) throw new Error(`No tree '${id}'`); return S; };
/** The oak has bark of its own (makers/flora/bark.ts); all others the bark of their kind. */
const barkOf = (id: string, seed: number) => id === 'oak' ? undefined : skinOf(TREES[id]!.bark, seed);
const tipOf = (S: Species) => S.shoot.extra;

export interface Bunch { at: V3; reachM: number }
export interface Form { S: Species; K: Skel; puts: (Put | null)[]; bunches: Bunch[]; /** Radius round the foot that holds all of it, m. */ reachM: number; shoots: Shoot[]; /** For each of `puts` four numbers: how open it lies, and the clearest way out. */ sky: Float64Array }
/** The tree itself, grown anew: `formOf` lets its shoots go once they lie in bunches. */
export const grownOf = (k: FormKey): Skel => grow(speciesOf(k.species), placeOf(k));
export const placeOf = (k: FormKey): Place => ({ ...(k.as ?? { ...STANDS[k.stand]!, seed: 17 + 31 * k.stand }), g: k.g / 10 });
const variants = new WeakMap<Species, Shoot[]>();
const held = new Map<string, Form>();
/** Shoots and nodes that a worker keeps in all: a beech has thirty times those of a small birch. */
const HELD = 240_000;
let weight = 0;
const weightOf = (f: Form) => EACH * f.bunches.length + f.K.n;
export function formOf(k: FormKey): Form {
  const name = nameOf(k), had = held.get(name);
  if (had) { held.delete(name); held.set(name, had); return had; }
  const own = speciesOf(k.species), S = k.bare && !own.evergreen && tipOf(own) ? { ...own, shoot: { ...own.shoot, extra: undefined } as Species['shoot'] } : own;
  const K = k.log ? lying(k.log) : grow(S, placeOf(k));
  let shoots = variants.get(S);
  if (!shoots) {
    shoots = Array.from({ length: VARIANTS }, (_, i) => shoot(S.shoot, S.leaf, 31 * i + 7));
    variants.set(S, shoots);
  }
  const made = { S, K, shoots, ...gather(K, K.at.length ? shootRadiiM(own, shoots, k.bare) : []) };
  // The bunches have them now.
  K.at = [];
  let sky: Float64Array | undefined;
  const opened = () => {
    if (sky) return sky;
    sky = openings(made);
    for (const [i, p] of made.puts.entries()) if (p) p.lit = litBy(sky[4 * i]!);
    return sky;
  };
  const f: Form = { ...made, get sky() { return opened(); }, get puts() { opened(); return made.puts; } };
  held.set(name, f);
  weight += weightOf(f);
  for (const [old, form] of held) {
    if (weight <= HELD || form === f) break;
    held.delete(old);
    weight -= weightOf(form);
  }
  return f;
}

/** What a log has of a skeleton: nothing but its size. */
function lying(log: NonNullable<FormKey['log']>): Skel { const K = new Skel(); K.H = 2 * log.r; K.D = 2 * log.r; K.R = 0; K.base = 0; for (const [i, z] of log.ground.entries()) K.node([log.L * (i / (log.ground.length - 1) - 0.5), 0, z + 0.62 * log.r], i - 1, 0, log.r); return K; }
/** A log along x: its bark, more moss on it than on the standing tree, and its two ends (living-ground/place.ts `log`). `size`: of a face, m. */
function logged(k: FormKey, size: number): { mesh: Mesh; skins: Map<number, Skin> } {
  const { r, L, ground, id } = k.log!, M = new Mesh(), skins = new Map<number, Skin>(), b = { ...TREES[k.species]!.bark, moss: 0.62 }, skin = skinOf(b, 40 + id % 97), n = Math.max(4, Math.min(160, Math.round(L / size / 2))), sd = Math.max(6, Math.min(240, Math.round(2 * Math.PI * r / size)));
  const at = (t: number) => { const x = t * (ground.length - 1), i = Math.min(ground.length - 2, Math.floor(x)); return ground[i]! + (ground[i + 1]! - ground[i]!) * (x - i); };
  let prev = -1;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = L * (t - 0.5), z = at(t) + 0.62 * r, thin = r * (1 - 0.3 * t), base = M.nv, end = i === 0 || i === n;
    for (let q = 0; q <= sd; q++) { const w = 2 * Math.PI * (q % sd) / sd, s = skin(w, L * t, r), y = Math.cos(w), up = Math.sin(w), g = thin * (1 + 0.05 * noise(t * 5, w, id % 97, 3)) + s.d; skins.set(M.vert([x + (end ? 0.12 * r * noise(w * 2, i, 3, 5) : 0), y * g, z + up * g], [0, y, up], 0, 0), { ...s, moss: s.moss * sat(0.55 + 0.6 * up) }); }
    if (prev >= 0) for (let q = 0; q < sd; q++) { M.tri(prev + q, prev + q + 1, base + q + 1, WOOD); M.tri(prev + q, base + q + 1, base + q, WOOD); }
    if (end) { const e = i ? 1 : -1, c = M.vert([x, 0, z], [e, 0, 0], 0, 0), rim = Array.from({ length: sd + 1 }, (_, q) => M.vert(M.at(base + q), [e, 0, 0], 0, 0)); for (let q = 0; q < sd; q++) if (i) M.tri(c, rim[q]!, rim[q + 1]!, WOOD); else M.tri(c, rim[q + 1]!, rim[q]!, WOOD); }
    prev = base;
  }
  return { mesh: M, skins };
}
/** The crown halved along its longest side until each part is one bunch: neighbours lie together. Within a bunch in any order, so that the first few stand for all. */
function gather(K: Skel, radiiM: number[]): Pick<Form, 'puts' | 'bunches' | 'reachM'> {
  const out: (Put | null)[] = [], list: Bunch[] = [], n = K.at.length;
  const places = [3, 7, 11].map(q => Float64Array.from(K.at, a => a.m[q]!));
  // Numbers of the shoots, and where each lies among them: numbers alone, for a large tree has tens of thousands and is halved ten times.
  const order = Uint32Array.from({ length: n }, (_, i) => i), rank = new Uint32Array(n), parts: [number, number][] = [];
  const halve = (from: number, to: number): void => {
    if (to - from <= EACH) { if (to > from) parts.push([from, to]); return; }
    let along = places[0]!, most = -1;
    for (const v of places) {
      let lo = Infinity, hi = -Infinity;
      for (let i = from; i < to; i++) { const x = v[order[i]!]!; if (x < lo) lo = x; if (x > hi) hi = x; }
      if (hi - lo > most) { most = hi - lo; along = v; }
    }
    for (let i = from; i < to; i++) rank[order[i]!] = i;
    order.subarray(from, to).sort((a, b) => along[a]! - along[b]! || rank[a]! - rank[b]!);
    // Whole bunches on the left: only the last one is not full.
    const at = from + EACH * Math.ceil((to - from) / EACH / 2);
    halve(from, at); halve(at, to);
  };
  halve(0, n);
  const chance = new Float64Array(EACH);
  let reach = 0;
  for (const [n, [from, to]] of parts.entries()) {
    const R = new Rand(n + 5), some = Array.from(order.subarray(from, to), (_, i) => { chance[i] = R.u(); return i; }).sort((p, q) => chance[p]! - chance[q]!).map(i => K.at[order[from + i]!]!);
    const at: V3 = [0, 0, 0];
    for (const { m } of some) { at[0] += m[3]!; at[1] += m[7]!; at[2] += m[11]!; }
    for (let q = 0; q < 3; q++) at[q]! /= some.length;
    let far = 0;
    for (const a of some) {
      const m = a.m, size = Math.hypot(m[2]!, m[6]!, m[10]!), p: V3 = [m[3]!, m[7]!, m[11]!];
      out.push({ at: p, along: [m[2]! / size, m[6]! / size, m[10]! / size], up: [m[0]! / size, m[4]! / size, m[8]! / size], size, tone: sat((a.tint[1] - 0.8) / 0.4), lit: a.lit, variant: a.kind % VARIANTS });
      far = Math.max(far, Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) + radiiM[a.kind % VARIANTS]! * size);
    }
    for (let i = some.length; i < EACH; i++) out.push(null);
    list.push({ at, reachM: far }); reach = Math.max(reach, Math.hypot(...at) + far);
  }
  for (let i = 0; i < K.n; i++) if (K.r[i]! > 0) reach = Math.max(reach, Math.hypot(...K.P[i]!) + 1.8 * K.r[i]!);
  for (const q of K.roots) q.p.forEach((p, i) => { reach = Math.max(reach, Math.hypot(...p) + q.r[i]!); });
  return { puts: out, bunches: list, reachM: reach + 0.3 * K.D };
}

export function leaves(k: FormKey, level: number): Made {
  return repeatBunches(leafForms(k, level), formOf(k).puts, VARIANTS);
}
export function leafForms(k: FormKey, level: number): Made {
  return sharedMesh(leafForms, JSON.stringify([k.species, k.bare ?? 0, level]), () => {
    const forms = formOf(k).shoots.map(s => shootForm(s, level, k.bare));
    return bunches(forms, [], EACH);
  });
}

/** Light from 0 to 1 as it is kept with a place: a leaf in a clearing of the crown sees a good part of the sky, never all of it. */
const litBy = (open: number) => sat(0.1 + 1.2 * open);
/** How much of the sky each shoot sees through the leaves about it, 0 to 1, and which way out is the clearest. */
function openings(f: Pick<Form, 'S' | 'K' | 'puts'>): Float64Array {
  const area = leafArea(f.S), c = f.K.R / 7, n = Math.ceil(2.6 * f.K.R / c), m = Math.ceil(1.2 * f.K.H / c), dens = new Float64Array(n * n * m);
  const at = (x: number, y: number, z: number) => { const i = Math.floor(x / c + n / 2), j = Math.floor(y / c + n / 2), l = Math.floor(z / c); return i < 0 || j < 0 || l < 0 || i >= n || j >= n || l >= m ? -1 : (l * n + j) * n + i; };
  for (const p of f.puts) if (p) { const q = at(...p.at); if (q >= 0) dens[q]! += 0.5 * area * p.size ** 2 / c ** 3; }
  const ways = Array.from({ length: 26 }, (_, i): V3 => { const z = 1 - (2 * i + 1) / 26 * 0.85, a = GOLD * i, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
  // The middle of each cell's length along a way, m: as long as the longest way through the grid. A log has no crown and no grid.
  const far = c > 0 ? Math.ceil(Math.hypot(n, n, m)) + 1 : 0, along = ways.map(w => w.map(x => Float64Array.from({ length: far }, (_, s) => x * (s + 0.5) * c))), half = n / 2;
  const seen = new Float64Array(4 * f.puts.length);
  f.puts.forEach((p, i) => {
    const out: V3 = [0, 0, 1e-6];
    let open = 0;
    if (p) for (let k = 0; k < ways.length; k++) {
      const w = ways[k]!, [ax, ay, az] = along[k]! as [Float64Array, Float64Array, Float64Array], [px, py, pz] = p.at;
      let depth = 0;
      for (let s = 0; s < far; s++) {
        const x = Math.floor((px + ax[s]!) / c + half), y = Math.floor((py + ay[s]!) / c + half), z = Math.floor((pz + az[s]!) / c);
        if (x < 0 || y < 0 || z < 0 || x >= n || y >= n || z >= m) break;
        depth += dens[(z * n + y) * n + x]! * c;
      }
      const t = Math.exp(-depth);
      open += t / ways.length;
      for (let q = 0; q < 3; q++) out[q]! += t * w[q]!;
    }
    seen.set([open, ...unit(out)], 4 * i);
  });
  return seen;
}
/** Blades of the far crown at levels 1 to 3, each for very many leaves. Four times as many a level: where a level is chosen, one is some 14 pixels wide. */
const FAR = [600, 2400, 9500] as const;
/** Of leaves that lie open by less than one part in this many, only a share is drawn. Set so that the far crown covers as much of the sky as the near one does (tests/unit/kinds/tree/index.test.ts). */
const SEEN = [2, 2.4, 2.8] as const;
/** The crown from afar: of all its leaves those that can be seen from somewhere, gathered into larger ones that have the same area together, lie the same way and get the same share of the sky. */
export function crown(k: FormKey, level: number): Made {
  const { puts } = gathered(k, FAR[level - 1]!, SEEN[level - 1]!), n = puts.length;
  // Four blades of area 1, no two alike: a leaf's outline in four corners.
  const forms = [0, 1, 2, 3].map(v => {
    const M = new Mesh(), w = 0.62 + 0.12 * v, h = 1 / w, ids = ([[0, 0, -h * 0.5], [0.12, w, -h * (0.12 - 0.08 * v)], [0, 0, h * 0.5], [0.12, -w, -h * (0.02 + 0.06 * v)]] as V3[]).map(p => M.vert(p, [1, 0, 0], 0, 0.5));
    M.tri(ids[0]!, ids[1]!, ids[2]!, LEAF); M.tri(ids[0]!, ids[2]!, ids[3]!, LEAF);
    return { mesh: M, four: () => [0, 0.5, 0.5, 0.5] as const };
  });
  return bunches(forms, puts, n);
}
/** The leaves of a crown gathered into `n` blades. `all`: their area together, m2. */
export function gathered(k: FormKey, n: number, seen: number): { puts: Put[]; all: number } {
  const f = formOf(k), area = leafArea(f.S) * (1 - (k.bare ?? 0)), { sky } = f, weight = f.puts.map((p, i) => p ? area * p.size ** 2 * Math.min(1, seen * sky[4 * i]!) : 0), all = weight.reduce((a, b) => a + b, 0);
  const spread = 0.5 * f.S.shoot.len, R = new Rand(71 + k.stand), puts: Put[] = [];
  // Evenly along the bunches, which lie by place: every part of the crown gets its share.
  if (!(all > 0)) for (let i = 0; i < n; i++) puts.push({ at: [0, 0, 0], along: [0, 0, 1], up: [1, 0, 0], size: 0, tone: 0.5, lit: 0.5, variant: 0 });   // dead: no leaves
  else {
    const shoots = f.puts.flatMap((p, i) => p && weight[i]! > 0 ? [{ ...p, up: [sky[4 * i + 1]!, sky[4 * i + 2]!, sky[4 * i + 3]!] as V3, size: Math.sqrt(weight[i]!) }] : []);
    return { all, puts: thin(shoots, n, {
      fraction: () => R.u(),
      place(p, i) {
        const x = unit(mad(p.up, R.dir(), 0.9)), way = R.dir(), z = unit(mad(way, x, -dot(way, x)));
        const at = mad(p.at, R.dir(), spread), tone = sat(0.5 + 0.35 * (R.u() - 0.5) + 0.5 * (p.tone - 0.5));
        return { ...p, at, along: z, up: x, tone, variant: i % 4 };
      },
    }) };
  }
  return { puts, all };
}
/** Wood at a level, 1 to 7: `wood` in grow.ts, the thinnest drawn, and the size of a face on the trunk; all m. */
const WOODS = [{ level: 3, cut: 0.05, fine: 0 }, { level: 3, cut: 0.05, fine: 0 }, { level: 2, cut: 0.02, fine: 0 }, { level: 2, cut: 0.012, fine: 0 }, { level: 1, cut: 0.006, fine: 0.08 }, { level: 1, cut: 0.0035, fine: 0.03 }, { level: 1, cut: 0.0025, fine: 0.011 }] as const;
/** Of a face of a log, m, by level. */
const LOGS = [0.3, 0.2, 0.12, 0.08, 0.05, 0.025, 0.012] as const;
export function timber(k: FormKey, level: number): Made {
  if (k.log) { const { mesh, skins } = logged(k, LOGS[level - 1]!); return { index: triangles(mesh), words: corners(mesh, i => { const s = skins.get(i); return s ? [s.furrow, s.crust, s.moss, 1] : [0, 0, 0, 1]; }) }; }
  const f = formOf(k), o = WOODS[level - 1]!, skins = new Map<number, Skin>(), M = wood(f.S, f.K, WOOD, o.level, { fine: o.fine, top: 3.2, cut: o.cut, seed: 40 + k.stand, skin: barkOf(k.species, 40 + k.stand), note: (i, s) => skins.set(i, s) }, new Mesh());
  return { index: triangles(M), words: corners(M, i => { const s = skins.get(i); return s ? [s.furrow, s.crust, s.moss, 1] : [0, 0.25, 0, 0]; }) };
}
