import { ledger } from '../../../../core/memory/ledger';
import * as det from '../../../../core/math/det';
import { broken, failed, succeeded, type Result } from '../../../../core/result';
import { isWild } from '../../../../makers/life/flora/trees/wild';
import { type Place, Skel, type Species, grow, leafArea, wood } from '../../../../makers/life/flora/grow';
import { GOLD, Mesh, Rand, type Vector3, cross, dot, mad, noise, sat, sub, unit } from '../../../../makers/life/flora/kit';
import { type Shoot, shoot } from '../../../../makers/life/flora/leaf';
import { LEAVES, shootForm, shootMaterial, shootRadiiM, shootShares } from './detail';
import { CORNER, type Put, bunches, corners, repeatBunches, triangles } from '../../../../makers/life/flora/pack';
import { packHalf2, unpackHalf2 } from '../../../../core/memory/f16';
import { BoundedMap } from '../../../../core/memory/cache';
import { drawBunches } from '../../surface/bunches';
import { projection } from '../../surface/measure';
import { facesOf } from '../../solid/geometry/bodies';
import type { Faces } from '../../../run/things/solid';
import { sharedMesh } from '../../surface/level/mesh';
import { grownOver, type Skin } from '../../../../makers/life/flora/bark';
import { TREES } from '../../../../makers/life/flora/trees/all';
import { skinOf } from '../../../../makers/life/flora/trees/bark';
import type { Made } from '../../../../makers/shared/records/things';
import { thin } from '../../surface/reduce';

export const STANDS = [{ age: 1, crowd: 0.15 }, { age: 0.85, crowd: 0.55 }, { age: 0.6, crowd: 0.55 }, { age: 0.35, crowd: 0.4 }] as const;
export interface FormKey { species: string; stand: number; g: number; as?: Place; bare?: number; weathered?: { silicaM: number }; log?: { r: number; L: number; ground: readonly number[]; id: number } }
export const nameOf = (k: FormKey): string => JSON.stringify([k.species, k.stand, k.g, ...k.as || k.bare || k.log ? [k.as ?? 0, k.bare ?? 0, k.log ?? 0, ...k.weathered ? [k.weathered] : []] : []]);
export const EACH = 64;
const { wood: WOOD, leaf: LEAF } = shootMaterial, VARIANTS = 4;
export function speciesOf(id: string): Result<Species, { kind: 'tree'; id: string }> {
  const species = (isWild(id) || Object.hasOwn(TREES, id)) && TREES[id];
  return species ? succeeded(species) : failed({ kind: 'tree', id });
}
export function placedSpecies(id: string): Species {
  const species = speciesOf(id);
  return species.ok ? species.value : broken(`No tree '${id}'`);
}
const barkOf = (id: string, seed: number) => id === 'oak' ? undefined : skinOf(TREES[id]!.bark, seed);
// source: USDA Wood Handbook, wood without bark checks along its grain as it dries, a few millimetres deep
const checked = (id: string, seed: number) => skinOf({ ...TREES[id]!.bark, kind: 'fibre', cell: 0.35, depth: 0.006, moss: 0, lichen: 0 }, seed);
const tipOf = (S: Species) => S.shoot.extra;

export interface Bunch { at: Vector3; reachM: number }
export interface Form { S: Species; K: Skel; puts: (Put | null)[]; bunches: Bunch[];   reachM: number; shoots: Shoot[];   sky: Float64Array }
export const grownOf = (k: FormKey): Skel => grow(placedSpecies(k.species), placeOf(k));
export const placeOf = (k: FormKey): Place => ({ ...(k.as ?? { ...STANDS[k.stand]!, seed: 17 + 31 * k.stand }), g: k.g / 10 });
const variants = new WeakMap<Species, Shoot[]>();
// source: heap of a hand after the woods of 300 places on a living world (2 January 2027): 33,966 fallen logs of a few nodes each held 87 MB
const FORM_BYTES = 2600, PUT_BYTES = 160, NODE_BYTES = 200;
const held = ledger.map<string, Form>('forms of trees', f => FORM_BYTES + PUT_BYTES * EACH * f.bunches.length + NODE_BYTES * f.K.n);
function shootsOf(S: Species): Shoot[] {
  let shoots = variants.get(S);
  if (!shoots) variants.set(S, shoots = Array.from({ length: VARIANTS }, (_, i) => shoot(S.shoot, S.leaf, 31 * i + 7)));
  return shoots;
}
export function formOf(k: FormKey): Form {
  const name = nameOf(k), had = held.get(name);
  if (had) return had;
  const own = placedSpecies(k.species), S = k.bare && !own.evergreen && tipOf(own) ? { ...own, shoot: { ...own.shoot, extra: undefined } as Species['shoot'] } : own;
  const K = k.log ? lying(k.log) : grow(S, placeOf(k));
  const shoots = shootsOf(S);
  const made = { S, K, shoots, ...gather(K, K.at.length ? shootRadiiM(own, shoots, k.bare) : []) };
  K.at = [];
  let sky: Float64Array | undefined;
  const opened = () => {
    if (sky) return sky;
    sky = openings(made);
    for (const [i, p] of made.puts.entries()) if (p) p.lit = litBy(sky[4 * i]!);
    return sky;
  };
  const f: Form = { ...made, get sky() { return opened(); }, get puts() { opened(); return made.puts; } };
  return held.set(name, f);
}

export function lying(log: NonNullable<FormKey['log']>): Skel {
  const K = new Skel();
  K.H = 2 * log.r;
  K.D = 2 * log.r;
  K.R = 0;
  K.base = 0;
  for (const [i, z] of log.ground.entries()) K.node([log.L * (i / (log.ground.length - 1) - 0.5), 0, z + 0.62 * log.r], i - 1, 0, log.r);
  return K;
}
// source: living-ground/place.ts (log); size in m
function logged(k: FormKey, size: number): { mesh: Mesh; skins: Map<number, Skin> } {
  const { r, L, ground, id } = k.log!,
    M = new Mesh(),
    skins = new Map<number, Skin>(),
    b = { ...TREES[k.species]!.bark, moss: 0.62 },
    skin = skinOf(b, 40 + id % 97),
    n = Math.max(4, Math.min(160, Math.round(L / size / 2))),
    sd = Math.max(6, Math.min(240, Math.round(2 * Math.PI * r / size)));
  const at = (t: number) => { const x = t * (ground.length - 1), i = Math.min(ground.length - 2, Math.floor(x));
  return ground[i]! + (ground[i + 1]! - ground[i]!) * (x - i); };
  let prev = -1;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = L * (t - 0.5), z = at(t) + 0.62 * r, thin = r * (1 - 0.3 * t), base = M.nv, end = i === 0 || i === n;
    for (let q = 0; q <= sd; q++) {
      const w = 2 * Math.PI * (q % sd) / sd, s = skin(w, L * t, r), y = det.cos(w), up = det.sin(w), g = thin * (1 + 0.05 * noise(t * 5, w, id % 97, 3)) + s.d;
      skins.set(M.vert([x + (end ? 0.12 * r * noise(w * 2, i, 3, 5) : 0), y * g, z + up * g], [0, y, up], 0, 0), { ...s, moss: s.moss * sat(0.55 + 0.6 * up) });
    }
    if (prev >= 0) for (let q = 0; q < sd; q++) { M.tri(prev + q, prev + q + 1, base + q + 1, WOOD); M.tri(prev + q, base + q + 1, base + q, WOOD); }
    if (end) {
      const e = i ? 1 : -1, c = M.vert([x, 0, z], [e, 0, 0], 0, 0), rim = Array.from({ length: sd + 1 }, (_, q) => M.vert(M.at(base + q), [e, 0, 0], 0, 0));
      for (let q = 0; q < sd; q++) if (i) M.tri(c, rim[q]!, rim[q + 1]!, WOOD); else M.tri(c, rim[q + 1]!, rim[q]!, WOOD);
    }
    prev = base;
  }
  return { mesh: M, skins };
}
function gather(K: Skel, radiiM: number[]): Pick<Form, 'puts' | 'bunches' | 'reachM'> {
  const out: (Put | null)[] = [], list: Bunch[] = [], n = K.at.length;
  const places = [3, 7, 11].map(q => Float64Array.from(K.at, a => a.m[q]!));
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
    const at = from + EACH * Math.ceil((to - from) / EACH / 2);
    halve(from, at); halve(at, to);
  };
  halve(0, n);
  const chance = new Float64Array(EACH);
  let reach = 0;
  for (const [n, [from, to]] of parts.entries()) {
    const R = new Rand(n + 5), some = Array.from(order.subarray(from, to), (_, i) => { chance[i] = R.u();
    return i; }).sort((p, q) => chance[p]! - chance[q]!).map(i => K.at[order[from + i]!]!);
    const at: Vector3 = [0, 0, 0];
    for (const { m } of some) { at[0] += m[3]!; at[1] += m[7]!; at[2] += m[11]!; }
    for (let q = 0; q < 3; q++) at[q]! /= some.length;
    let far = 0;
    for (const a of some) {
      const m = a.m, size = det.hypot(m[2]!, m[6]!, m[10]!), p: Vector3 = [m[3]!, m[7]!, m[11]!];
      out.push({
        at: p,
        along: [m[2]! / size, m[6]! / size, m[10]! / size],
        up: [m[0]! / size, m[4]! / size, m[8]! / size],
        size,
        tone: sat((a.tint[1] - 0.8) / 0.4),
        lit: a.lit,
        variant: a.kind % VARIANTS });
      far = Math.max(far, det.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) + radiiM[a.kind % VARIANTS]! * size);
    }
    for (let i = some.length; i < EACH; i++) out.push(null);
    list.push({ at, reachM: far }); reach = Math.max(reach, det.hypot(...at) + far);
  }
  for (let i = 0; i < K.n; i++) if (K.r[i]! > 0) reach = Math.max(reach, det.hypot(...K.P[i]!) + 1.8 * K.r[i]!);
  for (const q of K.roots) q.p.forEach((p, i) => { reach = Math.max(reach, det.hypot(...p) + q.r[i]!); });
  return { puts: out, bunches: list, reachM: reach + 0.3 * K.D };
}

export function leaves(k: FormKey, level: number): Made {
  const made = repeatBunches(leafForms(k, level), formOf(k).puts, VARIANTS);
  return level < TRUTH ? heldTo(k, made, level) : made;
}
const TRUTH = 6, LAW = LEAVES.first, SIDE = 384, ROUNDS = 3, SAME = 0.005, TURNS = 6, SHARES_AT = 6;
interface Seen { area: number; facing: number; open: number; wood: number }
function turned(p: Float32Array, turn: number): Float32Array {
  const c = det.cos(Math.PI * turn / TURNS), s = det.sin(Math.PI * turn / TURNS), out = p.slice();
  for (let i = 0; i < p.length; i += 3) { out[i] = c * p[i]! - s * p[i + 1]!; out[i + 1] = s * p[i]! + c * p[i + 1]!; }
  return out;
}
function seenOf(k: FormKey, made: Made, trunk: Faces): Seen {
  const reachM = formOf(k).reachM, all: Seen = { area: 0, facing: 0, open: 0, wood: 0 };
  const wood = { ...trunk, light: new Float32Array(trunk.p.length / 3).fill(-1) };
  for (let turn = 0; turn < TURNS; turn++) {
    const { draw, depth, light: lit, facing, marked } = projection(SIDE, [0, 0, reachM / 2], 2 * reachM, 0, 'kinds');
    drawBunches(made, ({ p, f, light, twig }) => draw({ p: turned(p, turn), f, light, mark: twig }));
    draw({ ...wood, p: turned(wood.p, turn) });
    for (let i = 0; i < depth.length; i++) if (depth[i]! > -Infinity) {
      all.area++;
      if (lit[i]! < 0 || marked![i]! > 0) all.wood++; else { all.facing += facing![i]!; all.open += lit[i]!; }
    }
  }
  return all;
}
// source: OURS, the coarsest leaves and the next ones stand on the same wood
export const woodStep = (level: number): number => Math.max(LEAVES.first + 1, level);
const trunkOf = (k: FormKey, level: number) => facesOf(timber(k, woodStep(level)), CORNER);
// source: detail.ts holdCover, each shoot of the coarsest leaves hides as much as the full one, so the crown that they make hides by its own leaf area, where that hangs and how it lies
export const standingLeaves = (k: FormKey, level: number = LAW): Made => sharedMesh(standingLeaves, level + '/' + nameOf(k), () => level === LAW ? lawful(k) : repeatBunches(leafForms(k, level), formOf(k).puts, VARIANTS));
// source: OURS, so many shoots of the tree as they hang, each by itself from the side, tell how much more or less the coarse ones hide there than the full ones
const ALONE = 7, ALONE_PX = 96;
function againstFull(k: FormKey, level: number): number {
  const f = formOf(k), all = f.puts.filter(p => !!p), some = Array.from({ length: Math.min((ALONE * ALONE), all.length) }, (_, i) => all[Math.floor((i + 0.5) * all.length / Math.min((ALONE * ALONE), all.length))]!);
  if (!some.length) return 1;
  const pitchM = 2.2 * Math.max(...shootRadiiM(placedSpecies(k.species), f.shoots, k.bare)) * Math.max(...some.map(p => p.size)), from = (i: number) => (i - (ALONE - 1) / 2) * pitchM;
  const apart = some.map((p, i) => ({ ...p, at: [0, from(i % ALONE), from(Math.floor(i / ALONE))] as Vector3 }));
  const areaOf = (of: number) => { const view = projection(ALONE * ALONE_PX, [0, 0, 0], ALONE * pitchM, 0); drawBunches(repeatBunches(leafForms(k, of), apart, VARIANTS), s => view.draw(s)); return view.sum().area; };
  return areaOf(FINEST) / Math.max(1, areaOf(level));
}
const lawful = (k: FormKey): Made => {
  const grown = Math.sqrt(againstFull(k, LAW));
  return repeatBunches(leafForms(k, LAW), formOf(k).puts.map(p => p && { ...p, size: p.size * grown }), VARIANTS);
};
export function hides(k: FormKey, level: number = LAW): Seen {
  const made = standingLeaves(k, level), seen = seenOf(k, made, trunkOf(k, level < TRUTH ? level : WOODS.length));
  if (level >= TRUTH) return seen;
  // source: withShares, the twigs that the coarser shoots leave out show by their share of what a shoot hides
  const [twigs] = unpackHalf2(made.words[SHARES_AT]!), leaf = 1 - twigs;
  return { area: seen.area, facing: seen.facing * leaf, open: seen.open * leaf, wood: seen.wood + twigs * (seen.area - seen.wood) };
}
const truths = new BoundedMap<string, Seen>(64);
// source: OURS, the leaves of a coarser crown grow or shrink alike until the crown hides as much as the full one from six sides, lie as open to the sky and show as much wood
function heldTo(k: FormKey, made: Made, level: number): Made {
  const { words } = made, first = words[4]!, truth = truths.getOrMake(nameOf(k), () => hides(k));
  const open = (s: Seen) => s.open / Math.max(1e-6, s.facing), trunk = trunkOf(k, level);
  if (!truth.area || truth.area === truth.wood) return made;
  let seen = seenOf(k, made, trunk);
  for (let round = 0; round < ROUNDS; round++) {
    const size = Math.sqrt(truth.area / Math.max(1, seen.area)), light = open(truth) / Math.max(1e-6, open(seen));
    if (Math.abs(size - 1) < SAME && Math.abs(light - 1) < SAME) break;
    for (let o = first + 5; o < words.length; o += 6) {
      const word = words[o]!, was = 0.25 + 0.75 * (word >>> 28) / 15, held = (was * light - 0.25) / 0.75 * 15;
      words[o] = (Math.round(Math.min(65535, (word & 65535) * size)) | word & 0x0fff0000 | Math.min(15, Math.max(0, Math.floor(held + GOLD * (o - first) / 6 % 1))) << 28) >>> 0;
    }
    seen = seenOf(k, made, trunk);
  }
  const missing = Math.max(0, truth.wood / truth.area - seen.wood / seen.area) / Math.max(1e-6, 1 - seen.wood / seen.area), [, tips] = unpackHalf2(words[SHARES_AT]!);
  words[SHARES_AT] = packHalf2(Math.min(1, missing), tips);
  return made;
}
export function leafForms(k: FormKey, level: number): Made {
  return sharedMesh(leafForms, JSON.stringify([k.species, k.bare ?? 0, level]), () => {
    const forms = formOf(k).shoots.map(s => shootForm(s, level, k.bare));
    return withShares(bunches(forms, [], EACH), k, level);
  });
}

const FINEST = LEAVES.last;
const sharesOf = (k: FormKey, level: number) => meanShares(formOf(k).shoots, level, k.bare);
function meanShares(shoots: readonly Shoot[], level: number, bare?: number) {
  const all = shoots.map(s => shootShares(s, level, bare));
  return { wood: all.reduce((sum, x) => sum + x.wood, 0) / all.length, extra: all.reduce((sum, x) => sum + x.extra, 0) / all.length };
}
const known = new WeakMap<Species, { wood: number; extra: number }>();
export function speciesShares(id: string): { wood: number; extra: number } {
  const S = placedSpecies(id);
  let had = known.get(S);
  if (!had) known.set(S, had = meanShares(shootsOf(S), FINEST));
  return had;
}
// source: tree/draw.wgsl, tree_stood reads the two shares of leaves that stand for twigs and tips left out of a coarser form
function withShares(made: Made, k: FormKey, level?: number): Made {
  const full = sharesOf(k, FINEST), own = level === undefined ? { wood: 0, extra: 0 } : sharesOf(k, level), leaf = Math.max(1e-6, 1 - own.wood - own.extra);
  made.words[SHARES_AT] = packHalf2(Math.max(0, full.wood - own.wood) / leaf, Math.max(0, full.extra - own.extra) / leaf);
  return made;
}

const litBy = (open: number) => sat(0.1 + 1.2 * open);
function openings(f: Pick<Form, 'S' | 'K' | 'puts'>): Float64Array {
  const area = leafArea(f.S), c = f.K.R / 7, n = Math.ceil(2.6 * f.K.R / c), m = Math.ceil(1.2 * f.K.H / c), dens = new Float64Array(n * n * m);
  const at = (x: number, y: number, z: number) => {
    const i = Math.floor(x / c + n / 2), j = Math.floor(y / c + n / 2), l = Math.floor(z / c);
    return i < 0 || j < 0 || l < 0 || i >= n || j >= n || l >= m ? -1 : (l * n + j) * n + i;
  };
  for (const p of f.puts) if (p) { const q = at(...p.at); if (q >= 0) dens[q]! += 0.5 * area * det.whole(p.size, 2) / det.whole(c, 3); }
  const ways = Array.from({ length: 26 }, (_, i): Vector3 => { const z = 1 - (2 * i + 1) / 26 * 0.85, a = GOLD * i, r = Math.sqrt(1 - z * z);
  return [r * det.cos(a), r * det.sin(a), z]; });
  const far = c > 0 ? Math.ceil(det.hypot(n, n, m)) + 1 : 0, along = ways.map(w => w.map(x => Float64Array.from({ length: far }, (_, s) => x * (s + 0.5) * c))), half = n / 2;
  const seen = new Float64Array(4 * f.puts.length);
  f.puts.forEach((p, i) => {
    const out: Vector3 = [0, 0, 1e-6];
    let open = 0;
    if (p) for (let k = 0; k < ways.length; k++) {
      const w = ways[k]!, [ax, ay, az] = along[k]! as [Float64Array, Float64Array, Float64Array], [px, py, pz] = p.at;
      let depth = 0;
      for (let s = 0; s < far; s++) {
        const x = Math.floor((px + ax[s]!) / c + half), y = Math.floor((py + ay[s]!) / c + half), z = Math.floor((pz + az[s]!) / c);
        if (x < 0 || y < 0 || z < 0 || x >= n || y >= n || z >= m) break;
        depth += dens[(z * n + y) * n + x]! * c;
      }
      const t = det.exp(-depth);
      open += t / ways.length;
      for (let q = 0; q < 3; q++) out[q]! += t * w[q]!;
    }
    seen.set([open, ...unit(out)], 4 * i);
  });
  return seen;
}
// source: flora.wgsl flora_spray, the same two leaves
export function spray(corner: number, outline: number): Vector3 {
  const side = corner >= 3 ? 1 : -1, turn = side * (0.42 + 0.12 * outline), long = 1.6 + 0.2 * outline, wide = 1.41 / long;
  const [x, y] = ([[0, 0], [side * 0.5 * wide, 0.42 * long], [-side * 0.5 * wide, long]] as const)[corner % 3]!, c = det.cos(turn), s = det.sin(turn);
  return [0.12 * side * y, c * x + s * y, c * y - s * x - 0.55 * long];
}
interface Leans { ways: Vector3[]; until: number[]; all: number }
const leansOfShoots = new WeakMap<Shoot, Leans>();
function leansOf(s: Shoot): Leans {
  const had = leansOfShoots.get(s);
  if (had) return had;
  const { mesh } = shootForm(s, FINEST), made: Leans = { ways: [], until: [], all: 0 };
  for (let t = 0; t < mesh.nt; t++) if (mesh.m[t] === LEAF) {
    const [a, b, c] = [0, 1, 2].map(j => mesh.at(mesh.f.a[3 * t + j]!)) as [Vector3, Vector3, Vector3], n = cross(sub(b, a), sub(c, a)), wide = det.hypot(...n);
    if (!(wide > 0)) continue;
    made.all += wide; made.ways.push(unit(n)); made.until.push(made.all);
  }
  leansOfShoots.set(s, made);
  return made;
}
// source: OURS, a blade that stands for many leaves lies as one of them does, drawn by its share of their sheet
function leanOf(f: Form, p: Put, fraction: number): Vector3 {
  const { ways, until, all } = leansOf(f.shoots[p.variant % VARIANTS]!), at = until.findIndex(sum => sum >= fraction * all), n = ways[at] ?? [1, 0, 0], y = cross(p.along, p.up);
  return unit([0, 1, 2].map(k => p.up[k]! * n[0] + y[k]! * n[1] + p.along[k]! * n[2]) as Vector3);
}
export function gathered(k: FormKey, n: number, seen: number): { puts: Put[]; all: number } {
  const f = formOf(k),
    area = leafArea(f.S) * (1 - (k.bare ?? 0)),
    { sky } = f,
    weight = f.puts.map((p, i) => p ? area * det.whole(p.size, 2) * Math.min(1, seen * sky[4 * i]!) : 0),
    all = weight.reduce((a, b) => a + b, 0);
  const spread = 0.5 * f.S.shoot.len, R = new Rand(71 + k.stand), puts: Put[] = [];
  if (!(all > 0)) for (let i = 0; i < n; i++) puts.push({ at: [0, 0, 0], along: [0, 0, 1], up: [1, 0, 0], size: 0, tone: 0.5, lit: 0.5, variant: 0 });
  else {
    const shoots = f.puts.flatMap((p, i) => p && weight[i]! > 0 ? [{ ...p, size: Math.sqrt(weight[i]!) }] : []);
    return { all, puts: thin(shoots, n, {
      fraction: () => R.u(),
      place(p, i) {
        const x = leanOf(f, p, R.u()), way = R.dir(), z = unit(mad(way, x, -dot(way, x)));
        const at = mad(p.at, R.dir(), spread), tone = sat(0.5 + 0.35 * (R.u() - 0.5) + 0.5 * (p.tone - 0.5));
        return { ...p, at, along: z, up: x, tone, variant: i % 4 };
      },
    }) };
  }
  return { puts, all };
}
const WOODS = [
  { level: 3, cut: 0.05, fine: 0 },
  { level: 3, cut: 0.05, fine: 0 },
  { level: 2, cut: 0.02, fine: 0 },
  { level: 2, cut: 0.012, fine: 0 },
  { level: 1, cut: 0.006, fine: 0.08 },
  { level: 1, cut: 0.0035, fine: 0.03 },
  { level: 1, cut: 0.0025, fine: 0.011 }
] as const;
const LOGS_M = [0.3, 0.2, 0.12, 0.08, 0.05, 0.025, 0.012] as const;
export function timber(k: FormKey, level: number): Made {
  return sharedMesh(timber, 'tree timber/' + level + '/' + nameOf(k), () => makeTimber(k, level));
}

function makeTimber(k: FormKey, level: number): Made {
  if (k.log) {
    const { mesh, skins } = logged(k, LOGS_M[level - 1]!);
    return { index: triangles(mesh), words: corners(mesh, i => { const s = skins.get(i); return s ? [s.furrow, s.crust, s.moss, 1] : [0, 0, 0, 1]; }) };
  }
  const f = formOf(k),
    o = WOODS[level - 1]!,
    skins = new Map<number, Skin>(),
    M = wood(f.S, f.K, WOOD, o.level, { fine: o.fine, top: 3.2, cut: o.cut, seed: 40 + k.stand, skin: (k.weathered ? checked : barkOf)(k.species, 40 + k.stand), note: (i, s) => skins.set(i, s) }, new Mesh());
  const { moss = 0, lichen = 0 } = k.weathered ? {} : f.S.bark, bare = (i: number) => grownOver([M.p.a[3 * i]!, M.p.a[3 * i + 1]!, M.p.a[3 * i + 2]!], M.q.a[3 * i + 2]!, moss, lichen, 40 + k.stand);
  return { index: triangles(M), words: corners(M, i => { const s = skins.get(i) ?? bare(i); return [s.furrow, s.crust, s.moss, 1]; }) };
}
