import { drawShoot, type LeafSpec, type Shoot } from '../../../../makers/life/flora/leaf';
import type { Species } from '../../../../makers/life/flora/grow';
import { sat } from '../../../../makers/life/flora/kit';

// source: tree/index.ts level costs and far crown blade widths.
export const treeErrorM = [0.6, 0.16, 0.08, 0.04, 0.01, 0.004, 0.0012, 0.0003] as const;
const drawn = [3, 2, 1, 0] as const;

function shootLevel(leaf: LeafSpec, level: number): number {
  const chosen = drawn[level - 4]!;
  if (leaf.shape === 'needle' || leaf.shape === 'fan' || leaf.shape === 'feather') return chosen;
  // source: makers/life/flora/growth/leaf.ts leaf(), a circular midrib. The finest simplified blade has two chords, each subtending half the curl.
  const curl = leaf.curl ?? 0.4;
  const sagittaM = curl > 0 ? leaf.L / curl * (1 - Math.cos(curl / 4)) : 0;
  return sagittaM > treeErrorM[4] ? 0 : chosen;
}

export const shootMaterial = { wood: 0, leaf: 1, extra: 2 };
export function shootForm(shoot: Shoot, level: number, bare = 0) {
  const mesh = drawShoot(shoot, shootMaterial, shootLevel(shoot.leaf, level), bare);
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

const measured = new WeakMap<Species, { bare: number; radiiM: number[] }>();

export function shootRadiiM(species: Species, shoots: Shoot[], bare = 0) {
  const saved = measured.get(species);
  if (saved?.bare === bare) return saved.radiiM;
  const radiiM = shoots.map(shoot => {
    let squared = 0;
    const levels = new Set(drawn.map((_, i) => shootLevel(shoot.leaf, i + 4)));
    for (const level of levels) {
      const points = drawShoot(shoot, shootMaterial, level, bare).p.get();
      for (let i = 0; i < points.length; i += 3) {
        squared = Math.max(squared, points[i]! ** 2 + points[i + 1]! ** 2 + points[i + 2]! ** 2);
      }
    }
    return Math.sqrt(squared);
  });
  measured.set(species, { bare, radiiM });
  return radiiM;
}
