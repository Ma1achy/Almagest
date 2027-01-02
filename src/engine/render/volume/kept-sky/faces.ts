import { add, scale, unit, type Vector3 } from '../../../../core/math/vec';

// source: 3b0efc10a far-sky.ts, the faces of a cube round the eye, cut into tiles that halve from level to level
export const TILE_TEXELS = 64, EDGE_TEXELS = 2, SLOT_TEXELS = TILE_TEXELS + 2 * EDGE_TEXELS;

export interface SkyView {
  readonly right: Vector3;
  readonly down: Vector3;
  readonly forward: Vector3;
  readonly focalPx: number;
  readonly width: number;
  readonly height: number;
}
export interface SkyPlace { readonly face: number; readonly u: number; readonly v: number }
export interface SkyTile { readonly shell: number; readonly level: number; readonly face: number; readonly x: number; readonly y: number }

export function faceAxes(face: number): { readonly right: Vector3; readonly down: Vector3; readonly forward: Vector3 } {
  const axis = face >> 1, way = face & 1 ? -1 : 1;
  const along = (at: number, size: number): Vector3 => [at % 3 === 0 ? size : 0, at % 3 === 1 ? size : 0, at % 3 === 2 ? size : 0];
  return { right: along(axis + 1, 1), down: along(axis + 2, -way), forward: along(axis, way) };
}

export function placeOf(direction: Vector3): SkyPlace {
  const [x, y, z] = direction.map(Math.abs) as [number, number, number];
  const axis = y > x && y >= z ? 1 : z > x ? 2 : 0, way = direction[axis]! < 0 ? -1 : 1, most = Math.max(x, y, z, 1e-300);
  const across = (size: number) => Math.min(1, Math.max(0, 0.5 * size / most + 0.5));
  return { face: 2 * axis + (way < 0 ? 1 : 0), u: across(direction[(axis + 1) % 3]!), v: across(-way * direction[(axis + 2) % 3]!) };
}

export const nameOf = ({ shell, level, face, x, y }: SkyTile): string => `${shell}/${level}/${face}/${x}/${y}`;
export function tileAt(direction: Vector3, level: number, shell = 0): SkyTile {
  const { face, u, v } = placeOf(direction), across = 2 ** level;
  return { shell, level, face, x: Math.min(across - 1, Math.floor(u * across)), y: Math.min(across - 1, Math.floor(v * across)) };
}
export function above(tile: SkyTile, level: number): SkyTile {
  const cut = 2 ** (tile.level - level);
  return { ...tile, level, x: Math.floor(tile.x / cut), y: Math.floor(tile.y / cut) };
}

// source: 3b0efc10a far-sky.ts levelOf, the widest texel in the picture is at most a sixth wider than a pixel; towards the corners of a cube texels are narrower, up to the root of three
export function levelFor(view: SkyView): number {
  const { focalPx, width, height } = view, places = [-0.5, -0.25, 0, 0.25, 0.5];
  let widest = 0;
  for (const x of places) for (const y of places) {
    const way = unit(add(view.forward, add(scale(view.right, x * width / focalPx), scale(view.down, y * height / focalPx))));
    widest = Math.max(widest, ...way.map(Math.abs));
  }
  return Math.max(0, Math.ceil(Math.log2(2 * focalPx * widest / TILE_TEXELS) - 0.25));
}

export function tilesInView(view: SkyView, level: number, shell = 0): { readonly seen: readonly SkyTile[]; readonly round: readonly SkyTile[] } {
  const { focalPx, width, height } = view, across = 2 ** level, step = 2 * focalPx / across / 6;
  const columns = Math.min(512, Math.ceil(width / step)), rows = Math.min(512, Math.ceil(height / step));
  const seen = new Map<string, SkyTile>(), round = new Map<string, SkyTile>();
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const x = (i / columns - 0.5) * width / focalPx, y = (j / rows - 0.5) * height / focalPx;
    const tile = tileAt(add(view.forward, add(scale(view.right, x), scale(view.down, y))), level, shell);
    seen.set(nameOf(tile), tile);
  }
  for (const { face, x, y } of seen.values()) {
    const { right, down, forward } = faceAxes(face);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = 2 * (x + 0.5 + dx) / across - 1, b = 2 * (y + 0.5 + dy) / across - 1;
      const near = tileAt(add(forward, add(scale(right, a), scale(down, b))), level, shell), name = nameOf(near);
      if (!seen.has(name)) round.set(name, near);
    }
  }
  return { seen: [...seen.values()], round: [...round.values()] };
}

// source: OURS, a tile is a picture by a camera whose forward axis is not square to the others, so that each texel looks where it lies on the face
export function tileView({ level, face, x, y }: SkyTile): SkyView {
  const { right, down, forward } = faceAxes(face), across = 2 ** level, middle = (at: number) => (2 * at + 1 - across) / across;
  return { right, down, forward: add(forward, add(scale(right, middle(x)), scale(down, middle(y)))), focalPx: TILE_TEXELS / 2 * across, width: SLOT_TEXELS, height: SLOT_TEXELS };
}

export const directionIn = ({ right, down, forward, focalPx, width, height }: SkyView, px: number, py: number): Vector3 =>
  add(forward, add(scale(right, (px + 0.5 - width / 2) / focalPx), scale(down, (py + 0.5 - height / 2) / focalPx)));
