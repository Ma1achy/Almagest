// source: cloud/living-places adea8756b (living-ground/plants.ts fern)
import { GOLD, Mesh, Rand, type Vector3, along, sat, scale } from '../../../makers/life/flora/kit';
import { holdingCover } from '../../../makers/life/flora/growth/cover';
import { leaf } from '../../../makers/life/flora/leaf';
import { type Put, bunches } from '../../../makers/life/flora/pack';
import type { Made } from '../../../makers/shared/records/things';

export const FERNS = 4;
const BLADE = 1, STALK = 0;
export function fern(seed: number, fine: 0 | 1 | 2): Mesh {
  const M = new Mesh(), R = new Rand(seed * 77 + 5), n = 10 + seed % 4;
  for (let i = 0; i < n; i++) {
    const a = i * GOLD, t = i / n, L = 0.45 + 0.35 * R.u(), off = 1.25 - 0.75 * t, d: Vector3 = [Math.cos(a) * Math.sin(off), Math.sin(a) * Math.sin(off), Math.cos(off)];
    leaf(M, { shape: 'feather', L, W: L * 0.34 * (0.9 + 0.2 * R.u()), pairs: 24, twice: fine < 2, deep: 0.3, curl: 1.25 + 0.5 * R.u(), stalk: 0.1 }, along(d, [0, 0, 1], [0.02 * Math.cos(a), 0.02 * Math.sin(a), 0]), BLADE, 1, scale([1, 1, 1], 0.8 + 0.4 * R.u()), fine, STALK);
  }
  return M;
}
export const forms = (fine: 0 | 1 | 2): Mesh[] => Array.from({ length: FERNS }, (_, k) => fine ? holdingCover(fern(k, fine), fern(k, 0)) : fern(k, 0));
export function library(fine: 0 | 1 | 2): Made {
  const made = forms(fine).map(mesh => { const wooden = new Uint8Array(mesh.nv); for (let i = 0; i < mesh.nt; i++) if (mesh.m[i] === STALK) for (let q = 0; q < 3; q++) wooden[mesh.f.a[3 * i + q]!] = 1; return { mesh, four: (i: number) => [wooden[i] ? 1 : 0, sat(mesh.c.a[3 * i + 1]! / 2), sat(0.5 + 0.5 * mesh.t.a[3 * i]!), sat(mesh.t.a[3 * i + 1]!)] as const }; });
  return bunches(made, made.map((_, k): Put => ({ at: [0, 0, 0], along: [0, 0, 1], up: [1, 0, 0], size: 1, tone: 0.5, lit: 1, variant: k })), 1);
}
export const REACH = 0.95;
