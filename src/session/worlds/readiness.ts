import { len, sub } from '../../core/math/vec';
import { convert, PC_PER_KM, type Frame, type Vec3 } from '../../core/physics/frames/coordinates';
import { Shape } from '../../engine/render/debug-picture/scene';
import type { OpenWorld } from '../../engine/render/level/open-world';
import type { Cell, Standing, WorldLevel } from '../../engine/render/level/world';

export const READY_VIEW = 'work-queue/ready';
const COLOUR: Readonly<Record<Standing, number>> = { ready: 0xff62c46a, coarse: 0xff30b0f0, missing: 0xff4040e0 };
const MARK_PX: Readonly<Record<Standing, number>> = { ready: 3, coarse: 6, missing: 10 };

interface Mark extends Cell { is: Standing; frame: Frame; position: Vec3 }

export function readyWorld(): OpenWorld {
  const level: WorldLevel<Mark> = {
    *here(parent) {
      const at = parent.standing?.();
      if (at) yield { address: parent.address + '/ready', ...at };
    },
    size({ frame, position }, eye) {
      const distanceM = len(sub(convert(eye.at, frame).offset, position)) * frame.unitPc * 1000 / PC_PER_KM;
      return { distanceM, radiusM: 0, errorM: 0 };
    },
    children: () => [],
    flat({ is, frame, position }, _eye, out) { out.mark(out.space(frame), ...position, COLOUR[is], MARK_PX[is], 2, Shape.disc); },
  };
  return {
    roots: [READY_VIEW],
    levels: ({ request }): Readonly<Record<string, WorldLevel<Cell>>> => request.debug.system === READY_VIEW ? { [READY_VIEW]: level } : {},
  };
}
