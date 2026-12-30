import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/matter/types';
import type { Made } from '../../shared/records/things';
import type { Assembly } from '../kit/parts';
import { cooler, hull, port, tank, wing, type Hull } from './parts';
import { Chance, Solid, type Frame3 } from './solid';
import type { Stuff } from './stuff';

export type Shape = { readonly frame: Frame3 } & (
  | { readonly form: 'block'; readonly sizeM: Vector3; readonly stuff: Stuff }
  | { readonly form: 'tank'; readonly radiusM: number; readonly lengthM: number; readonly stuff: Stuff }
  | { readonly form: 'port'; readonly radiusM: number }
  | { readonly form: 'hull'; readonly lines: Hull; readonly seed: number }
  | { readonly form: 'collector'; readonly areaM2: number; readonly widthM: number; readonly seed: number; readonly stream: number }
  | { readonly form: 'radiator'; readonly areaM2: number; readonly widthM: number }
);

function form(solid: Solid, shape: Shape) {
  const { frame } = shape;
  switch (shape.form) {
    case 'block': return solid.slab(frame, shape.sizeM, shape.stuff);
    case 'tank': return tank(solid, frame, shape.radiusM, shape.lengthM, shape.stuff);
    case 'port': return port(solid, frame, shape.radiusM);
    case 'hull': return hull(solid, frame, shape.lines, shape.seed);
    case 'collector': return wing(solid, frame, shape.areaM2, shape.widthM, new Chance(shape.seed, shape.stream));
    case 'radiator': return cooler(solid, frame, shape.areaM2, shape.widthM);
    default: return unhandled(shape);
  }
}

export function solidAt(
  assembly: Assembly<readonly Shape[]>, cellM: number,
): Result<Made, { readonly kind: 'invalid-cell'; readonly cellM: number } | { readonly kind: 'part-not-in-yet'; readonly what: string }> {
  if (!(Number.isFinite(cellM) && cellM > 0)) return failed({ kind: 'invalid-cell', cellM });
  const solid = new Solid(cellM);
  for (const part of assembly.parts) {
    if (!part.shape) return failed({ kind: 'part-not-in-yet', what: 'the shape of ' + part.id });
    for (const shape of part.shape) form(solid, shape);
  }
  return succeeded(solid.made());
}
