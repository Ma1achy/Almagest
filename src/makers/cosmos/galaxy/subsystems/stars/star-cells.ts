import * as det from '../../../../../core/math/det';
import { stellarFrustum, type StellarView } from '../../scene/stellar/view';
import { pixelFootprint } from '../../../../../core/math/geometry/projection';
import { risingRamp as smoothstep01 } from '../../../../../core/math/smooth';
import { binaryDriftCells, STELLAR_REACH_CELLS, vtCellSize, VT_LEVEL_MAX } from '../../../../../universe/web/lattice';
import { twoRings, type Neighbourhood } from '../../../../../universe/web/octree';
import { stellarFocusFraction } from '../../scene/stellar/focus';
import { type GalaxyStructureContext } from '../galaxy-field';
import { evalDiscWarpZ } from '../disc/warp';

export function stellarLevels(focalPx: number, targetDepth: number, distanceToGalaxy: number, near: number) {
  for (let level = 1; level <= VT_LEVEL_MAX; level++) {
    const edge = vtCellSize(level), focus = stellarFocusFraction(edge, distanceToGalaxy) * targetDepth;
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
}

export function starCells(sight: StellarView, ctx: GalaxyStructureContext, past: number) {
  const { eye, focalPx } = sight;
  const [ex, ey, ez] = eye;
  const nearClip = Math.max(sight.nearClip ?? .012, 1.5e-4);
  const radial = det.hypot(ex, ey);
  const mid = evalDiscWarpZ(ctx, Math.min(radial, 4.5), det.atan2(ey, ex));
  const height = Math.max(ctx.params.thick * 1.35, .085);
  const disc = det.hypot(Math.max(radial - 3.4, 0), Math.max(Math.abs(ez - mid) - height, 0));
  const sphere = ctx.wEllip > .5 ? 2.4 : Math.max(ctx.params.bulgeSize * 1.4, .22);
  const distance = Math.min(disc, Math.max(det.hypot(radial, ez) - sphere, 0));
  const centre = det.hypot(radial, ez);
  const levels = stellarLevels(focalPx, centre, distance, nearClip);
  const windows: StarWindow[] = [], extra: StarWindow[] = [];
  for (let level = 1; level <= Math.max(levels, 3); level++) {
    const edge = vtCellSize(level);
    const fromCentre = 1 - stellarFocusFraction(edge, distance);
    const fx = ex * fromCentre, fy = ey * fromCentre, fz = ez * fromCentre;
    const reach = STELLAR_REACH_CELLS + binaryDriftCells(level);
    const limit2 = det.whole((reach * edge), 2);
    const px = (focalPx / Math.max(centre, nearClip)) * edge;
    const bulge = level <= 3 && distance < .45 && centre > 1.1*edge && centre < 3.6 && px > 24 && px < 2900
      ? smoothstep01(24, 26, px) * (1 - smoothstep01(2600, 2900, px)) * (1 - smoothstep01(3.25, 3.6, centre)) *
        smoothstep01(1.1*edge, 1.85*edge, centre) * (1 - smoothstep01(.15, .45, distance))
      : 0;
    function window(primary: boolean): StarWindow {
      const x0 = primary ? fx : 0, y0 = primary ? fy : 0, z0 = primary ? fz : 0;
      const cells = twoRings(level, x0, y0, z0, (x, y, z) => {
        const within = intersects(x, y, z, edge, fx, fy, fz, limit2);
        if (primary ? !within : within && level <= levels) return false;
        if (!primary && !intersects(x, y, z, 1, 0, 0, 0, (STELLAR_REACH_CELLS * STELLAR_REACH_CELLS))) return false;
        return true;
      });
      return { ...cells, edge, primary, bulge, fx: x0, fy: y0, fz: z0, scale: primary ? 1 : bulge };
    }
    if (level <= levels) windows.push(window(true));
    if (bulge) extra.push(window(false));
  }
  windows.push(...extra);
  return { eye, focalPx, nearClip, levels, windows, visible: stellarFrustum(sight, past) };
}
