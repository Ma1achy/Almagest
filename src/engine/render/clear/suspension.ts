import { add, dot, type Vector3 } from '../../../core/math/vec';
import { byName } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { ClearMedium } from './contract';
import { u32AsF32, type PushVector } from './words';

export interface Suspension {
  readonly seed: number;
  readonly timeS: number;
  readonly eyeM: Vector3;
  readonly right: Vector3;
  readonly down: Vector3;
  readonly forward: Vector3;
  readonly populations: readonly {
    readonly address: string;
    readonly velocityMps: Vector3;
    readonly radiusM: number;
    readonly numberPerM3: number;
    readonly scatteringShare: number;
  }[];
}

export function writeSuspensions(media: readonly ClearMedium[], next: () => number, push: PushVector): Answer<number[]> {
  const offsets: number[] = [];
  for (const medium of media) {
    const field = medium.suspension;
    if (!field) { offsets.push(0); continue; }
    const { right, down, forward, populations } = field;
    const axes = [right, down, forward];
    const orthonormal = axes.every((a, i) => axes.every((b, j) => Math.abs(dot(a, b) - Number(i === j)) < 1e-5));
    if (!orthonormal || populations.length > 4 || populations.reduce((sum, p) => sum + p.scatteringShare, 0) > 1) {
      return failed({ kind: 'outside-law', law: 'suspension', says: 'Give orthonormal camera axes and up to four populations sharing at most the available scattering.' });
    }
    offsets.push(next());
    push(...right, populations.length);
    push(...down, 0);
    push(...forward, 0);
    for (const p of populations) {
      const cellM = Math.cbrt(1 / p.numberPerM3);
      if (!(p.radiusM > 0 && cellM >= 2 * p.radiusM && Number.isFinite(cellM) && p.scatteringShare >= 0)) {
        return failed({ kind: 'outside-law', law: 'suspension', says: 'Give positive radii and concentrations with room between grains and nonnegative scattering shares.' });
      }
      const originM = add(field.eyeM, p.velocityMps, -field.timeS);
      const seed = byName(byName(field.seed, 'land', medium.address), 'part', p.address);
      push(...originM, u32AsF32(seed));
      push(cellM, p.radiusM, p.scatteringShare, 0);
    }
  }
  return succeeded(offsets);
}
