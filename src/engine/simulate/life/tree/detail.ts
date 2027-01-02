import * as det from '../../../../core/math/det';
import { drawShoot, type Alike, type LeafSpec, type Shoot } from '../../../../makers/life/flora/leaf';
import type { Species } from '../../../../makers/life/flora/grow';
import { sat, type Mesh } from '../../../../makers/life/flora/kit';
import { projection } from '../../surface/measure';
import { cross, len, type Vector3 } from '../../../../core/math/vec';

// source: MEASURED on twelve trees of ten kinds (1 January 2027), what the leaves and the wood near at hand tell of themselves once they are made
const NEAR_M = { feather: [0.1, 0.03, 0.009, 0.006, 0], needle: [0.13, 0.03, 0.012, 0.004, 0], other: [0.05, 0.025, 0.01, 0.008, 0] } as const;
const nearM = ({ shape }: LeafSpec): readonly number[] => shape === 'feather' || shape === 'needle' ? NEAR_M[shape] : NEAR_M.other;
// source: OURS, even the whole tree tells something, a micrometre, and a mesh that is no better than the sprays before it is passed over: it tells a hair more than the next that is
const LEAST_M = 1e-6, HAIR = 1.0001;
export const treeErrorM = (leaf: LeafSpec, spraysM = Infinity): readonly number[] => {
  const all = nearM(leaf).map(x => Math.max(x, LEAST_M)), better = all.findIndex(x => x < spraysM);
  return all.map((x, i) => i < better ? all[better]! * det.pow(HAIR, (better - i)) : x);
};
// source: MEASURED on the 220 kinds of tree (1 January 2027), triangles of one bunch of leaves at each of those steps, by the middle of the kinds alike; the wood on nine of them
const BUNCH = { feather: [512, 2200, 11900, 45000, 195000], needle: [960, 3650, 12700, 78000, 110000], other: [1024, 1920, 5120, 21000, 106000] } as const;
export const woodTriangles = [2200, 2200, 13000, 32000, 94000] as const;
// source: MEASURED on the trees of a meadow (1 January 2027), the leaves and the wood of one tree together at each of those steps
export const treeBytes = [4e5, 4.5e5, 1.5e6, 2.7e6, 8e6] as const;
export const bunchTriangles = ({ shape }: LeafSpec): readonly number[] => shape === 'feather' || shape === 'needle' ? BUNCH[shape] : BUNCH.other;
// source: OURS, a blade whose curl stands up by more than this is never told by fewer pieces
const CURL_M = 0.01;
// source: OURS, the leaves of a shoot at each step from the coarsest: what makers/life/flora draws, and how its leaves are told there
interface Told { readonly chosen: number; readonly alike?: (leaf: LeafSpec) => Alike }
const compound = (leaf: LeafSpec) => leaf.shape === 'feather';
const STEPS: readonly Told[] = [
  { chosen: 3, alike: leaf => leaf.shape === 'needle' ? { leaflets: 0 } : { most: 10, keep: 0.25, leaflets: 0 } },
  { chosen: 3, alike: leaf => leaf.shape === 'needle' ? { keep: 0.05 } : compound(leaf) ? { most: 48, keep: 1, leaflets: 0 } : { most: 20, keep: 0.5 } },
  { chosen: 2, alike: leaf => leaf.shape === 'needle' ? { keep: 0.15 } : compound(leaf) ? { most: 24, keep: 1, leaflets: 2 } : { most: 48, keep: 1 } },
  { chosen: 1 }, { chosen: 0 },
];
// source: OURS, the coarsest leaves and the finest of a tree near at hand
export const LEAVES = { first: 3, last: 7 } as const;
const stepOf = (level: number) => STEPS[level - LEAVES.first]!;

function shootLevel(leaf: LeafSpec, level: number): number {
  const { chosen } = stepOf(level);
  if (leaf.shape === 'needle' || leaf.shape === 'fan' || leaf.shape === 'feather') return chosen;
  // source: makers/life/flora/growth/leaf.ts leaf(), a circular midrib. The finest simplified blade has two chords, each subtending half the curl.
  const curl = leaf.curl ?? 0.4;
  const sagittaM = curl > 0 ? leaf.L / curl * (1 - det.cos(curl / 4)) : 0;
  return sagittaM > CURL_M ? 0 : chosen;
}

// source: OURS, a leaf that stands for several is off by half of what its side is more than theirs, as a spray is by half its side (sprays.ts halfSide)
export function swellM(shoot: Shoot, level: number): number {
  const sideM = (of: number) => { const { m, f, p, nt } = told(shoot, of, 0), pieces = new Map<number, number>(), root = Int32Array.from({ length: p.get().length / 3 }, (_, i) => i), find = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]!]!; return i; };
    const leaf = Array.from({ length: nt }, (_, t) => t).filter(t => m[t] === shootMaterial.leaf);
    for (const t of leaf) for (const k of [1, 2]) root[find(f.a[3 * t + k]!)] = find(f.a[3 * t]!);
    let sum = 0;
    for (const t of leaf) { const [a, b, c] = [0, 1, 2].map(k => 3 * f.a[3 * t + k]!) as [number, number, number], side = (from: number) => [0, 1, 2].map(k => p.a[from + k]! - p.a[a + k]!) as Vector3, one = 0.5 * len(cross(side(b), side(c))), at = find(f.a[3 * t]!); pieces.set(at, (pieces.get(at) ?? 0) + one); sum += one; }
    return Math.sqrt(sum / Math.max(1, pieces.size)); };
  return Math.max(0, sideM(level) - sideM(LEAVES.last)) / 2;
}

export const shootMaterial = { wood: 0, leaf: 1, extra: 2 };
const told = (shoot: Shoot, level: number, bare: number) => drawShoot(shoot, shootMaterial, shootLevel(shoot.leaf, level), bare, undefined, undefined, stepOf(level).alike?.(shoot.leaf) ?? {});
export function shootForm(shoot: Shoot, level: number, bare = 0) {
  const chosen = shootLevel(shoot.leaf, level), mesh = told(shoot, level, bare);
  if (chosen) holdCover(mesh, drawShoot(shoot, shootMaterial, 0, bare));
  const part = new Uint8Array(mesh.nv);
  for (let i = 0; i < mesh.nt; i++) {
    if (mesh.m[i] === shootMaterial.leaf) continue;
    const material = mesh.m[i] === shootMaterial.wood ? 1 : 2;
    for (let j = 0; j < 3; j++) part[mesh.f.a[3 * i + j]!] = material;
  }
  const four = (i: number) => [
    [0, 1, 0.25][part[i]!]!, sat(mesh.c.a[3 * i + 1]! / 2),
    sat(0.5 + 0.5 * mesh.t.a[3 * i]!), sat(mesh.t.a[3 * i + 1]!),
  ] as const;
  return { mesh, four };
}

// source: OURS, a shoot that grows by less than this shows it in no pixel
const SIDE = 128, ROUNDS = 4, SAME = 0.005;
function coverM2(p: Float32Array, f: Uint32Array, widthM: number, stands: boolean): number {
  const axes = stands ? [0, 1] : [0, 1, 2], side = stands ? 4 * SIDE : SIDE;
  let area = 0;
  for (const axis of axes) {
    const seen = projection(side, [0, 0, 0], widthM, axis);
    seen.draw({ p, f });
    area += seen.sum().area;
  }
  return area * det.whole((widthM / side), 2) / axes.length;
}
// source: OURS, a coarser shoot grows about its own middle until it hides as much as the full one, so a crown holds its cover and its shade
export function holdCover(mesh: Mesh, full: Mesh, stands = false): void {
  const f = Uint32Array.from(mesh.f.get()), whole = full.p.get(), middle = [0, 1, 2].map(k => { let sum = 0; for (let i = k; i < whole.length; i += 3) sum += whole[i]!; return stands && k === 2 ? 0 : 3 * sum / whole.length; });
  const reachM = whole.reduce((most, x) => Math.max(most, Math.abs(x)), 0), wide = 2.6 * reachM, want = coverM2(Float32Array.from(whole), Uint32Array.from(full.f.get()), wide, stands);
  for (let round = 0; round < ROUNDS; round++) {
    const grown = Math.sqrt(want / coverM2(Float32Array.from(mesh.p.get()), f, wide, stands));
    for (let i = 0; i < 3 * mesh.nv; i++) mesh.p.a[i] = middle[i % 3]! + grown * (mesh.p.a[i]! - middle[i % 3]!);
    if (Math.abs(grown - 1) < SAME) break;
  }
}

// source: Cauchy's surface area formula, a closed twig shows a quarter of its skin and an open leaf half of its sheet
export function shootShares(shoot: Shoot, level: number, bare = 0): { wood: number; extra: number } {
  const { m, f, p, nt } = told(shoot, level, bare), shown = [0, 0, 0];
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [0, 1, 2].map(k => 3 * f.a[3 * t + k]!) as [number, number, number], side = (from: number) => [0, 1, 2].map(k => p.a[from + k]! - p.a[a + k]!) as Vector3;
    const skin = m[t] === shootMaterial.wood;
    shown[m[t]!]! += 0.5 * len(cross(side(b), side(c))) * (skin ? 0.25 : 0.5);
  }
  const all = shown[0]! + shown[1]! + shown[2]!;
  return all ? { wood: shown[shootMaterial.wood]! / all, extra: shown[shootMaterial.extra]! / all } : { wood: 0, extra: 0 };
}

const measured = new WeakMap<Species, { bare: number; radiiM: number[] }>();

export function shootRadiiM(species: Species, shoots: Shoot[], bare = 0) {
  const saved = measured.get(species);
  if (saved?.bare === bare) return saved.radiiM;
  const radiiM = shoots.map(shoot => {
    let squared = 0;
    for (let level: number = LEAVES.first; level <= LEAVES.last; level++) {
      const points = told(shoot, level, bare).p.get();
      for (let i = 0; i < points.length; i += 3) {
        squared = Math.max(squared, det.whole(points[i]!, 2) + det.whole(points[i + 1]!, 2) + det.whole(points[i + 2]!, 2));
      }
    }
    return Math.sqrt(squared);
  });
  measured.set(species, { bare, radiiM });
  return radiiM;
}
