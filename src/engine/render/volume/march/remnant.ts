import { each } from '../../../../core/math/geometry/components';
import { unit, type Vector3 } from '../../../../core/math/vec';
import type { VolumeBoundRecord, VolumeLampRecord } from './layout';
import { volumeCode } from './shader';
import remnantMedium from './remnant.wgsl?raw';

export interface RemnantVolumeInput {
  readonly center: Vector3;
  readonly radius: number;
  readonly fieldAxis: Vector3;
  readonly along: number;
  readonly slope: number;
  readonly behind: number;
  readonly strandAmp: number;
  readonly dustPerUnit: number;
  readonly o3Rgb: Vector3;
  readonly haRgb: Vector3;
  readonly s2Rgb: Vector3;
  readonly smoothGlow: number;
  readonly shellThick?: number;
  readonly seed: number;
  readonly minStep?: number;
  readonly maxSteps?: number;
  readonly lamps?: readonly VolumeLampRecord[];
}

export const remnantVolumeCode = () => volumeCode(remnantMedium);

export function packRemnantVolume(input: RemnantVolumeInput): VolumeBoundRecord {
  const { center, radius, slope, behind } = input;
  const fieldAxis = unit(input.fieldAxis);
  const shellThick = input.shellThick ?? Math.max(0.012 * radius, 1e-4);
  const margin = radius * (1.35 + 2.6 * slope + behind) + 4 * shellThick;
  const leastM = each(i => center[i]! - margin);
  const sizeM: Vector3 = [2 * margin, 2 * margin, 2 * margin];
  const record = new Float32Array(24);
  record.set([...center, radius], 0);
  record.set([...fieldAxis, input.along], 4);
  record.set([slope, behind, input.strandAmp, input.dustPerUnit], 8);
  record.set([...input.o3Rgb, input.smoothGlow], 12);
  record.set([...input.haRgb, input.seed & 0xffff], 16);
  record.set([...input.s2Rgb, shellThick], 20);
  const peakLine = Math.max(
    ...input.o3Rgb, ...input.haRgb, ...input.s2Rgb,
  ) * (0.4 / shellThick) * (1 + input.strandAmp * 2.2);
  return {
    leastM,
    sizeM,
    maxExtinctionPerM: input.dustPerUnit * 1.32,
    maxEmissionPerM: Math.max(peakLine, input.smoothGlow / Math.max(radius, 1e-4), 1e-6),
    minStepM: input.minStep ?? Math.max(shellThick * 0.85, radius * 0.008),
    up: fieldAxis,
    surfaceM: 0,
    recordFirst: 0,
    recordCount: 1,
    lamps: input.lamps ?? [],
    flags: 0,
    maxSteps: input.maxSteps ?? 192,
    extras: [record],
  };
}
