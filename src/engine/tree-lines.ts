import { projectPoint3DToScreen, type CameraState } from '../core/camera';
import { worldPoint } from './volume/scene-look';
import type { VtDebugNode } from './volume/scene';

type Point = [number, number, number];
export type Line = [x0: number, y0: number, x1: number, y1: number];
export interface CellLines { level: number; missing: boolean; colour: string; widthPx: number; lines: Line[] }

const CORNERS: readonly Point[] = Array.from({ length: 8 }, (_, i) => [i & 1, i >> 1 & 1, i >> 2]);
const EDGES = CORNERS.flatMap((_, a) => [1, 2, 4].filter(bit => !(a & bit)).map(bit => [a, a | bit] as const));
const MISSING = 'hsl(0,85%,60%)';

/** From amber for the coarsest level through green and blue to violet for the finest. */
export function levelColour(level: number, coarsest: number, finest: number) {
  const depth = finest > coarsest ? (level - coarsest) / (finest - coarsest) : 0;
  return `hsl(${Math.round(45 + 235 * depth)},85%,${Math.round(62 + 8 * depth)}%)`;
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
  const { coarsest, finest } = levelRange(nodes), groups = new Map<string, CellLines>(), seen = new Set<string>();
  for (const { level, missing, lo, edge, place } of nodes) {
    const key = `${missing}/${level}`;
    let group = groups.get(key);
    if (!group) {
      group = { level, missing, lines: [], colour: missing ? MISSING : levelColour(level, coarsest, finest),
        widthPx: missing ? 1.4 : finest > coarsest ? 2 - 1.2 * (level - coarsest) / (finest - coarsest) : 1.2 };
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
