import type { Vector3 } from '../../../core/physics/light/sunlight';
import { type FieldLevel, type MoonCouplingInput, type FieldModel, traceFieldLine } from '../../../makers/cosmos/magnetism/face';
import { FlatScene } from '../debug-picture/scene';
import { rotateZ } from '../../../core/physics/dynamics/harmonics';
import { unit3, basisAround, addOffset } from './basis';

export interface FieldLinesDrawOptions {
  readonly centerM?: Vector3;
  readonly level?: FieldLevel;
  readonly azimuthCount?: number;
  readonly lShells?: readonly number[];
  readonly maxRadiusM?: number;
  readonly moons?: readonly MoonCouplingInput[];
}

export interface FieldLinesDrawCounts {
  readonly lineCount: number;
  readonly segmentCount: number;
  readonly closedCount: number;
  readonly openCount: number;
}

export function drawFieldLines(
  out: Pick<FlatScene, 'line'>,
  frame: number,
  model: FieldModel,
  options: FieldLinesDrawOptions = {},
): FieldLinesDrawCounts {
  if (model.regime === 'none') {
    return { lineCount: 0, segmentCount: 0, closedCount: 0, openCount: 0 };
  }
  const center: Vector3 = options.centerM ?? [0, 0, 0];
  const level: FieldLevel = options.level ?? 'all-poles';
  const rM = model.radiusM;
  const seeds: { readonly pt: Vector3; readonly colourOverride?: number }[] = [];

  if (model.regime === 'crustal-patches') {
    for (const patch of model.subsurfaceDipoles.slice(0, 16)) {
      const dir = rotateZ(unit3(patch.positionM), model.rotationAngleRad);
      seeds.push({ pt: [dir[0] * rM * 1.03, dir[1] * rM * 1.03, dir[2] * rM * 1.03], colourOverride: 0xffe8a838 });
    }
  } else {
    const [e1, e2, axis] = basisAround(model.dipoleAxis);
    const azCount = Math.max(4, options.azimuthCount ?? 8);
    const shells = options.lShells ?? [1.8, 3.6];

    for (const lShell of shells) {
      const rStart = lShell * rM;
      if (rStart >= model.outerBoundaryRadiusM * 0.96) continue;
      for (let k = 0; k < azCount; k++) {
        const az = (2 * Math.PI * k) / azCount;
        seeds.push({
          pt: [
            rStart * (Math.cos(az) * e1[0] + Math.sin(az) * e2[0]),
            rStart * (Math.cos(az) * e1[1] + Math.sin(az) * e2[1]),
            rStart * (Math.cos(az) * e1[2] + Math.sin(az) * e2[2]),
          ],
        });
      }
    }

    for (const poleSign of [1, -1] as const) {
      const colat = 0.20;
      const sinC = Math.sin(colat);
      const cosC = Math.cos(colat) * poleSign;
      const polarAz = Math.max(4, Math.floor(azCount / 2));
      for (let k = 0; k < polarAz; k++) {
        const az = (2 * Math.PI * k) / polarAz;
        const dir: Vector3 = [
          sinC * (Math.cos(az) * e1[0] + Math.sin(az) * e2[0]) + cosC * axis[0],
          sinC * (Math.cos(az) * e1[1] + Math.sin(az) * e2[1]) + cosC * axis[1],
          sinC * (Math.cos(az) * e1[2] + Math.sin(az) * e2[2]) + cosC * axis[2],
        ];
        seeds.push({ pt: [dir[0] * rM * 1.04, dir[1] * rM * 1.04, dir[2] * rM * 1.04] });
      }
    }
    const buried = (model.star?.poles ?? []).filter(pole => Math.hypot(...pole.at) < 1);
    for (const pole of [...buried].sort((a, b) => Math.abs(b.q) - Math.abs(a.q)).slice(0, 10)) {
      const dir = rotateZ(unit3(pole.at), model.rotationAngleRad);
      seeds.push({ pt: [dir[0] * rM * 1.04, dir[1] * rM * 1.04, dir[2] * rM * 1.04], colourOverride: 0xff50d8ff });
    }
  }

  for (const moon of options.moons ?? []) {
    seeds.push({ pt: moon.positionM, colourOverride: 0xffff58f0 });
  }

  let lineCount = 0;
  let segmentCount = 0;
  let closedCount = 0;
  let openCount = 0;

  for (const seed of seeds) {
    const traced = traceFieldLine(model, seed.pt, {
      level,
      maxRadiusM: options.maxRadiusM,
      sampleCount: 48,
      maxSteps: 360,
    });
    if (!traced.ok || traced.value.pointsM.length < 2) continue;
    lineCount++;
    const line = traced.value;
    if (line.topology === 'closed') closedCount++;
    else openCount++;

    const colour = seed.colourOverride
      ?? (line.topology === 'closed'
        ? 0xfffae048
        : line.topology === 'open-north'
          ? 0xff5c8aff
          : 0xffff9848);

    for (let i = 0; i < line.pointsM.length - 1; i++) {
      const a = line.pointsM[i]!;
      const b = line.pointsM[i + 1]!;
      out.line(
        frame,
        addOffset(center, a[0], a[1], a[2]),
        addOffset(center, b[0], b[1], b[2]),
        colour,
      );
      segmentCount++;
    }
  }

  return { lineCount, segmentCount, closedCount, openCount };
}
