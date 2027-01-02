import { SCREEN, Shape } from '../../../debug-picture/scene';
import type { OpenWorld } from '../../../level/open-world';
import type { Cell, WorldLevel } from '../../../level/world';
import { cameraFocalPx } from '../state';
import { cameraFrameIn } from './lock';
import { planStretches } from './stretches';

const VIEW = 'long-lens/stretches';
const RETICLE_COLOUR = 0xff66e0ff;
const STRETCH_COLOUR = 0xffffcc55;

export function longLensOverlay(): OpenWorld {
  const level: WorldLevel<Cell> = {
    *here(_parent, eye) {
      const address = eye.camera.lock?.address ?? `${eye.address}/long-lens`;
      yield { address };
    },
    size() {
      return { distanceM: 1, radiusM: 1, errorM: 0 };
    },
    children: () => [],
    flat(_item, eye, out) {
      const cam = eye.camera;
      const cx = 0.5 * cam.width;
      const cy = 0.5 * cam.height;
      const arm = 18;
      const gap = 5;
      out.line(SCREEN, [cx - arm, cy, 0], [cx - gap, cy, 0], RETICLE_COLOUR);
      out.line(SCREEN, [cx + gap, cy, 0], [cx + arm, cy, 0], RETICLE_COLOUR);
      out.line(SCREEN, [cx, cy - arm, 0], [cx, cy - gap, 0], RETICLE_COLOUR);
      out.line(SCREEN, [cx, cy + gap, 0], [cx, cy + arm, 0], RETICLE_COLOUR);

      const focalPx = cameraFocalPx(cam);
      const targetFrame = cam.lock?.target.frame ?? eye.frames.scene;
      const sight = cameraFrameIn(cam, eye.frames, targetFrame);
      const targetM = sight.distanceM > 0 ? sight.distanceM : 1e16;
      const stretches = planStretches({
        nearM: 1,
        farM: Math.max(targetM * 10, 1e21),
        targetM,
        focalPx,
        widthPx: cam.width,
        heightPx: cam.height,
      });

      const barY = cam.height - 24;
      const barStart = 24;
      const barWidth = Math.min(200, Math.max(60, 0.2 * cam.width));
      out.line(SCREEN, [barStart, barY, 0], [barStart + barWidth, barY, 0], STRETCH_COLOUR);
      const count = Math.max(1, stretches.length);
      for (let i = 0; i < count; i++) {
        const tickX = barStart + (barWidth * i) / Math.max(1, count - 1);
        const isTarget = stretches[i]?.role === 'target';
        out.mark(SCREEN, tickX, barY, 0, isTarget ? RETICLE_COLOUR : STRETCH_COLOUR, isTarget ? 5 : 3, 2, Shape.diamond);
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
