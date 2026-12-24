/**
 * Optional, toggleable 2D Canvas scientific & engine debug visualisers stacked over WebGPU:
 * - 3D Galactic X/Y/Z triad + 3D dust volume AABB [-4.5, 4.5]^2 x [-0.6, 0.6] + physical scale bar
 * - The octree: the brick tree's nodes by level and residency per channel, the cursor's content and step-footprint levels
 * - Morton 64-splat spatial frustum-culling AABB bricks (visible vs culled vs subdivided)
 * - Live 4-ary splat hierarchy parent -> child tetrahedral subdivision links & level nodes (L0..L3)
 * - 6-DOF Fly Mode cockpit reticle, roll horizon indicator, and speed readout
 */

import {
  cameraFocalPx,
  cameraRotationMatrix,
  cameraEye,
  projectPoint3DToScreen,
  type CameraState,
} from '../core/camera';
import type { HierarchyDebugSnapshot } from './lod-cache';
import type { OctreeCellDebugBox } from './subsystems/camera-starfield';
import type { VtDebugNode } from './volume/host';

/** The octree view's data: the tree's nodes for the channel, the starfield cells, the cursor readout. */
export interface OctreeDebug {
  nodes: readonly VtDebugNode[];
  /** The tree's root level: colours count levels below it, as the Level of detail shader view does. */
  rootLevel: number;
  stars: readonly OctreeCellDebugBox[];
  cursor: { x: number; y: number; text: string } | null;
}

/** The camera ray through screen pixel (sx, sy): eye, unit direction (world), footprint per unit distance (half resolution, as the march). */
export function screenRay(cam: CameraState, sx: number, sy: number) {
  const r = cameraRotationMatrix(cam), f = cameraFocalPx(cam);
  const xv = (sx - 0.5 * cam.width) / f, yv = (sy - 0.5 * cam.height) / f;
  const d = [0, 1, 2].map(i => xv * r[i]! + yv * r[3 + i]! - r[6 + i]!);
  const len = Math.hypot(d[0]!, d[1]!, d[2]!);
  return { eye: cameraEye(cam), dir: d.map(v => v / len) as [number, number, number], pix: 2 / f };
}
import { type DebugOverlayConfig } from './types';

const BOX_EDGES: readonly [number, number][] = [
  [0, 1],
  [1, 3],
  [3, 2],
  [2, 0],
  [4, 5],
  [5, 7],
  [7, 6],
  [6, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

function boxCorners(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): [number, number, number][] {
  return [
    [minX, minY, minZ],
    [maxX, minY, minZ],
    [minX, maxY, minZ],
    [maxX, maxY, minZ],
    [minX, minY, maxZ],
    [maxX, minY, maxZ],
    [minX, maxY, maxZ],
    [maxX, maxY, maxZ],
  ];
}

function draw3DBox(
  ctx: CanvasRenderingContext2D,
  cam: CameraState,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  strokeStyle: string,
  lineWidth = 1,
  dashed = false,
): void {
  const corners = boxCorners(minX, minY, minZ, maxX, maxY, maxZ).map((c) =>
    projectPoint3DToScreen(cam, c[0], c[1], c[2]),
  );
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  if (dashed) ctx.setLineDash([4, 4]);
  ctx.beginPath();
  for (const [i0, i1] of BOX_EDGES) {
    const p0 = corners[i0];
    const p1 = corners[i1];
    if (!p0 || !p1) continue;
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
  }
  ctx.stroke();
  ctx.restore();
}

function levelColorHex(lvl: number, alpha = 0.85): string {
  if (lvl === 0) return `rgba(72, 149, 255, ${alpha})`;
  if (lvl === 1) return `rgba(46, 230, 128, ${alpha})`;
  if (lvl === 2) return `rgba(255, 188, 42, ${alpha})`;
  return `rgba(250, 68, 226, ${alpha})`;
}

export function anyVectorOverlayActive(cfg: DebugOverlayConfig): boolean {
  return (
    cfg.showAxesAndDustBox ||
    cfg.showOctree ||
    cfg.showMortonBricks ||
    cfg.showHierarchyTree
  );
}

export function flightLabel(cam: CameraState, scale?: number): string {
  const unit = scale === undefined ? 'u' : 'kpc';
  const format = (v: number) => (v * (scale ?? 1)).toFixed(2);
  const xyz = (cam.flyPos ?? [0, 0, 0]).map(format).join(', ');
  return `FLY (${xyz}) ${unit} · ${format(cam.flySpeed ?? 2.2)} ${unit}/s`;
}

export function renderDebugOverlay(
  canvas: HTMLCanvasElement,
  cam: CameraState,
  cfg: DebugOverlayConfig,
  snap: HierarchyDebugSnapshot | null,
  dustBoundsXy = 4.5,
  dustBoundsZ = 0.6,
  octree: OctreeDebug | null = null,
  kpcPerUnit?: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (canvas.width !== cam.width || canvas.height !== cam.height) {
    canvas.width = cam.width;
    canvas.height = cam.height;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!anyVectorOverlayActive(cfg)) return;

  // 1. Morton 64-splat frustum bricks
  if (cfg.showMortonBricks && snap) {
    for (const br of snap.bricks) {
      if (!br.visible) {
        draw3DBox(
          ctx,
          cam,
          br.minX,
          br.minY,
          br.minZ,
          br.maxX,
          br.maxY,
          br.maxZ,
          'rgba(240, 82, 82, 0.24)',
          1,
          true,
        );
      } else if (br.subdivided) {
        draw3DBox(
          ctx,
          cam,
          br.minX,
          br.minY,
          br.minZ,
          br.maxX,
          br.maxY,
          br.maxZ,
          'rgba(46, 230, 128, 0.45)',
          1.15,
          false,
        );
      } else {
        draw3DBox(
          ctx,
          cam,
          br.minX,
          br.minY,
          br.minZ,
          br.maxX,
          br.maxY,
          br.maxZ,
          'rgba(88, 166, 255, 0.25)',
          0.9,
          false,
        );
      }
    }
  }

  // 2. The octree: the brick tree's nodes coloured by level (relative to
  // the root level), solid when resident in view, dashed when held for a
  // predicted eye (prefetch, LRU) and off screen, red when wanted without a
  // slot. Stars: the starfield cells until the stars join the tree (S3).
  if (cfg.showOctree && octree) {
    if (cfg.octreeChannel === 'stars') {
      for (const box of octree.stars) {
        draw3DBox(ctx, cam, box.minX, box.minY, box.minZ, box.maxX, box.maxY, box.maxZ,
          levelColorHex(Math.min(box.level, 3), 0.25 + 0.45 * box.weight), 1.1, false);
      }
    } else {
      const root = octree.rootLevel;
      for (const n of octree.nodes) {
        const [x, y, z] = n.lo, e = n.edge;
        const c = projectPoint3DToScreen(cam, x + e / 2, y + e / 2, z + e / 2);
        const inView = !!c && c[0] >= 0 && c[0] < cam.width && c[1] >= 0 && c[1] < cam.height;
        const colour = n.missing ? 'rgba(240, 64, 64, 0.8)' : levelColorHex(n.level - root, inView ? 0.6 : 0.3);
        draw3DBox(ctx, cam, x, y, z, x + e, y + e, z + e, colour, n.missing ? 1.4 : 1, !n.missing && !inView);
      }
    }
    if (octree.cursor) {
      ctx.save();
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillText(octree.cursor.text, octree.cursor.x + 12, octree.cursor.y - 8);
      ctx.restore();
    }
  }

  // 3. 3D Galaxy Dust Volume AABB + Galactic X/Y/Z Axes + Disc Circle
  if (cfg.showAxesAndDustBox) {
    draw3DBox(
      ctx,
      cam,
      -dustBoundsXy,
      -dustBoundsXy,
      -dustBoundsZ,
      dustBoundsXy,
      dustBoundsXy,
      dustBoundsZ,
      'rgba(148, 163, 184, 0.45)',
      1.15,
      false,
    );

    // Draw concentric r = 1 u and r = 3 u midplane reference rings
    for (const rad of [1.0, 3.0]) {
      ctx.save();
      ctx.strokeStyle = rad === 1.0 ? 'rgba(226, 232, 240, 0.45)' : 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      let started = false;
      for (let seg = 0; seg <= 64; seg++) {
        const ang = (seg / 64) * Math.PI * 2;
        const pt = projectPoint3DToScreen(cam, rad * Math.cos(ang), rad * Math.sin(ang), 0);
        if (!pt) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(pt[0], pt[1]);
          started = true;
        } else {
          ctx.lineTo(pt[0], pt[1]);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Galactic X (red), Y (green), Z-spin (cyan-blue) triad at origin
    const oPt = projectPoint3DToScreen(cam, 0, 0, 0);
    const extent = kpcPerUnit ? (1.5 * kpcPerUnit).toFixed(2) + ' kpc' : '1.5 u';
    const axes: [number, number, number, string, string][] = [
      [1.5, 0, 0, '#ff6b6b', `+X (${extent})`],
      [0, 1.5, 0, '#51cf66', `+Y (${extent})`],
      [0, 0, 1.0, '#339af0', '+Z (spin)'],
    ];
    if (oPt) {
      for (const [ax, ay, az, col, lbl] of axes) {
        const ePt = projectPoint3DToScreen(cam, ax, ay, az);
        if (!ePt) continue;
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(oPt[0], oPt[1]);
        ctx.lineTo(ePt[0], ePt[1]);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(lbl, ePt[0] + 5, ePt[1] + 3);
        ctx.restore();
      }
    }
  }

  // 4. 4-Ary Splat Hierarchy parent -> child tetrahedral links & nodes (L0 -> L1 -> L2 -> L3)
  if (cfg.showHierarchyTree && snap && snap.links.length > 0) {
    ctx.save();
    ctx.lineWidth = 1.15;
    for (const lnk of snap.links) {
      const p0 = projectPoint3DToScreen(cam, lnk.px, lnk.py, lnk.pz);
      const p1 = projectPoint3DToScreen(cam, lnk.cx, lnk.cy, lnk.cz);
      if (!p0 || !p1) continue;
      if (p1[0] < -40 || p1[0] > cam.width + 40 || p1[1] < -40 || p1[1] > cam.height + 40) continue;
      const col = levelColorHex(lnk.childLevel, Math.min(0.9, 0.3 + 0.65 * lnk.weight));
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p1[0], p1[1], lnk.childLevel >= 2 ? 2.0 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
