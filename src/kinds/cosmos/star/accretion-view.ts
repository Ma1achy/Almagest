import { convert } from '../../../core/physics/frames/coordinates';
import { magnitude, sub, type Vector3 } from '../../../core/math/vec';
import type { OpenWorld } from '../../../engine/render/level/open-world';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import type { SystemStar } from '../../../engine/render/level/system';
import type { BodyScene, Sphere } from '../../../engine/simulate/worlds/scene';
import { apart } from '../../../universe/systems/stars/feeding/record';
import { shellRadius } from '../../../universe/systems/stars/nova';
import { drawFeedingGeometry, drawLoop } from './feeding/geometry';

interface Accretion extends Cell {
  readonly frame: BodyScene['frame'];
  readonly star: Sphere;
}

const VIEW = 'stellar/accretion';

export function accretionView(): OpenWorld {
  const level: WorldLevel<Accretion> = {
    *here(parent) {
      if (!('materialize' in parent)) return;
      const made = (parent as SystemStar).materialize();
      if (!made) return;
      const { scene } = made;
      for (const star of scene.spheres) {
        if (star.eats || star.shell) yield { address: [parent.address, star.id, 'accretion'].join('/'), frame: scene.frame, star };
      }
    },
    size({ star, frame }, eye) {
      const distanceM = magnitude(sub(convert(eye.at, frame).offset, star.position));
      const radiusM = Math.max(star.eats ? apart(star.eats.feeds) : 0, star.shell ? shellRadius(star.shell) : 0);
      return { radiusM, distanceM, errorM: 0 };
    },
    children: () => [],
    flat({ star, frame }, eye, out) {
      const distanceM = magnitude(sub(convert(eye.at, frame).offset, star.position));
      const rows = out.space(frame);
      if (star.eats) {
        const px = apart(star.eats.feeds) * eye.focalPx / distanceM;
        if (px >= 1) drawFeedingGeometry(out, rows, star.position, star.eats, sidesFor(px));
      }
      if (star.shell) {
        const radiusM = shellRadius(star.shell);
        const px = radiusM * eye.focalPx / distanceM;
        if (px < 1) return;
        const sides = sidesFor(px);
        for (const axis of [0, 1, 2]) {
          drawLoop(out, rows, sides, (x, y) => {
            const point: Vector3 = [...star.position];
            point[axis]! += radiusM * x;
            point[(axis + 1) % 3]! += radiusM * y;
            return point;
          });
        }
      }
    },
  };
  return {
    roots: [VIEW],
    levels({ request }): Readonly<Record<string, WorldLevel<Cell>>> {
      return request.debug.system === VIEW ? { [VIEW]: level } : {};
    },
  };
}

// source: the circular arc sagitta used for the flat sphere in engine/render/level/system.ts.
const sidesFor = (radiusPx: number): number => Math.min(64, Math.max(8, Math.ceil(2 * Math.PI * Math.sqrt(radiusPx))));
