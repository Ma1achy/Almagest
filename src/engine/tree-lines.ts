import { projectPoint3DToScreen, type CameraState } from '../core/camera';
import { worldPoint } from './volume/scene-look';
import type { VtDebugNode } from './volume/scene';
import { CLIPMAP_DEPTH } from './config';

type Point = [number, number, number];
export type Line = [x0: number, y0: number, x1: number, y1: number];
export interface CellLines { level: number; missing: boolean; colour: string; widthPx: number; lines: Line[] }

const CORNERS: readonly Point[] = Array.from({ length: 8 }, (_, i) => [i & 1, i >> 1 & 1, i >> 2]);
const EDGES = CORNERS.flatMap((_, a) => [1, 2, 4].filter(bit => !(a & bit)).map(bit => [a, a | bit] as const));
const MISSING = 'hsl(0,85%,60%)';

/** The same in every picture. Neighbouring levels lie 28 degrees apart in hue, so that they can be told from one another; thirteen levels go round once. */
const COARSE = -4;
const depthOf = (level: number) => Math.min(1, Math.max(0, (level - COARSE) / (CLIPMAP_DEPTH - COARSE)));
export function levelColour(level: number) {
  return `hsl(${(45 + 28 * (level - COARSE)) % 360},85%,65%)`;
}

export function levelRange(nodes: readonly { level: number }[]) {
  let coarsest = Infinity, finest = -Infinity;
  for (const { level } of nodes) {
    coarsest = Math.min(coarsest, level);
    finest = Math.max(finest, level);
  }
  return { coarsest, finest };
}

/** An edge on the screen. Where one end is behind the eye, the part before it stays. */
export function edgeLine(camera: CameraState, a: Point, b: Point): Line | null {
  const p = projectPoint3DToScreen(camera, ...a), q = projectPoint3DToScreen(camera, ...b);
  if (p && q) return [p[0], p[1], q[0], q[1]];
  if (!p && !q) return null;
  const ahead = p ? a : b, behind = p ? b : a;
  let near = 0, far = 1, end = (p ?? q)!;
  for (let i = 0; i < 40; i++) {
    const t = (near + far) / 2;
    const at = projectPoint3DToScreen(camera, ...ahead.map((x, k) => x + t * (behind[k]! - x)) as Point);
    if (at) { near = t; end = at; } else far = t;
  }
  const start = (p ?? q)!;
  return [start[0], start[1], end[0], end[1]];
}

const outside = ([x0, y0, x1, y1]: Line, { width, height }: CameraState) =>
  Math.max(x0, x1) < 0 || Math.min(x0, x1) > width || Math.max(y0, y1) < 0 || Math.min(y0, y1) > height;

/** The edges of the cells, one entry a level, finest first so that coarse borders lie on top. An edge two cells share is drawn once. */
export function cellLines(camera: CameraState, nodes: readonly VtDebugNode[]): CellLines[] {
  const groups = new Map<string, CellLines>(), seen = new Set<string>();
  for (const { level, missing, lo, edge, place } of nodes) {
    const key = `${missing}/${level}`;
    let group = groups.get(key);
    if (!group) {
      group = { level, missing, lines: [], colour: missing ? MISSING : levelColour(level),
        widthPx: missing ? 1.4 : 2 - 1.2 * depthOf(level) };
      groups.set(key, group);
    }
    const corners = CORNERS.map(c => worldPoint(c.map((x, k) => lo[k]! + x * edge) as Point, place) as Point);
    for (const [i, j] of EDGES) {
      const name = `${key}/${corners[i]!.map(x => x.toPrecision(9))}/${corners[j]!.map(x => x.toPrecision(9))}`;
      if (seen.has(name)) continue;
      seen.add(name);
      const line = edgeLine(camera, corners[i]!, corners[j]!);
      if (line && !outside(line, camera)) group.lines.push(line);
    }
  }
  return [...groups.values()].sort((a, b) => Number(a.missing) - Number(b.missing) || b.level - a.level);
}
