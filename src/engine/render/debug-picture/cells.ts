import type { VtDebugNode } from '../volume/scene/index';
import type { CellBounds } from '../volume/scene/look';
import { FlatScene, SCREEN, type FlatPoint } from './scene';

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
const LARGEST = -2, FINEST = 10;
export const cellColour = (level: number) => rgba(280 * Math.min(1, Math.max(0, (level - LARGEST) / (FINEST - LARGEST))), .65);
const sized = (kpc: number) => {
  const ly = kpc * 3261.5638;
  return ly >= 1 ? `${Number(ly.toPrecision(2)).toLocaleString('en')} light years` : `${Number((ly * 63241.077).toPrecision(2)).toLocaleString('en')} au`;
};

export const groundColour = (level: number) => cellColour(LARGEST + level % (FINEST - LARGEST + 1));

export function levelColour(level: number, coarse: number, fine: number) {
  const fraction = fine > coarse ? (level - coarse) / (fine - coarse) : 0;
  return rgba(Math.round(45 + 235 * fraction), Math.round(62 + 8 * fraction) / 100);
}

const edges = Array.from({ length: 8 }, (_, n) => [1, 2, 4].filter(bit => !(n & bit)).map(bit => [n, n | bit] as const)).flat();
const faces = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 4, 6, 2], [1, 5, 7, 3]] as const;

export const faded = (colour: number, opacity: number) => ((colour & 0xffffff) | Math.round(255 * opacity) << 24) >>> 0;

export function hexToAbgr(hex: string, alpha = 255): number {
  const digits = hex.startsWith('#') ? hex.slice(1) : hex;
  const red = parseInt(digits.slice(0, 2), 16);
  const green = parseInt(digits.slice(2, 4), 16);
  const blue = parseInt(digits.slice(4, 6), 16);
  return (((alpha & 0xff) << 24) | ((blue & 0xff) << 16) | ((green & 0xff) << 8) | (red & 0xff)) >>> 0;
}
const outer = (a: FlatPoint, b: FlatPoint, { low, high }: CellBounds) =>
  [0, 1, 2].filter(k => a[k] === b[k] && (a[k] === low[k] || a[k] === high[k])).length === 2;

export function flatBox(out: FlatScene, frame: number, low: FlatPoint, high: FlatPoint, colour: number, fill = false, seen?: Set<string>, within?: CellBounds) {
  const corners: FlatPoint[] = [];
  for (let i = 0; i < 8; i++) corners.push([(i & 1 ? high : low)[0], (i & 2 ? high : low)[1], (i & 4 ? high : low)[2]]);
  for (const [i, j] of edges) {
    const a = corners[i]!, b = corners[j]!;
    if (within && outer(a, b, within)) continue;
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

export function flatCells(out: FlatScene, frame: number, cells: readonly VtDebugNode[], fill: boolean,
  kpcPerUnit = 0, bounds: readonly CellBounds[] = [], legend = true) {
  const seen = new Set<string>(), levels = new Map<number, { cells: number; empty: number; size: number }>();
  let late = 0, coarse = Infinity, fine = -Infinity;
  const frameUnit = kpcPerUnit * 1000;
  for (const { level, edge, place, missing, holds } of cells) {
    let row = levels.get(level);
    if (!row) levels.set(level, row = { cells: 0, empty: 0, size: edge * (place && frameUnit ? place.unitPc / frameUnit : 1) });
    row.cells++;
    if (holds === 'nothing') row.empty++;
    if (missing) late++;
    coarse = Math.min(coarse, level); fine = Math.max(fine, level);
  }
  const opacity = ({ level, holds }: VtDebugNode) => holds ? .16 : fine > coarse ? .3 + .7 * (level - coarse) / (fine - coarse) : 1;
  for (const { place, low, high } of bounds) flatBox(out, out.space(place), low, high, 0xffffffff);
  for (const cell of [...cells].sort((a, b) => Number(!!a.holds) - Number(!!b.holds) || b.level - a.level)) {
    const { level, lo, edge, place } = cell;
    flatBox(out, place ? out.space(place) : frame, lo, [lo[0] + edge, lo[1] + edge, lo[2] + edge],
      cell.missing ? missing : faded(cellColour(level), opacity(cell)), fill, seen, bounds.find(b => b.place === place));
  }
  if (!legend) return 0;
  let y = 12;
  const say = (text: string, colour: number) => { out.text(SCREEN, zero, text, colour, 12, y, 2); y += 20; };
  for (const [level, { cells: count, empty, size }] of [...levels].sort(([a], [b]) => a - b)) {
    say(`Level ${level}   ${kpcPerUnit ? sized(size * kpcPerUnit) + '   ' : ''}${count} cells${empty ? '   ' + empty + ' empty' : ''}`, cellColour(level));
  }
  if (late) say('Late ' + late, missing);
  if (!cells.length) say('Cells not in yet', 0xffffffff);
  return y;
}

export function flatGround(out: FlatScene, width: number, height: number, x = 0, y = 0) {
  const a: FlatPoint = [x, y, 0], b: FlatPoint = [x + width, y, 0];
  const c: FlatPoint = [x + width, y + height, 0], d: FlatPoint = [x, y + height, 0];
  out.triangle(SCREEN, a, b, c, 0xff000000);
  out.triangle(SCREEN, a, c, d, 0xff000000);
}

export interface PanelLine { readonly text: string; readonly colour?: number }

export function flatPanel(out: FlatScene, widthPx: number, heightPx: number, lines: readonly (string | PanelLine)[]) {
  if (!lines.length) return;
  const rows = lines.map(entry => typeof entry === 'string'
    ? { text: entry, colour: 0xffffffff }
    : { text: entry.text, colour: entry.colour ?? 0xffffffff });
  const textWidth = Math.max(1, ...rows.map(row => out.textWidth(row.text)));
  const dotPx = Math.max(0.5, Math.min(2, (widthPx - 16) / textWidth, (heightPx - 16) / (rows.length * 12)));
  flatGround(out, textWidth * dotPx + 16, rows.length * 12 * dotPx + 16);
  rows.forEach((row, index) => out.text(SCREEN, zero, row.text, row.colour, 8, 8 + 12 * dotPx * index, dotPx));
}
