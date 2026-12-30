import { magnitude, scale, sub } from '../../../../core/math/vec';
import { parsecM } from '../../../../core/physics/constants';
import { convert, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Nebulae, NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import { Shape } from '../../debug-picture/scene';
import type { EmittingHome } from './radiance';
import type { Cell, WorldLevel } from '../../level/world';

export interface Fronts extends Cell {
  readonly frame: Frame;
  readonly field: Nebulae;
  readonly radiusM: number;
  readonly distanceM: number;
}
interface Region extends Cell {
  readonly frame: Frame;
  readonly child: NebulaNear;
  readonly distanceM: number;
}

export function outlines(drawn: Map<string, object>): WorldLevel<Region, Fronts | EmittingHome> {
  return {
    *here(home, eye) {
      const frame = 'frame' in home ? home.frame : home.galaxy.frame, { field } = home;
      if (!field) return;
      const atPc = scale(convert(eye.at, frame).offset, frame.unitPc);
      for (const child of field.children) {
        const distancePc = magnitude(sub(child.atPc, atPc));
        if (child.radiusPc * eye.focalPx >= distancePc) {
          yield { address: child.address, frame, child, distanceM: distancePc * parsecM };
        }
      }
    },
    size: ({ distanceM, child }) => ({ distanceM, radiusM: child.radiusPc * parsecM, errorM: 0 }),
    children: () => [],
    flat({ frame, child }, _, out) {
      const space = out.space(frame), previous = out.by;
      drawn.set(child.address, child);
      out.by = child.address;
      const centre = scale(child.atPc, 1 / frame.unitPc), radius = child.radiusPc / frame.unitPc;
      for (let axis = 0; axis < 3; axis++) {
        const low: Vec3 = [...centre], high: Vec3 = [...centre];
        low[axis] = centre[axis]! - radius;
        high[axis] = centre[axis]! + radius;
        out.line(space, low, high, 0xffdedede);
      }
      if (child.source) {
        const source = scale(child.source.atPc, 1 / frame.unitPc);
        drawn.set(child.source.address, child.source);
        out.line(space, centre, source, 0xffffffff);
        out.by = child.source.address;
        out.mark(space, ...source, 0xffffffff, 5, 1, Shape.cross);
      }
      out.by = previous;
    },
  };
}
