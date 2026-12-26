import type { Vec3 } from '../../core/frames';
import { flatGround, groundColour, levelColour } from '../../engine/flat-cells';
import { SCREEN, type FlatPoint, type FlatScene } from '../../engine/flat-scene';
import { grid } from '../../engine/flat-sphere';
import type { Patch } from './ground';

// source: session/bare/ground.ts SIDE, four squares per patch edge
const SIDE = 4;
const zero: FlatPoint = [0, 0, 0];

interface Tile { frame: number; points: Vec3[]; level: number; page?: Patch; squares: Float64Array }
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

function dominant({ names, shares }: Patch, at: number) {
  let best = -1, top = 0;
  for (let i = 0; i < names.length; i++) {
    const share = shares[at * names.length + i]!;
    if (share > top) { top = share; best = i; }
  }
  return best < 0 ? 0xffffffff : levelColour(best, 0, Math.max(1, names.length - 1));
}

export class FlatFields {
  readonly levels: Record<number, number> = {};
  readonly key: { label: string; colour: number }[] = [];
  private tiles: Tile[] = [];

  add(frame: number, points: Vec3[], level: number, page: Patch | undefined, squares: Float64Array) {
    this.tiles.push({ frame, points, level, page, squares });
    this.levels[level] = (this.levels[level] ?? 0) + 1;
  }

  draw(out: FlatScene, view: string) {
    if (!this.tiles.length) return;
    const field = view === 'height' ? 'heightM' : view === 'warmth' ? 'warmthK' : view === 'rain' ? 'rainMYear' : undefined;
    let low = Infinity, high = -Infinity;
    if (field) {
      const range = seenRange(this.tiles.flatMap(({ page, squares }) => page?.[field] ? [{ squares, values: page[field] }] : []));
      if (range) [low, high] = range;
      const unit = field === 'heightM' ? 'm' : field === 'warmthK' ? 'K' : 'm/year';
      if (low <= high) for (const [name, value] of [['Low     ', low], ['High    ', high]] as const) this.key.push({
        label: name + (field === 'heightM' ? value.toFixed(0) : value.toPrecision(4)) + ' ' + unit, colour: levelColour(value, low, high),
      });
    } else if (view === 'matter' || view === 'material') {
      const names = this.tiles.find(t => t.page)?.page?.names ?? [];
      const seen = new Set<number>();
      if (view === 'material') {
        for (const { page } of this.tiles) if (page) {
          for (let at = 0; at < (SIDE + 1) ** 2; at++) {
            let best = -1, top = 0;
            for (let i = 0; i < names.length; i++) {
              const s = page.shares[at * names.length + i]!;
              if (s > top) { top = s; best = i; }
            }
            if (best >= 0) seen.add(best);
          }
        }
      }
      names.forEach((label, i) => {
        if (view !== 'material' || !seen.size || seen.has(i)) {
          this.key.push({ label, colour: levelColour(i, 0, Math.max(1, names.length - 1)) });
        }
      });
    } else if (view === 'patches') {
      for (const [level, count] of Object.entries(this.levels).sort(([a], [b]) => Number(a) - Number(b))) {
        this.key.push({ label: `Level ${level}   ${count} patches`, colour: groundColour(Number(level)) });
      }
    }
    for (const tile of this.tiles) {
      const { page, frame, points, level } = tile;
      const values = field && page?.[field];
      grid(out, frame, points, SIDE, values && low <= high ?
        at => levelColour(Math.max(low, Math.min(high, values[at]!)), low, high) :
        view === 'matter' && page ? at => mixture(page, at) :
        view === 'material' && page ? at => dominant(page, at) : groundColour(level));
      outline(out, tile);
    }
  }

  legend(out: FlatScene, title: string, empty: string) {
    const before = out.letters.count;
    let y = 12;
    const say = (text: string, colour: number) => { out.text(SCREEN, zero, text, colour, 12, y, 2); y += 20; };
    say(title, 0xffffffff);
    if (!this.tiles.length) say(empty, 0xffc3cbc8);
    else for (const { label, colour } of this.key) say(label, colour);
    flatGround(out, out.lettersEnd(before) + 12, y);
  }
}
