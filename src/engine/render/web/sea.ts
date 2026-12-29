import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { LatticeCell } from '../../../universe/interface';
import { octantOf, parentOf, standNumber, standShares, standsPerOctant, standsSide, stoodFor, tileMpc, type Stood } from '../../../universe/web/stands';
import { Shape } from '../debug-picture/scene';
import { growFrom, lightBits } from '../../run/level/growth';
import { lightStrength, packFormColour } from './colour';
import { STANDS_SLOT } from './tree';
import { MARK_STRIDE } from './cell-marks';
import type { GrowsFrom } from '../../simulate/web/entries';

export interface SeaBlock { slot: number; words: Uint32Array; count: number; number: number; lightSun: number; space: number; lo: Vec3; hi: Vec3 }
export interface SeaTile extends LatticeCell {
  name: string;
  corner: Vec3;
  wide: number;
  places?: Float32Array;
  covered: number;
  bornS?: number;
  blocks: (SeaBlock | undefined)[];
}

const WHOLE = 255;
const MIX = 40503;
const nameOf = ({ level, cell }: LatticeCell) => `${level}/${cell.join('/')}`;
// source: hosts.ts STRAY and the pulls of seed 1, no halo lies further than this from its early place, Mpc
const PULL_MPC = 40;

type SeaLook = Stood & { sizePx: number; strength: number; light: number };
const looks = new Map<number, SeaLook>();
function lookOf(level: number, stood: Stood, cache: Map<number, SeaLook>) {
  let look = cache.get(level);
  if (!look) {
    const each = stood.number * (tileMpc(level) / 2 / standsSide(level)) ** 3;
    const meanLightSun = stood.number ? stood.lightSun / stood.number : 0;
    cache.set(level, look = { ...stood, strength: lightStrength(meanLightSun),
      light: lightBits(meanLightSun * Math.max(1, each)), sizePx: 1 + .03 * Math.log2(Math.max(1, each)) });
  }
  return look;
}

export class WebSea {
  private readonly tiles = new Map<string, SeaTile>();
  private slots = STANDS_SLOT;
  private population?: readonly Stood[];
  private readonly evolved = new Map<number, SeaLook>();
  constructor(readonly seed: number, readonly unitMpc: number, public originCell: Vec3 = [0, 0, 0]) {}

  usePopulation(population: readonly Stood[] | undefined) {
    if (this.population === population) return;
    this.population = population;
    this.evolved.clear();
    for (const tile of this.tiles.values()) tile.blocks = [];
  }

  private look(level: number) {
    const census = this.population?.[level];
    const cache = census ? this.evolved : looks;
    return cache.get(level) ?? lookOf(level, census ?? stoodFor(level), cache);
  }

  density(level: number) { return this.look(level).number; }
  get shown(): Iterable<SeaTile> { return this.tiles.values(); }
  has(tile: LatticeCell) { return this.tiles.has(nameOf(tile)); }
  holdsUp(tile: LatticeCell) { return !!standsSide(tile.level) && !!this.tiles.get(nameOf(tile))?.covered; }

  rebase(originCell: Vec3) {
    this.originCell = [...originCell];
    for (const tile of this.tiles.values()) tile.blocks = [];
  }

  put({ level, cell }: LatticeCell, places?: Float32Array, bornS?: number) {
    const name = nameOf({ level, cell }), wide = tileMpc(level), parent = this.tiles.get(nameOf(parentOf({ level, cell })));
    let covered = standsSide(level) ? 0 : WHOLE;
    for (let octant = 0; octant < 8; octant++) if (this.tiles.has(nameOf({ level: level + 1,
      cell: [2 * cell[0] + (octant >> 2), 2 * cell[1] + (octant >> 1 & 1), 2 * cell[2] + (octant & 1)] }))) covered |= 1 << octant;
    this.tiles.set(name, { level, cell, name, wide, corner: cell.map(c => c * wide) as Vec3, places, covered, bornS: parent && bornS, blocks: [] });
    if (parent) parent.covered |= 1 << octantOf({ level, cell });
  }

  grow(tile: LatticeCell, bornS: number) {
    const held = this.tiles.get(nameOf(tile));
    if (!held) return;
    held.bornS = bornS;
    held.blocks = [];
  }

  drop(tile: LatticeCell) {
    this.tiles.delete(nameOf(tile));
    const parent = this.tiles.get(nameOf(parentOf(tile)));
    if (parent) parent.covered &= ~(1 << octantOf(tile));
  }

  private place(tile: SeaTile, octant: number, n: number): Vec3 {
    const { places, corner, wide } = tile, at = 3 * (octant * standsPerOctant(tile.level) + n);
    if (places) return [corner[0] + places[at]!, corner[1] + places[at + 1]!, corner[2] + places[at + 2]!];
    return standShares(this.seed, tile, octant, n).map((share, a) => corner[a]! + share * wide) as Vec3;
  }

  private stoodAt(parent: SeaTile, share: Vec3): Vec3 {
    const n = standNumber(parent.level, share), each = standsPerOctant(parent.level);
    return this.place(parent, Math.floor(n / each), n % each);
  }

  growsFrom(tile: LatticeCell): GrowsFrom {
    const above = parentOf(tile), parent = this.tiles.get(nameOf(above));
    return address => {
      if (!parent) return;
      const down = 2 ** (address[0]! - above.level) * 64;
      return this.stoodAt(parent, above.cell.map((c, a) => address[a + 1]! / down - c) as Vec3);
    };
  }

  box(tile: SeaTile, octant: number) {
    const block = tile.blocks[octant], half = tile.wide / 4, more = tile.places ? PULL_MPC : 0;
    const side = (a: number) => {
      const bit = octant >> (2 - a) & 1, lo = block ? block.lo[a]! : tile.corner[a]! + 2 * bit * half - more, hi = block ? block.hi[a]! : tile.corner[a]! + 2 * (bit + 1) * half + more;
      return [(lo + hi) / 2 - this.originCell[a]!, (hi - lo) / 2] as const;
    };
    const [midX, halfX] = side(0), [midY, halfY] = side(1), [midZ, halfZ] = side(2);
    return { midX, midY, midZ, halfX, halfY, halfZ };
  }

  block(tile: SeaTile, octant: number, space: number): SeaBlock {
    const had = tile.blocks[octant];
    if (had?.space === space) return had;
    const { level, bornS } = tile, look = this.look(level), count = look.number ? standsPerOctant(level) : 0, volume = (tile.wide / 2) ** 3;
    const words = new Uint32Array(MARK_STRIDE * count), floats = new Float32Array(words.buffer), parent = bornS === undefined ? undefined : this.tiles.get(nameOf(parentOf(tile)));
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    const inUnits = (at: Vec3) => at.map((x, a) => (x - this.originCell[a]!) / this.unitMpc) as Vec3;
    for (let n = 0; n < count; n++) {
      const own = this.place(tile, octant, n), at = MARK_STRIDE * n, share = standShares(this.seed, tile, octant, n), units = inUnits(own);
      let form = 0;
      for (let left = (share[0] + share[1] + share[2]) * MIX % 1 - look.forms[0]!; left > 0 && form < look.forms.length - 1;) left -= look.forms[++form]!;
      for (let a = 0; a < 3; a++) {
        floats[at + a] = units[a]!;
        floats[at + 4 + a] = units[a]! - floats[at + a]!;
      }
      words[at + 3] = packFormColour(form, look.strength);
      words[at + 7] = space;
      floats[at + 8] = floats[at + 9] = look.sizePx;
      words[at + 10] = (Shape.square | look.light) >>> 0;
      const from = parent && this.stoodAt(parent, share.map((s, a) => (s + (tile.cell[a]! & 1)) / 2) as Vec3);
      if (from) growFrom(floats, words, at, inUnits(from), bornS!);
      for (const point of from ? [own, from] : [own]) for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a]!, point[a]!);
        hi[a] = Math.max(hi[a]!, point[a]!);
      }
    }
    return tile.blocks[octant] = { slot: this.slots++, words, count, number: look.number * volume, lightSun: look.lightSun * volume, space, lo, hi };
  }

  within(eye: Vec3, radiusMpc: number) {
    let number = 0, lightSun = 0;
    for (const tile of this.tiles.values()) for (let octant = 0; octant < 8; octant++) {
      if (tile.covered >> octant & 1) continue;
      const { level, corner, wide } = tile, bits = [octant >> 2, octant >> 1 & 1, octant & 1];
      const nearest = Math.hypot(...bits.map((bit, a) => Math.max(0, corner[a]! + bit * wide / 2 - PULL_MPC - eye[a]!, eye[a]! - corner[a]! - (bit + 1) * wide / 2 - PULL_MPC)));
      if (nearest > radiusMpc) continue;
      const look = this.look(level);
      if (!look.number) continue;
      const each = standsPerOctant(level), share = (wide / 2) ** 3 / each;
      for (let n = 0; n < each; n++) if (Math.hypot(...this.place(tile, octant, n).map((x, a) => x - eye[a]!)) <= radiusMpc) {
        number += look.number * share;
        lightSun += look.lightSun * share;
      }
    }
    return { number, lightSun };
  }
}
