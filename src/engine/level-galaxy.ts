import { PC_PER_KM, type Vec3 } from '../core/frames';
import { Shape } from './flat-scene';
import type { Cell, Eye, WorldLevel } from './world-level';

const centre: Vec3 = [0, 0, 0];
export const sceneMetres = (eye: Eye, units: number) => units * eye.frames.scene.unitPc * 1000 / PC_PER_KM;

/** The galaxy that is the scene: one mark until it is wider than a pixel, then its stars. */
export function galaxy(empty: boolean): WorldLevel<Cell> {
  return {
    here: (_, eye) => empty ? [] : [{ address: eye.address }],
    size(_, eye) {
      const radiusM = sceneMetres(eye, eye.frames.scene.radius);
      return { distanceM: sceneMetres(eye, Math.hypot(...eye.sceneOffset)), radiusM, errorM: radiusM };
    },
    children: () => ['stars'],
    flat(_, eye, out) { out.mark(out.space(eye.frames.scene), ...centre, 0xff84d6ff, 4, 2, Shape.diamond); },
  };
}
