import type { LaidMaterial } from '../scene';

export const OLD_MAT = 24;
const OLD_WARM = 20;
export function packOld(m: LaidMaterial): number[] {
  const warm = m.warm ?? [0, 0, 0, 0];
  if (m.raw) return [m.kind, ...m.raw, ...Array<number>(OLD_WARM - 1 - m.raw.length).fill(0), ...warm];
  const t = m.tran ?? [0, 0, 0], e = m.emit ?? [0, 0, 0];
  return [m.kind, m.vein ?? 0, m.tex ?? 0, m.held ? 1 : 0, ...m.refl, ...t, m.rough ?? 0.6, m.f0 ?? 0.04, m.nv ?? 8, m.bump ?? 0, m.moss ?? 0, m.spot ?? 0, m.lichen ?? 0, ...e, ...warm];
}

export const DRESSES = ['plain', 'stuff', 'built', 'reef', 'sea', 'isle', 'bed', 'tiny'] as const;
export type Dress = typeof DRESSES[number];
export const dressOf = (kind: number): Dress => kind === 71 ? 'sea' : kind === 72 ? 'isle' : kind === 74 ? 'bed' : kind === 75 ? 'tiny' : kind === 61 ? 'reef'
  : kind >= 20 && kind < 30 ? 'built' : kind >= 10 && kind < 70 ? 'stuff' : 'plain';
