import { tileName } from '../../../universe/rows';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { LatticeCell } from '../../../universe/interface';
import { coarseBandForLevel, coarseWebField } from '../../../universe/web/coarse-field';
import { octantOf, parentOf, standShares, standsPerOctant, standsSide, stoodFor, tileMpc, type Stood } from '../../../universe/web/stands';
import { Shape } from '../debug-picture/scene';
import { lightBits } from '../../run/level/growth';
import { lightStrength, packFormColour } from './colour';
import { STANDS_SLOT } from './tree';
import { MARK_STRIDE } from './cell-marks';

export interface SeaBlock { slot: number; words: Uint32Array; count: number; number: number; lightSun: number; space: number; lo: Vec3; hi: Vec3 }
export interface SeaTile extends LatticeCell {
  name: string;
  corner: Vec3;
  wide: number;
  places?: Float32Array;
  covered: number;
  blocks: (SeaBlock | undefined)[];
}

const WHOLE = 255;
const MIX = 40503;
// source: hosts.ts STRAY and the pulls of seed 1, no halo lies further than this from its early place, Mpc
const PULL_MPC = 40;

type SeaLook = Stood & { each: number; meanLightSun: number; sizePx: number };
const looks = new Map<number, SeaLook>();
function lookOf(level: number, stood: Stood, cache: Map<number, SeaLook>) {
  let look = cache.get(level);
  if (!look) {
    const each = stood.number * (tileMpc(level) / 2 / standsSide(level)) ** 3;
    const meanLightSun = stood.number ? stood.lightSun / stood.number : 0;
    cache.set(level, look = {
      ...stood,
      each,
      meanLightSun,
      sizePx: 1 + .03 * Math.log2(Math.max(1, each)),
    });
  }
  return look;
}

export class WebSea {
  private readonly tiles = new Map<string, SeaTile>();
  private slots = STANDS_SLOT;
  private population?: readonly Stood[];
  private growth = 1;
  private readonly evolved = new Map<number, SeaLook>();
  constructor(readonly seed: number, readonly unitMpc: number, public originCell: Vec3 = [0, 0, 0]) {}

  usePopulation(population: readonly Stood[] | undefined, growth = this.growth) {
    if (this.population === population && this.growth === growth) return;
    this.population = population;
    this.growth = growth;
    this.evolved.clear();
    for (const tile of this.tiles.values()) tile.blocks = [];
  }

  useGrowth(growth: number) {
    if (this.growth === growth) return;
    this.growth = growth;
    for (const tile of this.tiles.values()) tile.blocks = [];
  }

  private look(level: number) {
    const census = this.population?.[level];
    const cache = census ? this.evolved : looks;
    return cache.get(level) ?? lookOf(level, census ?? stoodFor(level), cache);
  }

  density(level: number) { return this.look(level).number; }
  get shown(): Iterable<SeaTile> { return this.tiles.values(); }
  has(tile: LatticeCell) { return this.tiles.has(tileName(tile)); }
  holdsUp(tile: LatticeCell) { return !!standsSide(tile.level) && !!this.tiles.get(tileName(tile))?.covered; }

  rebase(originCell: Vec3) {
    this.originCell = [...originCell];
    for (const tile of this.tiles.values()) tile.blocks = [];
  }

  put({ level, cell }: LatticeCell, places?: Float32Array) {
    const name = tileName({ level, cell }), wide = tileMpc(level), parent = this.tiles.get(tileName(parentOf({ level, cell })));
    let covered = standsSide(level) ? 0 : WHOLE;
    for (let octant = 0; octant < 8; octant++) if (this.tiles.has(tileName({ level: level + 1,
      cell: [2 * cell[0] + (octant >> 2), 2 * cell[1] + (octant >> 1 & 1), 2 * cell[2] + (octant & 1)] }))) covered |= 1 << octant;
    this.tiles.set(name, { level, cell, name, wide, corner: cell.map(c => c * wide) as Vec3, places, covered, blocks: [] });
    if (parent) parent.covered |= 1 << octantOf({ level, cell });
  }

  drop(tile: LatticeCell) {
    this.tiles.delete(tileName(tile));
    const parent = this.tiles.get(tileName(parentOf(tile)));
    if (parent) parent.covered &= ~(1 << octantOf(tile));
  }

  private sampleStand(tile: SeaTile, octant: number, n: number) {
    const { places, corner, wide, level } = tile;
    const share = standShares(this.seed, tile, octant, n);
    const qMpc: Vec3 = [corner[0] + share[0] * wide, corner[1] + share[1] * wide, corner[2] + share[2] * wide];
    const coarse = coarseWebField(this.seed).sampleAt(qMpc, coarseBandForLevel(level), this.growth);
    const at = 3 * (octant * standsPerOctant(level) + n);
    const own: Vec3 = places
      ? [corner[0] + places[at]!, corner[1] + places[at + 1]!, corner[2] + places[at + 2]!]
      : coarse.displacedMpc;
    return { own, share, densityWeight: coarse.densityWeight };
  }

  box(tile: SeaTile, octant: number) {
    const block = tile.blocks[octant], half = tile.wide / 4;
    const side = (a: number) => {
      const bit = octant >> (2 - a) & 1;
      const lo = block ? block.lo[a]! : tile.corner[a]! + 2 * bit * half - PULL_MPC;
      const hi = block ? block.hi[a]! : tile.corner[a]! + 2 * (bit + 1) * half + PULL_MPC;
      return [(lo + hi) / 2 - this.originCell[a]!, (hi - lo) / 2] as const;
    };
    const [midX, halfX] = side(0), [midY, halfY] = side(1), [midZ, halfZ] = side(2);
    return { midX, midY, midZ, halfX, halfY, halfZ };
  }

  block(tile: SeaTile, octant: number, space: number): SeaBlock {
    const had = tile.blocks[octant];
    if (had?.space === space) return had;
    const { level } = tile, look = this.look(level), count = look.number ? standsPerOctant(level) : 0, volume = (tile.wide / 2) ** 3;
    const words = new Uint32Array(MARK_STRIDE * count), floats = new Float32Array(words.buffer);
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    let weightSum = 0;
    for (let n = 0; n < count; n++) {
      const { own, share, densityWeight } = this.sampleStand(tile, octant, n), at = MARK_STRIDE * n;
      weightSum += densityWeight;
      let form = 0;
      for (let left = (share[0] + share[1] + share[2]) * MIX % 1 - look.forms[0]!; left > 0 && form < look.forms.length - 1;) left -= look.forms[++form]!;
      for (let a = 0; a < 3; a++) {
        const unit = (own[a]! - this.originCell[a]!) / this.unitMpc;
        const high = Math.fround(unit);
        floats[at + a] = high;
        floats[at + 4 + a] = Math.fround(unit - high);
        lo[a] = Math.min(lo[a]!, own[a]!);
        hi[a] = Math.max(hi[a]!, own[a]!);
      }
      const each = look.each * densityWeight;
      const lightSun = look.meanLightSun * Math.max(1e-6, each);
      const strength = lightStrength(look.meanLightSun * densityWeight);
      words[at + 3] = packFormColour(form, strength);
      words[at + 7] = space;
      floats[at + 8] = floats[at + 9] = Math.max(0.75, 1 + .03 * Math.log2(Math.max(1, each)));
      words[at + 10] = (Shape.square | lightBits(lightSun)) >>> 0;
      floats[at + 11] = 0;
    }
    const meanWeight = count ? weightSum / count : 0;
    return tile.blocks[octant] = {
      slot: this.slots++, words, count,
      number: look.number * volume * meanWeight,
      lightSun: look.lightSun * volume * meanWeight,
      space, lo, hi,
    };
  }

  standSamples(tile: SeaTile, octant: number): { readonly positionMpc: Vec3; readonly lightSun: number; readonly form: number; readonly spreadMpc: number }[] {
    const { level, wide } = tile;
    const look = this.look(level);
    const count = look.number ? standsPerOctant(level) : 0;
    if (!count) return [];
    const volumePerStand = ((wide / 2) ** 3) / count;
    const spreadMpc = (wide / 2) / Math.max(1, standsSide(level)) * 0.5;
    const out: { readonly positionMpc: Vec3; readonly lightSun: number; readonly form: number; readonly spreadMpc: number }[] = [];
    for (let n = 0; n < count; n++) {
      const { own, share, densityWeight } = this.sampleStand(tile, octant, n);
      let form = 0;
      for (let left = ((share[0] + share[1] + share[2]) * MIX) % 1 - look.forms[0]!; left > 0 && form < look.forms.length - 1;) {
        left -= look.forms[++form]!;
      }
      const lightSun = look.lightSun * volumePerStand * densityWeight;
      if (lightSun > 0) {
        out.push({ positionMpc: own, lightSun, form, spreadMpc });
      }
    }
    return out;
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
      for (let n = 0; n < each; n++) {
        const { own, densityWeight } = this.sampleStand(tile, octant, n);
        if (Math.hypot(own[0] - eye[0], own[1] - eye[1], own[2] - eye[2]) <= radiusMpc) {
          number += look.number * share * densityWeight;
          lightSun += look.lightSun * share * densityWeight;
        }
      }
    }
    return { number, lightSun };
  }
}
