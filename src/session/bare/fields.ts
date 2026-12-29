import type { Vec3 } from '../../core/frames';
import { groundColour, levelColour } from '../../engine/flat-cells';
import type { FlatScene } from '../../engine/flat-scene';
import { grid } from '../../engine/flat-sphere';
import { SIDE, type Patch } from './ground';

interface Tile { frame: number; points: Vec3[]; level: number; page: Patch; squares: Float64Array }
const index = (x: number, y: number) => y * (SIDE + 1) + x;

/** The least and the most of a field in the picture, but for the outer fiftieth of its area: a level that comes in moves neither. */
export function seenRange(tiles: readonly { squares: ArrayLike<number>; values: ArrayLike<number> }[]): [low: number, high: number] | undefined {
  const all: [value: number, areaPx: number][] = [];
  let total = 0;
  for (const { squares, values } of tiles) for (let i = 0; i < squares.length; i++) {
    const areaPx = squares[i]!;
    if (!(areaPx > 0)) continue;
    all.push([values[index(i % SIDE, Math.floor(i / SIDE))]!, areaPx]); total += areaPx;
  }
  if (!all.length) return;
  all.sort((a, b) => a[0] - b[0]);
  const at = (share: number) => { let sum = 0; for (const [value, areaPx] of all) if ((sum += areaPx) >= share * total) return value; return all.at(-1)![0]; };
  return [at(.02), at(.98)];
}

function outline(out: FlatScene, { frame, points }: Tile) {
  for (let i = 0; i < SIDE; i++) for (const edge of [0, SIDE]) {
    out.line(frame, points[index(edge, i)]!, points[index(edge, i + 1)]!, 0xff392718);
    out.line(frame, points[index(i, edge)]!, points[index(i + 1, edge)]!, 0xff392718);
  }
}

function mixture({ names, shares }: Patch, at: number) {
  const rgb = [0, 0, 0];
  for (let i = 0; i < names.length; i++) {
    const share = shares[at * names.length + i]!, ink = levelColour(i, 0, names.length - 1);
    for (let c = 0; c < 3; c++) rgb[c]! += share * (ink >> (8 * c) & 255);
  }
  return (0xff000000 | Math.round(rgb[0]!) | Math.round(rgb[1]!) << 8 | Math.round(rgb[2]!) << 16) >>> 0;
}

export class FlatFields {
  readonly levels: Record<number, number> = {};
  readonly key: { label: string; colour: number }[] = [];
  private tiles: Tile[] = [];

  add(frame: number, points: Vec3[], level: number, page: Patch, squares: Float64Array) {
    this.tiles.push({ frame, points, level, page, squares });
    this.levels[level] = (this.levels[level] ?? 0) + 1;
  }

  draw(out: FlatScene, view: string) {
    if (!this.tiles.length) return;
    const field = view === 'height' ? 'heightM' : view === 'warmth' ? 'warmthK' : view === 'rain' ? 'rainMYear' : undefined;
    let low = Infinity, high = -Infinity;
    if (field) {
      const range = seenRange(this.tiles.flatMap(({ page, squares }) => page[field] ? [{ squares, values: page[field] }] : []));
      if (range) [low, high] = range;
      const unit = field === 'heightM' ? 'm' : field === 'warmthK' ? 'K' : 'm/year';
      if (low <= high) for (const [name, value] of [['Low     ', low], ['High    ', high]] as const) this.key.push({
        label: name + (field === 'heightM' ? value.toFixed(0) : value.toPrecision(4)) + ' ' + unit, colour: levelColour(value, low, high),
      });
    } else if (view === 'matter') {
      const { names } = this.tiles[0]!.page;
      names.forEach((label, i) => this.key.push({ label, colour: levelColour(i, 0, names.length - 1) }));
    }
    for (const tile of this.tiles) {
      const { page, frame, points, level } = tile;
      const values = field && page[field];
      grid(out, frame, points, SIDE, values && low <= high ?
        at => levelColour(Math.max(low, Math.min(high, values[at]!)), low, high) :
        view === 'matter' ? at => mixture(page, at) : groundColour(level));
      outline(out, tile);
    }
  }
}
