import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { waterRows, WATER_VERTEX_WORDS as WORDS, type WaterBlock } from '../debug-picture/scene';
import { gridFaces, GROUND_SIDE } from '../debug-picture/surface/sphere';
import { drawnOut } from './foam/drawn-out';
import { hems } from './hems';
import { clipWet, levelWith } from './shore-clip';
import type { CornerWaves } from './record';
import type { WaterTile } from './tile';

const word = (name: keyof typeof waterRows.at) => waterRows.float(name);
const LOW = word('low'), TABLE = word('location'), DEPTH = TABLE + 3, BUBBLES = word('spectrum') + 3, FALL = word('grains') + 3, FRAME = LOW + 3;

const { body, emission } = PARTICLE_DESIGNS.plankton!.parts;
const GRAIN_RADIUS_M = (body.diameterRangeM[0] + body.diameterRangeM[1]) / 4;
// source: stationary birth rate times lifetime divided by layer thickness, bounded by available projected area per volume.
const GRAINS_PER_M3 = emission.ratePerM2PerS * emission.maxLifeS / (2 * emission.halfExtentM[2]);
const GRAINS_SCATTER_PER_M = GRAINS_PER_M3 * Math.PI * GRAIN_RADIUS_M ** 2;
const GRAIN_CELL_M = Math.cbrt(1 / GRAINS_PER_M3);
export const grainsFallM = (now: Moment) => GRAIN_CELL_M * phase(now, rate(GRAIN_CELL_M / -emission.initialVelocityMps[2]));

// source: OURS, a corner is worked out in doubles and rounded once, in the words that the chip reads
let made = new Float64Array(256 * WORDS), known = 0;
function freshRow(): number {
  if (++known * WORDS > made.length) { const more = new Float64Array(2 * made.length); more.set(made); made = more; }
  return known - 1;
}
const put = (at: number, [x, y, z]: ArrayLike<number> & Iterable<number>, w: number) => { made[at] = x!; made[at + 1] = y!; made[at + 2] = z!; made[at + 3] = w; };
const place = (row: number, [x, y, z]: Vector3) => { const at = row * WORDS; made[at] = x; made[at + 1] = y; made[at + 2] = z; };
const pointOf = (row: number): Vector3 => [made[row * WORDS]!, made[row * WORDS + 1]!, made[row * WORDS + 2]!];

// source: OURS, a round world leaves the row empty, and its up is the way from its middle to the last bit
const ROUND: Vector3 = [0, 0, 0];

function cornerRow(tile: WaterTile, waves: CornerWaves, at: number, from: number, pointM: Vector3, raisedM = tile.raisedM?.[at] ?? 0): number | undefined {
  const { reading: water, light } = tile.corners[from]!;
  if (!light || !water.liquidRecord) return undefined;
  const { extinctionLmsPerM, deepReflectanceLms, extinctionSpreadLms, pigmentScatteringPerM } = water.column.optics, { levelUp } = tile.corners[at]!.reading;
  const row = freshRow(), to = row * WORDS;
  made.fill(0, to, to + WORDS);
  place(row, pointM);
  made[to + TABLE] = from;
  made[to + DEPTH] = Math.max(0, tile.corners[at]!.clearanceM);
  put(to + word('sun'), light.sun, raisedM);
  put(to + word('beam'), light.beamNmgy, water.wave.foamShare);
  put(to + word('sky'), light.skyNmgy, water.wave.freshFoamShare);
  put(to + word('extinction'), extinctionLmsPerM, water.liquidRecord.refractiveIndex);
  put(to + word('deep'), deepReflectanceLms, water.iceCoverShare);
  put(to + word('boundary'), [light.angularRadiusRad, water.ice.lightTransmissionShare, len(pointM)], waves.longestM);
  put(to + word('spectrum'), [waves.slopeVariance, water.wave.seed, drawnOut(pointM, water.wave.windMS, water.levelUp)], 0);
  put(to + word('grains'), [GRAIN_CELL_M, GRAIN_RADIUS_M, pigmentScatteringPerM > 0 ? Math.min(1, GRAINS_SCATTER_PER_M / pigmentScatteringPerM) : 0], 0);
  put(to + word('spread'), extinctionSpreadLms.variancePerM2, extinctionSpreadLms.leastPerM[0]);
  put(to + word('returned'), extinctionSpreadLms.returnedPerM, extinctionSpreadLms.leastPerM[1]);
  put(to + word('returnedSpread'), extinctionSpreadLms.returnedVariancePerM2, extinctionSpreadLms.leastPerM[2]);
  put(to + word('foam'), [water.wave.meanFoamShare, water.wave.washFoamShare, water.wave.washFreshShare], water.wave.bubblePlumeShare);
  put(to + word('level'), levelUp ?? ROUND, levelUp ? 1 : 0);
  return row;
}

export interface PackedWater extends WaterBlock { readonly openSides: number; readonly waves: PackedWaves }
interface PackedWaves {
  readonly rows: Float32Array;
  readonly starts: Uint32Array;
  readonly colours: readonly string[];
  readonly tables: Float64Array;
  readonly bubbles: Float64Array;
}

function packWaves(corners: readonly CornerWaves[]): PackedWaves {
  const starts = new Uint32Array(2 * corners.length + 1);
  corners.forEach(({ rows, bubbles }, i) => { starts[2 * i + 1] = starts[2 * i]! + 4 * rows.length; starts[2 * i + 2] = starts[2 * i + 1]! + 4 * bubbles.length; });
  const rows = new Float32Array(starts.at(-1)!);
  corners.forEach(({ rows: waves, bubbles }, i) => [...waves, ...bubbles].forEach((row, n) => row.forEach((x, k) => { rows[starts[2 * i]! + 4 * n + k] = x + 0; })));
  return { rows, starts, colours: corners.map(({ bubbles }) => bubbles[1] + '/' + bubbles.at(-1)), tables: new Float64Array(corners.length), bubbles: new Float64Array(corners.length) };
}

export function packWater(tile: WaterTile, waves: readonly CornerWaves[], openSides = 0): PackedWater {
  const { pointsM, corners, crestM } = tile, count = corners.length, order: number[] = [], places = new Int32Array(count * count).fill(-1);
  known = 0;
  const emit = (a: number, b: number, c: number) => { order.push(a, b, c); };
  const cornerOf = (at: number, wet: number): number | undefined => {
    const from = corners[at]!.clearanceM > 0 ? at : wet, had = places[at * count + from]!;
    if (had >= 0) return had;
    const row = cornerRow(tile, waves[from]!, at, from, pointsM[at]!);
    if (row === undefined) return undefined;
    if (from !== at) {
      const pointM = levelWith(pointsM, at, from);
      place(row, pointM);
      offFrom(row, from, pointM);
    }
    return places[at * count + from] = row;
  };
  const offFrom = (row: number, from: number, pointM: Vector3) => {
    const away = sub(pointM, pointsM[from]!), [along, across] = waves[from]!.axes;
    made[row * WORDS + TABLE + 1] = dot(away, along);
    made[row * WORDS + TABLE + 2] = dot(away, across);
  };
  if (crestM) {
    // source: OURS, a second sheet over the highest crests, or a breaker that stands over the horizon of a low eye would have no pixel to be drawn in
    const over = corners.map((_, at) => cornerRow(tile, waves[at]!, at, at, scale(pointsM[at]!, 1 + crestM / len(pointsM[at]!)), crestM + (tile.raisedM?.[at] ?? 0)));
    gridFaces(GROUND_SIDE, (a, b, c) => {
      const [first, second, third] = [over[a], over[b], over[c]];
      if (first !== undefined && second !== undefined && third !== undefined) emit(first, second, third);
    });
  }
  if (tile.raisedM) gridFaces(GROUND_SIDE, (a, b, c) => {
    const [first, second, third] = [cornerOf(a, a), cornerOf(b, b), cornerOf(c, c)];
    if (first !== undefined && second !== undefined && third !== undefined && [a, b, c].some(at => corners[at]!.clearanceM >= 0)) emit(first, second, third);
  });
  else {
    hems<number>(tile, pointsM, openSides, at => cornerOf(at, at), (top, deepM) => {
      const row = freshRow(), pointM = pointOf(top);
      made.copyWithin(row * WORDS, top * WORDS, (top + 1) * WORDS);
      place(row, add(pointM, scale(unit(pointM), -deepM)));
      return row;
    }, emit);
    clipWet<number>(tile, pointsM, cornerOf, (a, b, share, pointM) => {
      const row = freshRow(), from = made[(made[a * WORDS + DEPTH]! > 0 ? a : b) * WORDS + TABLE]!;
      for (let k = TABLE; k < WORDS; k++) made[row * WORDS + k] = made[a * WORDS + k]! + share * (made[b * WORDS + k]! - made[a * WORDS + k]!);
      made.fill(0, row * WORDS, row * WORDS + TABLE);
      place(row, pointM);
      made[row * WORDS + TABLE] = from;
      made[row * WORDS + DEPTH] = 0;
      offFrom(row, from, pointM);
      return row;
    }, emit);
  }
  const floats = new Float32Array(known * WORDS), from = new Uint8Array(known);
  for (let row = 0; row < known; row++) {
    const at = row * WORDS;
    for (let k = TABLE; k < WORDS; k++) floats[at + k] = made[at + k]! + 0;
    for (let k = 0; k < 3; k++) { const x = made[at + k]!, near = Math.fround(x); floats[at + k] = near + 0; floats[at + LOW + k] = x - near + 0; }
    from[row] = made[at + TABLE]!;
  }
  return { openSides, floats, words: new Uint32Array(floats.buffer), from, order: Uint16Array.from(order), waves: packWaves(waves) };
}

export interface WaterNames { readonly frame: number; readonly fallM: number; table(rows: Float32Array): number; readonly bubbled: Map<string, number> }
// source: OURS, of all its words only the places of its waves, its frame and the fall of its grains change from picture to picture
export function nameWater({ floats, words, from, waves: { rows, starts, colours, tables, bubbles } }: PackedWater, { frame, fallM, table, bubbled }: WaterNames) {
  for (let i = 0; i < tables.length; i++) {
    tables[i] = table(rows.subarray(starts[2 * i], starts[2 * i + 1]));
    const at = bubbled.get(colours[i]!) ?? table(rows.subarray(starts[2 * i + 1], starts[2 * i + 2]));
    bubbled.set(colours[i]!, at);
    bubbles[i] = at;
  }
  for (let row = 0; row < from.length; row++) {
    const at = row * WORDS;
    floats[at + TABLE] = tables[from[row]!]!;
    floats[at + BUBBLES] = bubbles[from[row]!]!;
    floats[at + FALL] = fallM;
    words[at + FRAME] = frame;
  }
}
