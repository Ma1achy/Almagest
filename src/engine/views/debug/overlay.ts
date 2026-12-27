import {
  cameraFocalPx,
  cameraRotationMatrix,
  cameraEye,
  type CameraState,
} from '../../../core/camera/state';
import type { TreePicture } from '../../volume/scene/look';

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


import type { DebugOverlayConfig } from '../../../makers/galaxy/types';
import { FlatScene, SCREEN, type FlatPoint } from '../../debug-picture/scene';
import { flatBox, flatCells, flatGround } from '../../debug-picture/cells';

export function treeUse({ nodes, used, room }: TreePicture) {
  return [`${nodes.length} cells`, `Nodes ${used.nodes} / ${room.nodes}   Brick slots ${used.dustSlots} / ${room.dustSlots}`,
    `Stars in cells ${used.stars} / ${room.stars}   Bytes ${used.bytes} / ${room.bytes}`];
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

export function debugGeometry(out: FlatScene, frame: number, cfg: DebugOverlayConfig, tree: OctreeDebug | null, kpcPerUnit?: number, legend = true) {
  const origin: FlatPoint = [0, 0, 0];
  if (cfg.showOctree && tree) {
    const before = out.letters.count;
    let y = flatCells(out, frame, tree.nodes, !!cfg.fillCells, kpcPerUnit, tree.bounds, legend);
    if (legend) {
      y += 8;
      for (const line of treeUse(tree)) { out.text(SCREEN, origin, line, 0xffffffff, 12, y, 2); y += 20; }
      flatGround(out, out.lettersEnd(before) + 12, y);
    }
    const cursor = tree.cursor;
    if (cursor) out.text(SCREEN, origin, cursor.text, 0xffffffff, cursor.x + 12, cursor.y - 8);
  }
  if (!cfg.showAxesAndDustBox) return;
  flatBox(out, frame, [-4.5, -4.5, -.6], [4.5, 4.5, .6], 0x73b8a394);
  for (const radius of [1, 3]) {
    let last: FlatPoint = [radius, 0, 0];
    for (let i = 1; i <= 64; i++) {
      const angle = i * Math.PI / 32;
      const p: FlatPoint = [radius * Math.cos(angle), radius * Math.sin(angle), 0];
      out.line(frame, last, p, radius === 1 ? 0x73f0e8e2 : 0x47b8a394);
      last = p;
    }
  }
  const extent = kpcPerUnit ? (1.5 * kpcPerUnit).toFixed(2) + ' kpc' : '1.5 u';
  const axis = (end: FlatPoint, colour: number, label: string) => {
    out.line(frame, origin, end, colour);
    out.text(frame, end, label, colour, 5, -4);
  };
  axis([1.5, 0, 0], 0xff6b6bff, '+X (' + extent + ')');
  axis([0, 1.5, 0], 0xff66cf51, '+Y (' + extent + ')');
  axis([0, 0, 1], 0xfff09a33, '+Z (spin)');
}
