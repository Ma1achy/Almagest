import type { OctreeCellDebugBox } from '../makers/galaxy/subsystems/camera-starfield';
import type { VtDebugNode } from './volume/scene';
import { FlatScene, SCREEN, type FlatPoint } from './flat-scene';

const zero: FlatPoint = [0, 0, 0];
const missing = 0xff4040f0;

const rgba = (hue: number, light: number) => {
  const chroma = .85 * Math.min(light, 1 - light);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (light - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (0xff000000 | channel(4) << 16 | channel(8) << 8 | channel(0)) >>> 0;
};
/** A cell's colour, the same in every picture: from red for the largest through yellow, green and blue to violet for the finest. */
const LARGEST = -2, FINEST = 10;
export const cellColour = (level: number) => rgba(280 * Math.min(1, Math.max(0, (level - LARGEST) / (FINEST - LARGEST))), .65);
const sized = (kpc: number) => {
  const ly = kpc * 3261.5638;
  return ly >= 1 ? `${Number(ly.toPrecision(2)).toLocaleString('en')} light years` : `${Number((ly * 63241.077).toPrecision(2)).toLocaleString('en')} au`;
};

// HSL amber through violet
export function levelColour(level: number, coarse: number, fine: number) {
  const fraction = fine > coarse ? (level - coarse) / (fine - coarse) : 0;
  return rgba(Math.round(45 + 235 * fraction), Math.round(62 + 8 * fraction) / 100);
}

const edges = Array.from({ length: 8 }, (_, n) => [1, 2, 4].filter(bit => !(n & bit)).map(bit => [n, n | bit] as const)).flat();
const faces = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 4, 6, 2], [1, 5, 7, 3]] as const;

export function flatBox(out: FlatScene, frame: number, low: FlatPoint, high: FlatPoint, colour: number, fill = false, seen?: Set<string>) {
  const corners: FlatPoint[] = [];
  for (let i = 0; i < 8; i++) corners.push([(i & 1 ? high : low)[0], (i & 2 ? high : low)[1], (i & 4 ? high : low)[2]]);
  for (const [i, j] of edges) {
    const a = corners[i]!, b = corners[j]!;
    if (seen) {
      const key = frame + '/' + colour + '/' + a + '/' + b;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.line(frame, a, b, colour);
  }
  if (!fill) return;
  const tint = (colour & 0xffffff) | 0x24000000;
  for (const [a, b, c, d] of faces) {
    out.triangle(frame, corners[a]!, corners[b]!, corners[c]!, tint);
    out.triangle(frame, corners[a]!, corners[c]!, corners[d]!, tint);
  }
}

export function flatCells(out: FlatScene, frame: number, cells: readonly (VtDebugNode | OctreeCellDebugBox)[], fill: boolean, kpcPerUnit = 0) {
  const seen = new Set<string>(), levels = new Map<number, number>(), sizes = new Map<number, number>();
  let late = 0;
  const frameUnit = kpcPerUnit * 1000;
  for (const cell of cells) {
    levels.set(cell.level, (levels.get(cell.level) ?? 0) + 1);
    sizes.set(cell.level, 'lo' in cell ? cell.edge * (cell.place && frameUnit ? cell.place.unitPc / frameUnit : 1) : cell.maxX - cell.minX);
    const colour = cellColour(cell.level);
    if ('lo' in cell) {
      const { lo, edge, place } = cell;
      if (cell.missing) late++;
      flatBox(out, place ? out.space(place) : frame, lo, [lo[0] + edge, lo[1] + edge, lo[2] + edge], cell.missing ? missing : colour, fill, seen);
    } else flatBox(out, frame, [cell.minX, cell.minY, cell.minZ], [cell.maxX, cell.maxY, cell.maxZ], colour, fill, seen);
  }
  let y = 12;
  for (const [level, count] of [...levels].sort(([a], [b]) => a - b)) {
    out.text(SCREEN, zero, `Level ${level}   ${kpcPerUnit ? sized(sizes.get(level)! * kpcPerUnit) + '   ' : ''}${count} cells`, cellColour(level), 12, y, 2);
    y += 20;
  }
  if (late) out.text(SCREEN, zero, 'Late ' + late, missing, 12, y, 2);
  if (!cells.length) out.text(SCREEN, zero, 'Cells not in yet', 0xffffffff, 12, y, 2);
}
