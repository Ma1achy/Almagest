import { broken } from '../../../core/result';
import type { Box } from '../level/web';
import { tileName } from '../../../universe/rows';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { LatticeCell } from '../../../universe/interface';
import { sampleOctant, STAND_WORDS, type Samples } from '../../simulate/web/stands';
import { octantOf, parentOf, standsPerOctant, standsSide, stoodFor, tileMpc, type Stood } from '../../../universe/web/stands';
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
  samples: (Samples | undefined)[];
  blocks: (SeaBlock | undefined)[];
  boxes: (Box | undefined)[];
  sampledGrowth?: number;
  sampling?: { growth: number; rows: (Samples | undefined)[]; asked: Set<number>; count: number };
}

const OCTANTS = [0, 1, 2, 3, 4, 5, 6, 7];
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

function formOf(shareSum: number, forms: readonly number[]) {
  let form = 0;
  for (let left = shareSum * MIX % 1 - forms[0]!; left > 0 && form < forms.length - 1;) left -= forms[++form]!;
  return form;
}

export class WebSea {
  private readonly tiles = new Map<string, SeaTile>();
  private slots = STANDS_SLOT;
  private population?: readonly Stood[];
  private growth = 1;
  waitingForSamples = false;
  get growthFactor() { return this.growth; }
  private readonly evolved = new Map<number, SeaLook>();
  constructor(readonly seed: number, readonly unitMpc: number, public originCell: Vec3 = [0, 0, 0], private readonly crewSamples = false) {}

  usePopulation(population: readonly Stood[] | undefined, growth = this.growth) {
    if (this.population === population && this.growth === growth) return;
    this.population = population;
    if (!this.crewSamples && this.growth !== growth) for (const tile of this.tiles.values()) tile.samples = [];
    this.growth = growth;
    this.evolved.clear();
    for (const tile of this.tiles.values()) this.clearBlocks(tile);
  }

  useGrowth(growth: number) {
    if (this.growth === growth) return;
    if (!this.crewSamples) for (const tile of this.tiles.values()) tile.samples = [];
    this.growth = growth;
    for (const tile of this.tiles.values()) this.clearBlocks(tile);
  }

  private clearBlocks(tile: SeaTile) {
    tile.blocks = [];
    tile.boxes = [];
  }

  standPopulation(level: number) {
    const census = this.population?.[level];
    const cache = census ? this.evolved : looks;
    return cache.get(level) ?? lookOf(level, census ?? stoodFor(level), cache);
  }

  density(level: number) { return this.standPopulation(level).number; }
  get shown(): Iterable<SeaTile> { return this.tiles.values(); }
  has(tile: LatticeCell) { return this.tiles.has(tileName(tile)); }
  holdsUp(tile: LatticeCell) { return !!standsSide(tile.level) && !!this.tiles.get(tileName(tile))?.covered; }

  rebase(originCell: Vec3) {
    this.originCell = [...originCell];
    for (const tile of this.tiles.values()) this.clearBlocks(tile);
  }

  standsReady(tile: SeaTile) {
    return !this.crewSamples || !!tile.samples.length || !standsSide(tile.level);
  }

  missing(tile: SeaTile): boolean {
    if (this.standsReady(tile)) return false;
    const parent = this.tiles.get(tileName(parentOf(tile)));
    return !parent || this.missing(parent);
  }

  put({ level, cell }: LatticeCell, places?: Float32Array) {
    const name = tileName({ level, cell }), wide = tileMpc(level), old = this.tiles.get(name);
    let covered = standsSide(level) ? 0 : WHOLE;
    for (const octant of OCTANTS) {
      const child = this.tiles.get(tileName({ level: level + 1,
        cell: [2 * cell[0] + (octant >> 2), 2 * cell[1] + (octant >> 1 & 1), 2 * cell[2] + (octant & 1)] }));
      if (child && this.standsReady(child)) covered |= 1 << octant;
    }
    const tile: SeaTile = { level, cell, name, wide, corner: cell.map(c => c * wide) as Vec3, places, covered, samples: [], blocks: [], boxes: [] };
    if (this.crewSamples && old?.samples.length && places) {
      tile.sampledGrowth = old.sampledGrowth;
      tile.samples = old.samples.map((rows, octant) => rows && this.placeSamples(tile, octant, rows.slice()));
    }
    this.tiles.set(name, tile);
    this.cover(tile, this.standsReady(tile));
  }

  private cover(tile: LatticeCell, ready: boolean) {
    const parent = this.tiles.get(tileName(parentOf(tile)));
    if (!parent) return;
    const bit = 1 << octantOf(tile);
    if (ready) parent.covered |= bit;
    else parent.covered &= ~bit;
  }

  drop(tile: LatticeCell) {
    this.tiles.delete(tileName(tile));
    this.cover(tile, false);
  }

  private batch(tile: SeaTile) {
    if (tile.sampling?.growth !== this.growth) tile.sampling = { growth: this.growth, rows: [], asked: new Set(), count: 0 };
    return tile.sampling;
  }

  askSamples(tile: SeaTile, octants: readonly number[]): number[] {
    if (!this.crewSamples) return octants.filter(octant => !tile.blocks[octant] && !tile.samples[octant]);
    if (tile.sampledGrowth === this.growth) return [];
    const { rows, asked } = this.batch(tile);
    const needed = OCTANTS.filter(octant => !rows[octant] && !asked.has(octant));
    for (const octant of needed) asked.add(octant);
    return needed;
  }

  releaseSamples(tile: SeaTile, octants: readonly number[], growth: number) {
    if (tile.sampling?.growth === growth) for (const octant of octants) tile.sampling.asked.delete(octant);
  }

  private placeSamples(tile: SeaTile, octant: number, rows: Samples) {
    if (tile.places) {
      const first = 3 * octant * standsPerOctant(tile.level);
      for (let at = 0, src = first; at < rows.length; at += STAND_WORDS, src += 3) {
        for (let axis = 0; axis < 3; axis++) rows[at + axis] = tile.places[src + axis]!;
      }
    }
    return rows;
  }

  keepSamples(tile: SeaTile, octant: number, rows: Samples, growth: number) {
    if (growth !== this.growth || this.tiles.get(tile.name) !== tile) return;
    if (!this.crewSamples) {
      if (!tile.samples[octant]) tile.samples[octant] = this.placeSamples(tile, octant, rows);
      return;
    }
    if (tile.sampledGrowth === growth) return;
    const batch = this.batch(tile);
    if (batch.rows[octant]) return;
    batch.rows[octant] = this.placeSamples(tile, octant, rows);
    if (++batch.count === OCTANTS.length) {
      tile.sampledGrowth = growth;
      tile.samples = batch.rows;
      this.clearBlocks(tile);
      tile.sampling = undefined;
      this.cover(tile, true);
    }
  }

  private standRows(tile: SeaTile, octant: number) {
    if (!tile.samples[octant]) {
      if (this.crewSamples) broken('Only draw a web stand after its crew samples are ready');
      this.keepSamples(tile, octant, sampleOctant(this.seed, this.growth, tile, octant), this.growth);
    }
    return tile.samples[octant]!;
  }

  box(tile: SeaTile, octant: number) {
    const stored = tile.boxes[octant];
    if (stored) return stored;
    const block = tile.blocks[octant], half = tile.wide / 4;
    const side = (a: number) => {
      const bit = octant >> (2 - a) & 1;
      const lo = block ? block.lo[a]! : tile.corner[a]! + 2 * bit * half - PULL_MPC;
      const hi = block ? block.hi[a]! : tile.corner[a]! + 2 * (bit + 1) * half + PULL_MPC;
      return [(lo + hi) / 2 - this.originCell[a]!, (hi - lo) / 2] as const;
    };
    const [midX, halfX] = side(0), [midY, halfY] = side(1), [midZ, halfZ] = side(2);
    return tile.boxes[octant] = { midX, midY, midZ, halfX, halfY, halfZ };
  }

  block(tile: SeaTile, octant: number, space: number): SeaBlock {
    const had = tile.blocks[octant];
    if (had) {
      if (had.space !== space) {
        had.space = space;
        for (let i = 7; i < had.words.length; i += MARK_STRIDE) had.words[i] = space;
      }
      return had;
    }
    const { level } = tile, look = this.standPopulation(level), count = look.number ? standsPerOctant(level) : 0, volume = (tile.wide / 2) ** 3;
    const words = new Uint32Array(MARK_STRIDE * count), floats = new Float32Array(words.buffer);
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    const rows = count ? this.standRows(tile, octant) : undefined;
    let weightSum = 0;
    for (let n = 0; n < count; n++) {
      const sample = STAND_WORDS * n, at = MARK_STRIDE * n;
      const densityWeight = rows![sample + 3]!;
      weightSum += densityWeight;
      const form = formOf(rows![sample + 4]!, look.forms);
      for (let a = 0; a < 3; a++) {
        const positionMpc = tile.corner[a]! + rows![sample + a]!;
        const unit = (positionMpc - this.originCell[a]!) / this.unitMpc;
        const high = Math.fround(unit);
        floats[at + a] = high;
        floats[at + 4 + a] = Math.fround(unit - high);
        lo[a] = Math.min(lo[a]!, positionMpc);
        hi[a] = Math.max(hi[a]!, positionMpc);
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
    tile.boxes[octant] = undefined;
    return tile.blocks[octant] = {
      slot: this.slots++, words, count,
      number: look.number * volume * meanWeight,
      lightSun: look.lightSun * volume * meanWeight,
      space, lo, hi,
    };
  }

  *standSamples(tile: SeaTile, octant: number) {
    const { level, wide } = tile;
    const look = this.standPopulation(level);
    const count = look.number ? standsPerOctant(level) : 0;
    if (!count) return;
    const volumePerStand = ((wide / 2) ** 3) / count;
    const spreadMpc = (wide / 2) / Math.max(1, standsSide(level)) * 0.5;
    const rows = this.standRows(tile, octant), [x, y, z] = tile.corner;
    for (let at = 0; at < rows.length; at += STAND_WORDS) {
      const lightSun = look.lightSun * volumePerStand * rows[at + 3]!;
      if (lightSun > 0) {
        const positionMpc: Vec3 = [x + rows[at]!, y + rows[at + 1]!, z + rows[at + 2]!];
        yield { positionMpc, lightSun, form: formOf(rows[at + 4]!, look.forms), spreadMpc };
      }
    }
  }

  within(eye: Vec3, radiusMpc: number) {
    let number = 0, lightSun = 0;
    for (const tile of this.tiles.values()) for (let octant = 0; octant < 8; octant++) {
      if (!this.standsReady(tile) || tile.covered >> octant & 1) continue;
      const { level, corner, wide } = tile, bits = [octant >> 2, octant >> 1 & 1, octant & 1];
      const nearest = Math.hypot(...bits.map((bit, a) => Math.max(0, corner[a]! + bit * wide / 2 - PULL_MPC - eye[a]!, eye[a]! - corner[a]! - (bit + 1) * wide / 2 - PULL_MPC)));
      if (nearest > radiusMpc) continue;
      const look = this.standPopulation(level);
      if (!look.number) continue;
      const each = standsPerOctant(level), share = (wide / 2) ** 3 / each;
      const rows = this.standRows(tile, octant);
      const [x, y, z] = corner;
      for (let at = 0; at < rows.length; at += STAND_WORDS) {
        const densityWeight = rows[at + 3]!;
        if (Math.hypot(x + rows[at]! - eye[0], y + rows[at + 1]! - eye[1], z + rows[at + 2]! - eye[2]) <= radiusMpc) {
          number += look.number * share * densityWeight;
          lightSun += look.lightSun * share * densityWeight;
        }
      }
    }
    return { number, lightSun };
  }
}
