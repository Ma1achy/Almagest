import type { CameraState } from '../../core/camera';
import { PC_PER_KM, type Vec3 } from '../../core/frames';
import { Shape } from '../../engine/flat-scene';
import type { FlatStars } from '../../engine/flat-stars';
import type { StarHome } from '../../engine/level-stars';
import type { WorldLevel } from '../../engine/world-level';

const centre: Vec3 = [0, 0, 0];

export function stageGalaxy(empty: boolean, camera: CameraState, model: () => FlatStars): WorldLevel<StarHome> {
  return {
    here(_, eye) {
      if (empty) return [];
      const { scene } = eye.frames, unitM = scene.unitPc * 1000 / PC_PER_KM, radiusM = scene.radius * unitM;
      const galaxy = { address: eye.address, frame: scene, radiusM, get stars() { return model(); } };
      return [{ address: eye.address, galaxy, radiusM, distanceM: Math.hypot(...eye.sceneOffset) * unitM, camera,
        heart: out => { out.mark(out.space(scene), ...centre, 0xff84d6ff, 4, 2, Shape.diamond); } }];
    },
    size: ({ distanceM, radiusM }) => ({ distanceM, radiusM, errorM: radiusM }),
    children: () => ['stars'],
    flat({ heart }, _, out) { heart?.(out); },
  };
}
