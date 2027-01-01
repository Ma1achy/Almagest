import { drawShoot, type LeafSpec, type Shoot } from '../../../../makers/life/flora/leaf';
import type { Species } from '../../../../makers/life/flora/grow';
import { sat, type Mesh } from '../../../../makers/life/flora/kit';
import { projection } from '../../surface/measure';
import { cross, len, type Vector3 } from '../../../../core/math/vec';

// source: MEASURED on eight kinds of tree at ten ages (1 January 2027), what the leaves and the wood near at hand tell of themselves once they are made
const NEAR_M = { feather: [0.11, 0.1, 0.02, 0], needle: [0.13, 0.05, 0.02, 0], other: [0.08, 0.05, 0.02, 0] } as const;
export const treeErrorM = ({ shape }: LeafSpec): readonly number[] => shape === 'feather' || shape === 'needle' ? NEAR_M[shape] : NEAR_M.other;
// source: MEASURED on the 220 kinds of tree (1 January 2027), triangles of one bunch of leaves at each of those steps, by the middle of the kinds alike; the wood on nine of them
const BUNCH = { feather: [384, 7000, 65000, 250000], needle: [1200, 7500, 120000, 140000], other: [384, 2900, 25000, 106000] } as const;
export const woodTriangles = [2200, 13000, 32000, 94000] as const;
// source: MEASURED on the trees of a meadow (1 January 2027), the leaves and the wood of one tree together at each of those steps
export const treeBytes = [4e5, 1.4e6, 2.7e6, 8e6] as const;
export const bunchTriangles = ({ shape }: LeafSpec): readonly number[] => shape === 'feather' || shape === 'needle' ? BUNCH[shape] : BUNCH.other;
// source: OURS, a blade whose curl stands up by more than this is never told by fewer pieces
const CURL_M = 0.01;
const drawn = [3, 2, 1, 0] as const;

function shootLevel(leaf: LeafSpec, level: number): number {
  const chosen = drawn[level - 4]!;
  if (leaf.shape === 'needle' || leaf.shape === 'fan' || leaf.shape === 'feather') return chosen;
  // source: makers/life/flora/growth/leaf.ts leaf(), a circular midrib. The finest simplified blade has two chords, each subtending half the curl.
  const curl = leaf.curl ?? 0.4;
  const sagittaM = curl > 0 ? leaf.L / curl * (1 - Math.cos(curl / 4)) : 0;
  return sagittaM > CURL_M ? 0 : chosen;
}

export const shootMaterial = { wood: 0, leaf: 1, extra: 2 };
const told = (shoot: Shoot, chosen: number, bare: number) => drawShoot(shoot, shootMaterial, chosen, bare, undefined, undefined, true);
export function shootForm(shoot: Shoot, level: number, bare = 0) {
  const chosen = shootLevel(shoot.leaf, level), mesh = told(shoot, chosen, bare);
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
  return area * (widthM / side) ** 2 / axes.length;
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
  const { m, f, p, nt } = told(shoot, shootLevel(shoot.leaf, level), bare), shown = [0, 0, 0];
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
    const levels = new Set(drawn.map((_, i) => shootLevel(shoot.leaf, i + 4)));
    for (const level of levels) {
      const points = told(shoot, level, bare).p.get();
      for (let i = 0; i < points.length; i += 3) {
        squared = Math.max(squared, points[i]! ** 2 + points[i + 1]! ** 2 + points[i + 2]! ** 2);
      }
    }
    return Math.sqrt(squared);
  });
  measured.set(species, { bare, radiiM });
  return radiiM;
}
