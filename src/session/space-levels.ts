import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../core/camera';
import { PC_PER_KM } from '../core/frames';
import { screenRay } from '../engine/debug-overlay';
import { cube, projectView, type LevelMark } from '../engine/level';
import type { RenderResources } from '../engine/renderer';
import { VT_NODE_BYTES } from '../engine/volume/layout';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../makers/galaxy/types';
import { vtVoxel } from '../universe/lattice';

function projection(camera: CameraState, unitKpc: number) {
  const r = cameraRotationMatrix(camera), eye = cameraEye(camera), metres = 1e6 * unitKpc / PC_PER_KM;
  const screen = { width: camera.width, height: camera.height, focal: cameraFocalPx(camera) };
  const turn = (p: number[]) => [0,3,6].map(o => r[o]! * (p[0]! - eye[0]) + r[o+1]! * (p[1]! - eye[1]) + r[o+2]! * (p[2]! - eye[2]));
  return { screen, turn, metres };
}

interface Octree {
  getDebugOctree(channel: 'dust' | 'gas'): { nodes: readonly { lo: readonly number[]; edge: number; level: number; missing: boolean }[]; rootLevel: number };
  probeOctree: RenderResources['probeOctree'];
}

export function volumeMarks(renderer: Octree, camera: CameraState, unitKpc: number, march: boolean, maxLevel: number) {
  const { screen, turn, metres } = projection(camera, unitKpc);
  const marks: LevelMark[] = [];
  if (!march) {
    for (const channel of ['dust', 'gas'] as const) {
      const { nodes, rootLevel } = renderer.getDebugOctree(channel);
      for (const n of nodes) {
        const lines = cube(screen, n.lo, n.edge, turn);
        if (!lines.length) continue;
        const centre = turn(n.lo.map(x => x + n.edge/2)), distance = Math.hypot(...centre);
        marks.push({ ...lines[0]![0], lines, depthM: distance * metres, radiusPx: 0,
          answer: { what: channel, form: channel, level: n.level - rootLevel, levels: maxLevel - rootLevel + 1, why: n.missing ? 'not ready' : 'size',
            errorPx: vtVoxel(n.level) * screen.focal / distance, corners: 8, bytes: VT_NODE_BYTES } });
      }
    }
    return marks;
  }
  const step = Math.max(1, Math.ceil(screen.height / 60));
  for (let x = step/2; x < screen.width; x += step) for (let y = step/2; y < screen.height; y += step) {
    const { eye, dir, pix } = screenRay(camera, x, y), sample = renderer.probeOctree(eye, dir, pix);
    if (!sample) continue;
    const { contentLevel: level, footprintLevel, distance, rootLevel } = sample;
    marks.push({ x, y, radiusPx: 1, depthM: distance * metres, answer: { what: 'march', form: 'first hit', level,
      levels: maxLevel - rootLevel + 1, why: level < footprintLevel ? 'budget' : 'size', samples: 1,
      errorPx: vtVoxel(level + rootLevel) * screen.focal / distance, bytes: null } });
  }
  return marks;
}

export function starMarks(renderer: Pick<RenderResources, 'currentData' | 'listedPoints' | 'stellarField' | 'obsF32'>, camera: CameraState, unitKpc: number) {
  const { screen, turn, metres } = projection(camera, unitKpc), data = renderer.currentData;
  const marks: LevelMark[] = [];
  if (!data) return [];
  // source: renderer.ts upload, near clip and resolved fraction of the stellar field
  const near = renderer.obsF32[50]!, field = renderer.stellarField;
  const blocks: { records: Float32Array; count: number; rows?: Uint32Array; weight?: (i: number) => number }[] = [...renderer.listedPoints(data)];
  if (renderer.obsF32[71]! > 0) blocks.push({ records: field.list, count: field.length });
  for (const block of blocks) {
    const { records, count, rows } = block;
    const level = Number(records === field.list);
    for (let j = 0; j < (rows?.length ?? count); j++) {
      const i = rows ? rows[j]! : j, o = i * stride, w = block.weight?.(i) ?? 1;
      if (w <= 0) continue;
      const q = o + Word.quat, own = records[q+3] === 2;
      const at = turn([0,1,2].map(k => records[o+Word.pos+k]! + (own ? records[q+k]! : 0)));
      if (-at[2]! < near) continue;
      const p = projectView(screen, at);
      if (!p || p.x < 0 || p.y < 0 || p.x >= screen.width || p.y >= screen.height) continue;
      marks.push({ ...p, radiusPx: 0, depthM: Math.hypot(...at) * metres, answer: { what: 'star', level, levels: 3,
        form: level ? 'field' : 'list', why: 'size', errorPx: null, samples: 1, bytes: stride * records.BYTES_PER_ELEMENT } });
    }
  }
  return marks;
}
