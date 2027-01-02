import { dot, len, scale, sub, type Vector3 } from '../../../../core/math/vec';
import type { SheetAt } from '../march/sky';
import { TOP_KM } from '../sky/maker';
import { TILE } from './pages';
import { ACROSS, dirOn, INNER, RIM, type Box } from './windows';

export interface SkyView {
  readonly eyeKm: Readonly<Vector3>;
  readonly ahead: Readonly<Vector3>;
  readonly halfAngleCos: number;
}

export const GROUP = 8;

export function pieceOf(first: number, width: number, height: number, cells: number, leastSide = 1) {
  const group = Math.floor(first / GROUP ** 2), within = first % GROUP ** 2;
  const col = group % width, row = Math.floor(group / width), room = Math.floor(cells / GROUP ** 2);
  if (room && !within) {
    const across = Math.min(width - col, room), down = col ? 1 : Math.min(height - row, Math.floor(room / across));
    return { x: col * GROUP, y: row * GROUP, across, down, side: GROUP * Math.max(across, down), count: across * down * GROUP ** 2 };
  }
  let x = col * GROUP, y = row * GROUP, side = GROUP;
  while (side > leastSide && (side ** 2 > cells || within % (side ** 2))) {
    side /= 2;
    const quadrant = Math.floor(within / side ** 2) % 4;
    x += side * (quadrant % 2);
    y += side * Math.floor(quadrant / 2);
  }
  return { x, y, across: 1, down: 1, side, count: side ** 2 };
}

interface Ranked extends Box { distance: number; visible: boolean; priority: boolean }

const byNeed = (a: Ranked, b: Ranked) => Number(b.priority) - Number(a.priority) || a.distance - b.distance;

function rank(sheet: SheetAt, radiusKm: number, view: SkyView, fromX: number, fromY: number) {
  const above = len(view.eyeKm) > radiusKm + TOP_KM;
  return (x: number, y: number, w: number, h: number): Ranked => {
    const centre = dirOn(sheet, radiusKm, fromX + x + (w - 1) / 2, fromY + y + (h - 1) / 2);
    const delta = sub(scale(centre, radiusKm), view.eyeKm), distance = dot(delta, delta);
    const visible = dot(delta, view.ahead) >= Math.sqrt(distance) * view.halfAngleCos;
    return { x, y, w, h, distance, visible, priority: above || visible };
  };
}

export function nearest(sheet: SheetAt, radiusKm: number, view: SkyView, window?: Box) {
  const fromX = window ? window.x - RIM : 0, fromY = window ? window.y - RIM : 0;
  const step = window ? TILE : INNER, side = window ? ACROSS : sheet.size;
  const boxes: Ranked[] = [], place = rank(sheet, radiusKm, view, fromX, fromY);
  for (let y = 0; y < side; y += step) for (let x = 0; x < side; x += step) {
    const w = Math.min(step, sheet.size - fromX - x), h = Math.min(step, sheet.size - fromY - y);
    if (w > 0 && h > 0) boxes.push(place(x, y, w, h));
  }
  return boxes.sort(byNeed);
}

export function piecesByNeed(sheet: SheetAt, radiusKm: number, view: SkyView, window: Box, first: boolean): Ranked[] {
  const pieces = nearest(sheet, radiusKm, view, window);
  if (!first) return pieces;
  const place = rank(sheet, radiusKm, view, window.x - RIM, window.y - RIM);
  const tile = pieces.shift()!, groups: Ranked[] = [];
  const right = tile.x + GROUP * Math.ceil(tile.w / GROUP), bottom = tile.y + GROUP * Math.ceil(tile.h / GROUP);
  for (let y = tile.y; y < bottom; y += GROUP) for (let x = tile.x; x < right; x += GROUP) {
    groups.push(place(x, y, GROUP, GROUP));
  }
  const start = groups.sort(byNeed)[0]!, { x, y } = start;
  const rest = [
    place(tile.x, tile.y, tile.w, y - tile.y),
    place(tile.x, y + GROUP, tile.w, bottom - y - GROUP),
    place(tile.x, y, x - tile.x, GROUP),
    place(x + GROUP, y, right - x - GROUP, GROUP),
  ].filter(box => box.w > 0 && box.h > 0);
  return [start, ...pieces.concat(rest).sort(byNeed)];
}

export function sheetsByNeed(sheets: readonly SheetAt[], radiusKm: number, view: SkyView) {
  return sheets.map((sheet, index) => {
    const window = nearest(sheet, radiusKm, view)[0]!;
    const group = piecesByNeed(sheet, radiusKm, view, window, true)[0]!;
    const place = rank(sheet, radiusKm, view, 0, 0);
    const x = window.x - RIM + group.x, y = window.y - RIM + group.y;
    const columns: Ranked[] = [];
    for (let j = Math.max(0, y); j < Math.min(sheet.size, y + group.h); j++) {
      for (let i = Math.max(0, x); i < Math.min(sheet.size, x + group.w); i++) columns.push(place(i, j, 1, 1));
    }
    return { sheet, index, first: columns.sort(byNeed)[0]! };
  }).sort((a, b) => byNeed(a.first, b.first));
}
