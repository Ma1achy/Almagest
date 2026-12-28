import type { ChangeMark } from '../../engine/render/frame/choice';
import { Shape } from '../../engine/render/debug-picture/scene';
import type { Cell, WorldLevel } from '../../engine/render/level/world';

const COLOUR: Record<ChangeMark['scope'], number> = { galaxy: 0xffffd166, star: 0xffffb703, body: 0xffff8c42, ground: 0xff00f5d4, thing: 0xff72efdd };
const SIZE_PX: Record<ChangeMark['scope'], number> = { galaxy: 9, star: 8, body: 8, ground: 7, thing: 7 };

export function changeLevel(marks: readonly ChangeMark[]): WorldLevel<Cell> {
  return {
    here: () => marks.length ? [{ address: 'changes' }] : [],
    size: () => ({ distanceM: 0, radiusM: 0, errorM: 0 }),
    children: () => [],
    flat(_, eye, out) {
      for (const m of marks) {
        const frame = eye.frames.known.find(f => f.id === m.frame);
        if (frame) out.mark(out.space(frame), m.position[0], m.position[1], m.position[2], COLOUR[m.scope], SIZE_PX[m.scope], 3, m.scope === 'ground' || m.scope === 'thing' ? Shape.pin : Shape.cross);
      }
    },
  };
}
