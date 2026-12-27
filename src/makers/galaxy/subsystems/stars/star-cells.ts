import { cameraFocalPx, cameraFrame, cameraRotationMatrix, pixelFootprint, type CameraState } from '../../../../core/camera/state';
import { smoothstep01 } from '../../../../core/math/smooth';
import { binaryLevel, cellReach, vtCellSize, VT_LEVEL_MAX } from '../../../../universe/web/lattice';
import { twoRings, type Neighbourhood } from '../../../../universe/web/octree';
import { stellarFocus } from '../../scene/stellar/focus';
import { evalDiscWarpZ, type GalaxyStructureContext } from '../galaxy-field';

const focusAt = (edge: number, distance: number, target: number) => smoothstep01(1.15*edge, 2.4*edge, distance) * target;

export function stellarLevels(focalPx: number, targetDepth: number, distanceToGalaxy: number, near: number) {
  for (let level = 1; level <= VT_LEVEL_MAX; level++) {
    const edge = vtCellSize(level), focus = focusAt(edge, distanceToGalaxy, targetDepth);
    const footprint = pixelFootprint(Math.max(focus, 1.05*edge, near), focalPx);
    if (edge < 20*footprint || (focus < near && 1.96*edge <= near*.35)) return level - 1;
  }
  return VT_LEVEL_MAX;
}

function intersects(x: number, y: number, z: number, edge: number, fx: number, fy: number, fz: number, limit2: number) {
  const dx = Math.max(x * edge - fx, 0, fx - (x + 1) * edge);
  const dy = Math.max(y * edge - fy, 0, fy - (y + 1) * edge);
  const dz = Math.max(z * edge - fz, 0, fz - (z + 1) * edge);
  return dx*dx + dy*dy + dz*dz < limit2;
}

export interface StarWindow extends Neighbourhood {
  edge: number;
  fx: number; fy: number; fz: number;
  bulge: number; scale: number; primary: boolean;
  /** Share of a star at this distance from the eye that this level shows. */ coverage(distance: number): number;
}

export function starCells(camera: CameraState, ctx: GalaxyStructureContext, past: number, ahead = false) {
  const r = cameraRotationMatrix(camera), { eye, origin, shift } = cameraFrame(camera);
  const [ex, ey, ez] = eye;
  const focalPx = cameraFocalPx(camera), nearClip = Math.max(camera.nearClip ?? .012, 1.5e-4);
  const halfX = camera.width / 2, halfY = camera.height / 2;
  const more = (half: number) => past ? focalPx * Math.tan(Math.min(1.5, Math.atan(half / focalPx) + past)) - half : 0;
  const moreX = more(halfX), moreY = more(halfY);
  const visible = (x: number, y: number, z: number, radius: number) => {
    const dx = x - origin[0], dy = y - origin[1], dz = z - origin[2];
    const depth = shift - (r[6]! * dx + r[7]! * dy + r[8]! * dz);
    if (depth + radius <= nearClip) return false;
    if (depth <= radius + nearClip) return true;
    const scale = focalPx / depth;
    const sx = halfX + (r[0]! * dx + r[1]! * dy + r[2]! * dz) * scale;
    const sy = halfY + (r[3]! * dx + r[4]! * dy + r[5]! * dz) * scale;
    const pad = radius * (focalPx / Math.max(depth - radius, nearClip)) * (ahead ? 1.5 : 1.35) + (ahead ? 40 : 24);
    return sx + pad >= -moreX && sx - pad <= camera.width + moreX && sy + pad >= -moreY && sy - pad <= camera.height + moreY;
  };

  const radial = Math.hypot(ex, ey);
  const mid = evalDiscWarpZ(ctx, Math.min(radial, 4.5), Math.atan2(ey, ex));
  const height = Math.max(ctx.params.thick * 1.35, .085);
  const disc = Math.hypot(Math.max(radial - 3.4, 0), Math.max(Math.abs(ez - mid) - height, 0));
  const sphere = ctx.wEllip > .5 ? 2.4 : Math.max(ctx.params.bulgeSize * 1.4, .22);
  const distance = Math.min(disc, Math.max(Math.hypot(radial, ez) - sphere, 0));
  const { tOrigin: centre, tRayTarget: target, focus: focusOf } = stellarFocus(camera, distance);
  const levels = stellarLevels(focalPx, target, distance, nearClip);
  const miss = Math.hypot(ex - centre * r[6]!, ey - centre * r[7]!, ez - centre * r[8]!);
  const windows: StarWindow[] = [], extra: StarWindow[] = [];
  for (let level = 1; level <= Math.max(levels, 3); level++) {
    const edge = vtCellSize(level), { tFocus: focus, coverage } = focusOf(edge);
    if (!coverage(focus - cellReach(level) * edge)) continue;
    const fx = ex - focus * r[6]!, fy = ey - focus * r[7]!, fz = ez - focus * r[8]!;
    const radius = (level >= binaryLevel ? .897 : .867) * edge, limit2 = (cellReach(level) * edge) ** 2;
    const px = (focalPx / Math.max(centre, nearClip)) * edge;
    const bulge = level <= 3 && distance < .45 && centre > 1.1*edge && centre < 3.6 && miss < 1.35 && px > 24 && px < 2900
      ? smoothstep01(24, 26, px) * (1 - smoothstep01(2600, 2900, px)) * (1 - smoothstep01(3.25, 3.6, centre)) *
        smoothstep01(1.1*edge, 1.85*edge, centre) * (1 - smoothstep01(.65, 1.35, miss)) * (1 - smoothstep01(.15, .45, distance))
      : 0;
    function window(primary: boolean): StarWindow {
      const x0 = primary ? fx : 0, y0 = primary ? fy : 0, z0 = primary ? fz : 0;
      const cells = twoRings(level, x0, y0, z0, (x, y, z) => {
        const within = intersects(x, y, z, edge, fx, fy, fz, limit2);
        if (primary ? !within : within && level <= levels) return false;
        if (!primary && !intersects(x, y, z, 1, 0, 0, 0, 1.96 ** 2)) return false;
        return visible((x+.5)*edge, (y+.5)*edge, (z+.5)*edge, radius);
      });
      return { ...cells, edge, primary, coverage, bulge, fx: x0, fy: y0, fz: z0, scale: primary ? 1 : bulge };
    }
    if (level <= levels) windows.push(window(true));
    if (bulge) extra.push(window(false));
  }
  windows.push(...extra);
  return { eye, focalPx, nearClip, levels, windows };
}
