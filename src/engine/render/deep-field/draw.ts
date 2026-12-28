import { FlatScene } from '../debug-picture/scene';
import type { InsideProfile } from '../../../makers/cosmos/interiors/face';
import type { FieldModel, AuroralOval, MoonCouplingInput } from '../../../makers/cosmos/magnetism/face';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { drawCoreCut } from './core-cut';
import { drawFieldLines } from './lines';
import { drawAuroralOval } from './oval';

export function drawDeepFieldDebug(
  out: FlatScene,
  frame: number,
  view: 'cut' | 'lines' | 'oval' | 'all',
  data: {
    readonly profile: InsideProfile;
    readonly field: FieldModel;
    readonly oval?: AuroralOval;
    readonly centerM?: Vector3;
    readonly starDirection?: Vector3;
    readonly moons?: readonly MoonCouplingInput[];
  },
) {
  const cut = view === 'cut' || view === 'all'
    ? drawCoreCut(out, frame, data.profile, { centerM: data.centerM })
    : { triangles: 0, lines: 0, zonesDrawn: 0 };
  const fieldLines = view === 'lines' || view === 'all'
    ? drawFieldLines(out, frame, data.field, { centerM: data.centerM, moons: data.moons })
    : { lineCount: 0, segmentCount: 0, closedCount: 0, openCount: 0 };
  const oval = (view === 'oval' || view === 'all') && data.oval
    ? drawAuroralOval(out, frame, data.oval, data.profile.shape.meanRadiusM, {
        centerM: data.centerM,
        starDirection: data.starDirection,
      })
    : { triangles: 0, lines: 0, marks: 0 };
  return { cut, fieldLines, oval };
}
