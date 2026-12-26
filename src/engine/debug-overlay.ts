/**
 * Optional, toggleable 2D Canvas scientific & engine debug visualisers stacked over WebGPU:
 * - 3D Galactic X/Y/Z triad + 3D dust volume AABB [-4.5, 4.5]^2 x [-0.6, 0.6] + physical scale bar
 * - The octree: the brick tree's nodes by level and residency per channel, the cursor's content and step-footprint levels
 * - 6-DOF Fly Mode cockpit reticle, roll horizon indicator, and speed readout
 */

import {
  cameraFocalPx,
  cameraRotationMatrix,
  cameraEye,
  projectPoint3DToScreen,
  type CameraState,
} from '../core/camera';
import { worldPoint, type TreePicture } from './volume/scene-look';
import type { VtDebugNode } from './volume/scene';
import { cellLines, levelColour, levelRange } from './tree-lines';

export interface OctreeDebug extends TreePicture {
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
import type { DebugOverlayConfig } from '../makers/galaxy/types';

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
  place?: VtDebugNode['place'],
): void {
  const corners = boxCorners(minX, minY, minZ, maxX, maxY, maxZ).map((c) =>
    projectPoint3DToScreen(cam, ...worldPoint(c, place)),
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

export function treeLabels(channel: DebugOverlayConfig['octreeChannel'], { nodes, used, room }: TreePicture) {
  const levels = new Map<number, number>();
  for (const cell of nodes) levels.set(cell.level, (levels.get(cell.level) ?? 0) + 1);
  const byLevel = [...levels].sort(([a], [b]) => a - b).map(([level, count]) => `L${level} × ${count}`);
  const lines = [`${nodes.length} cells with ${channel === 'ionised' ? 'ionised gas' : channel}`,
    `Nodes ${used.nodes} / ${room.nodes}   Brick slots ${used.dustSlots} / ${room.dustSlots}`,
    `Stars ${used.stars} / ${room.stars}   Bytes ${used.bytes} / ${room.bytes}`];
  for (let i = 0; i < byLevel.length; i += 5) lines.push(byLevel.slice(i, i + 5).join('   '));
  return lines;
}

function paintLevelKey(ctx: CanvasRenderingContext2D, nodes: readonly VtDebugNode[], heightPx: number) {
  const { coarsest, finest } = levelRange(nodes), present = new Set(nodes.map(n => n.level));
  ctx.save();
  ctx.font = '12px ui-monospace, monospace';
  let row = 0;
  for (let level = finest; level >= coarsest; level--) {
    if (!present.has(level)) continue;
    ctx.fillStyle = levelColour(level, coarsest, finest);
    ctx.fillText(`L${level}`, 10, heightPx - 10 - 15 * row++);
  }
  ctx.restore();
}

export function anyVectorOverlayActive(cfg: DebugOverlayConfig): boolean {
  return (
    cfg.showAxesAndDustBox ||
    cfg.showOctree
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

  if (cfg.showOctree && octree) {
    ctx.save();
    for (const { lines, colour, widthPx } of cellLines(cam, octree.nodes)) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = widthPx;
      ctx.beginPath();
      for (const [x0, y0, x1, y1] of lines) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
      }
      ctx.stroke();
    }
    ctx.restore();
    const labels = treeLabels(cfg.octreeChannel, octree);
    ctx.save();
    ctx.font = '12px ui-monospace, monospace';
    const width = Math.min(cam.width - 16, Math.max(...labels.map(s => ctx.measureText(s).width)) + 16);
    ctx.translate(cam.width - width - 8, 8);
    ctx.fillStyle = 'rgba(0,0,0,.8)';
    ctx.fillRect(0, 0, width, labels.length * 16 + 8);
    ctx.fillStyle = 'white';
    labels.forEach((s, i) => ctx.fillText(s, 8, 16 + i * 16, width - 16));
    ctx.restore();
    paintLevelKey(ctx, octree.nodes, cam.height);
    if (octree.cursor) {
      ctx.save();
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillText(octree.cursor.text, octree.cursor.x + 12, octree.cursor.y - 8);
      ctx.restore();
    }
  }

  // 3D Galaxy Dust Volume AABB + Galactic X/Y/Z Axes + Disc Circle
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
}
