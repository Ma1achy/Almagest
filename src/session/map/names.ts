import { projectPoint3DToScreen, type CameraState } from '../../engine/render/camera/flight/state';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { smoothstep01 } from '../../core/math/smooth';
import { faded } from '../../engine/render/debug-picture/cells';
import type { FlatScene } from '../../engine/render/debug-picture/scene';
import { systemMarkPx } from '../../engine/render/level/system';

// source: engine/render/drawing/dots.ts, seven rows of capitals and two for tails. flight-label.ts writes two pixels per dot.
const DOT_PX = 2, HEIGHT_PX = 9 * DOT_PX;

interface Box { left: number; top: number; right: number; bottom: number }
interface Name {
  atM: Vec3; text: string; colour: number; xPx: number; yPx: number; radiusPx: number; depthM: number;
}

export class SystemNames {
  private readonly occupied: Box[] = [];
  private readonly names: Name[] = [];

  begin() {
    this.occupied.length = 0;
    this.names.length = 0;
  }

  add(camera: CameraState, focalPx: number, atM: Vec3, radiusM: number, text: string, colour: number, share: number, orbitM?: number) {
    const point = projectPoint3DToScreen(camera, ...atM);
    if (!point) return;
    const [xPx, yPx, depthM] = point;
    if (depthM <= radiusM || xPx < 0 || xPx > camera.width || yPx < 0 || yPx > camera.height) return;
    // source: project the sphere's tangent cone. Off axis the ellipse centre shifts away from the optical axis.
    const slope = radiusM / Math.sqrt(depthM * depthM - radiusM * radiusM);
    const offPx = Math.max(Math.abs(xPx - camera.width / 2), Math.abs(yPx - camera.height / 2));
    const radiusPx = slope * (Math.hypot(focalPx, offPx, offPx * slope) + offPx * slope);
    const half = Math.max(systemMarkPx / 2, radiusPx);
    this.occupied.push({ left: xPx - half, top: yPx - half, right: xPx + half, bottom: yPx + half });
    if (orbitM !== undefined) share *= smoothstep01(HEIGHT_PX, 2 * HEIGHT_PX, 2 * orbitM * focalPx / depthM);
    const ink = faded(colour, share);
    if (!(ink >>> 24)) return;
    this.names.push({ atM, text, colour: ink, xPx, yPx, depthM, radiusPx });
  }

  draw(out: FlatScene, frame: number, camera: CameraState, earlier: readonly SystemNames[]) {
    this.names.sort((a, b) => b.radiusPx - a.radiusPx || a.depthM - b.depthM);
    for (const { atM, text, colour, xPx, yPx, radiusPx } of this.names) {
      const width = out.textWidth(text, DOT_PX);
      const gap = Math.ceil(Math.max(systemMarkPx / 2, radiusPx)) + 2 * DOT_PX;
      const place = (dx: number, dy: number) => {
        const left = xPx + dx, top = yPx + dy, right = left + width, bottom = top + HEIGHT_PX;
        if (left < 0 || top < 0 || right > camera.width || bottom > camera.height) return false;
        const overlaps = (b: Box) => left < b.right && right > b.left && top < b.bottom && bottom > b.top;
        if (this.occupied.some(overlaps) || earlier.some(names => names.occupied.some(overlaps))) return false;
        this.occupied.push({ left: left - DOT_PX, top: top - DOT_PX, right: right + DOT_PX, bottom: bottom + DOT_PX });
        out.text(frame, atM, text, colour, dx, dy, DOT_PX);
        return true;
      };
      if (place(gap, -HEIGHT_PX / 2) || place(-gap - width, -HEIGHT_PX / 2)) continue;
      const above = -gap - HEIGHT_PX;
      if (place(-width / 2, above) || place(-width / 2, gap)) continue;
      if (place(gap, above) || place(-gap - width, above)) continue;
      if (!place(gap, gap)) place(-gap - width, gap);
    }
  }
}
