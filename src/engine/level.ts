export type Reason = 'size' | 'error' | 'budget' | 'not ready';
export interface LevelAnswer {
  what: string;
  level: number;
  levels: number;
  why: Reason;
  errorPx: number | null;
  samples?: number;
  steps?: number;
  corners?: number;
  bytes: number | null;
  form?: string;
  allowedPx?: number;
}

export interface Screen { width: number; height: number; focal: number }
export type Point = { x: number; y: number };
export type Stroke = [Point, Point];
export interface LevelMark extends Point {
  answer: LevelAnswer;
  depthM: number;
  frontM?: number;
  radiusPx: number;
  label?: string;
  home?: boolean;
  lines?: Stroke[];
  solid?: boolean;
  inFront?: (x: number, y: number, depthM: number) => boolean;
}

export function projectView(screen: Screen, at: readonly number[]): Point | null {
  const depth = -at[2]!;
  if (!(depth > 0)) return null;
  return { x: screen.width / 2 + screen.focal * at[0]! / depth, y: screen.height / 2 + screen.focal * at[1]! / depth };
}

export function segment(screen: Screen, a: readonly number[], b: readonly number[]): Stroke[] {
  let first = 0, last = 1;
  for (const i of [0, 1]) for (const sign of [-1, 1]) {
    const k = (i ? screen.height : screen.width) / (2 * screen.focal);
    const left = -k * a[2]! + sign * a[i]!, right = -k * b[2]! + sign * b[i]!;
    if (left < 0 && right < 0) return [];
    if (left < 0) first = Math.max(first, left / (left - right));
    if (right < 0) last = Math.min(last, left / (left - right));
  }
  if (last <= first) return [];
  const point = (t: number) => projectView(screen, a.map((x, i) => x + t * (b[i]! - x)));
  const from = point(first), to = point(last);
  return from && to ? [[from, to]] : [];
}

export function cube(screen: Screen, low: readonly number[], edge: number, view: (at: number[]) => readonly number[]): Stroke[] {
  const corners = Array.from({ length: 8 }, (_, n) => view(low.map((x, i) => x + (n & (1 << i) ? edge : 0))));
  return corners.flatMap((a, n) => [1, 2, 4].flatMap(i => n & i ? [] : segment(screen, a, corners[n + i]!)));
}

export interface Depth {
  km: Float32Array;
  stride: number;
  width: number;
  height: number;
}

export function behind(depth: Depth, frontM: number, x: number, y: number, w = 1, h = 1) {
  const endX = Math.min(depth.width, Math.ceil(x + w)), endY = Math.min(depth.height, Math.ceil(y + h));
  const nearKm = Math.fround(frontM / 1000);
  for (let j = Math.max(0, Math.floor(y)); j < endY; j++) {
    for (let i = Math.max(0, Math.floor(x)); i < endX; i++) {
      const at = depth.km[j * depth.stride + i]!;
      if (at > 0 && at < nearKm) return true;
    }
  }
  return false;
}
