import { broken } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/matter/types';
import type { Moment } from '../../../universe/time/clock';
import type { WaterReading, WatersFace } from '../../../makers/land/waters/face';
import { sayWatersFault } from '../../../makers/land/waters/verb';
import type { GroundPoint, OwnerOf } from '../../run/fields/index';

const STILL: Vector3 = [0, 0, 0];

export function watersFieldOwners(
  face: WatersFace,
  at: Moment,
  footprintM = 0.5,
): readonly OwnerOf[] {
  let lastDir: Vector3 | null = null;
  let lastReading: WaterReading | null = null;

  const sample = (p: GroundPoint): WaterReading => {
    const d = p.dir;
    if (
      lastDir
      && lastReading
      && lastDir[0] === d[0]
      && lastDir[1] === d[1]
      && lastDir[2] === d[2]
    ) {
      return lastReading;
    }
    const res = face.at({ dir: [d[0], d[1], d[2]], footprintM }, at);
    if (!res.ok) {
      broken('watersFieldOwners query fault: ' + sayWatersFault(res.error));
    }
    lastDir = d;
    lastReading = res.value;
    return res.value;
  };

  return [
    {
      id: 'waters',
      field: 'water.level',
      value: p => {
        const r = sample(p);
        return r.surfacePresent ? r.surfaceLevelM : null;
      },
    },
    {
      id: 'waters',
      field: 'water.depth',
      value: p => {
        const r = sample(p);
        return r.surfacePresent ? r.depthM : 0;
      },
    },
    {
      id: 'waters',
      field: 'water.flow',
      value: p => sample(p).flowVectorBodyMS,
    },
    {
      id: 'waters',
      field: 'medium',
      value: p => {
        const r = sample(p);
        if (r.surfacePresent && r.depthM > 0) {
          return {
            density: r.column.densityKgM3,
            velocity: r.flowVectorBodyMS,
            kelvin: r.warmthK,
          };
        }
        const airDensity = face.world.pressurePa > 0
          ? face.world.pressurePa / (287 * Math.max(r.warmthK, 60))
          : 0;
        return {
          density: airDensity,
          velocity: STILL,
          kelvin: r.warmthK,
        };
      },
    },
  ];
}
