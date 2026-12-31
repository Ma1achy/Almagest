import { dot, len, sub, unit, scale, type Vector3 } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import { eastNorthAt } from '../../../makers/land/waters/compass';
import type { Waters } from '../../../makers/land/waters/gives';
import { latticeSizeM, modesAt } from '../../../makers/land/waters/sea/wave-modes';
import type { Answer } from '../../../universe/address/faces';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import { phase, rate, seconds, type Moment } from '../../../universe/time/clock';
import { bubbleRows, scatteringPerM } from '../../../makers/land/waters/light/bubbles';
import { rippleTiles, type RippleTiles } from '../../../makers/land/sea/ripples';
import { drawnOut } from './foam/drawn-out';
import { RIPPLE_ROWS, rippleRows, shortWaves } from './surface/ripples';
import { hems } from './hems';
import { clipWet } from './shore-clip';
import type { WaterTile } from './tile';

export interface WaterVertex {
  readonly pointM: Vector3;
  readonly words: readonly number[];
}

const DEPTH_WORD = 3;
const SEA_HEAD = 2 + RIPPLE_ROWS;
const MODES_DRAWN = 48;
// source: the smallest footprint a reading takes every mode at, far under the shortest wave of wave-modes.ts, 0.14 m
const EVERY_WAVE_M = 0.02;

export interface PageWaves {
  readonly originM: Vector3;
  readonly east: Vector3;
  readonly north: Vector3;
  readonly farSpread: number;
  readonly longestM: number;
  readonly moment: Moment;
  readonly slopeVariance: number;
  readonly radPerS: readonly number[];
  readonly rows: readonly (readonly [number, number, number, number])[];
  readonly bubbles: readonly (readonly [number, number, number, number])[];
  readonly ripples: RippleTiles;
}

export function pageWaves(water: Waters, moment: Moment, tile: WaterTile): Answer<PageWaves> {
  let deepest = 0;
  tile.corners.forEach(({ clearanceM }, i) => { if (clearanceM > tile.corners[deepest]!.clearanceM) deepest = i; });
  return wavesAt(water, moment, tile.pointsM[deepest]!);
}

function wavesAt(water: Waters, moment: Moment, originM: Vector3): Answer<PageWaves> {
  const direction = unit(originM);
  const found = water.at({ direction, cellM: EVERY_WAVE_M });
  if (!found.ok) return found;
  const { wave, liquidRecord, column } = found.value;
  const [east, north] = eastNorthAt(direction);
  const radiusM = len(originM);
  const ripples = shortWaves(wave.windSea.shape.state.gravityMS2, moment);
  if (!ripples.ok) return ripples;
  const steep = (m: { kPerM: number; ampM: number; weight: number; shoalKScale: number }) => m.kPerM * m.shoalKScale * m.ampM * m.weight;
  const kept = wave.modes.filter(m => 2 * Math.PI / m.kPerM > ripples.value.longestM).sort((a, b) => steep(b) - steep(a)).slice(0, MODES_DRAWN)
    .map(m => ({ ...m, ampM: m.ampM * m.weight, weight: 1 }));
  const drawn = kept.reduce((s, m) => s + 0.5 * steep(m) ** 2, 0);
  const local = modesAt(scale(direction, radiusM), latticeSizeM(radiusM), east, north, wave.seed, kept, moment);
  const lying = rippleRows(water, wave, originM, ripples.value, EVERY_WAVE_M, kept.reduce((most, m) => Math.max(most, m.choppyScale), 0));
  if (!lying.ok) return lying;
  const longestM = kept.reduce((max, m) => Math.max(max, 2 * Math.PI / m.kPerM), ripples.value.longestM);
  // source: cloud/ocean-2 foam.rs, waves from 0.8 m on, read on pages whose cells grow with the sea; ours, a thirtieth of its main wave, for a great sea breaks in great sheets
  const breaksM = Math.max(0.8, wave.peakWavelengthM / 30);
  const turning = local.map(m => 2 * Math.PI / Math.hypot(m.eastPerM, m.northPerM) >= breaksM ? m.radPerS : 0);
  const farSpread = local.reduce((sum, m) => sum + 0.5 * (m.eastPerM ** 2 + m.northPerM ** 2) * m.ampM ** 2,
    Math.max(0, wave.totalSlopeVariance - drawn));
  return succeeded({ originM, east, north, longestM, farSpread, moment, slopeVariance: wave.totalSlopeVariance, radPerS: local.map(m => m.radPerS), ripples: ripples.value, rows: [
    [...east, Math.max(0, wave.totalSlopeVariance - drawn)], [...north, local.length], ...lying.value,
    ...local.map(m => [m.eastPerM, m.northPerM, m.ampM, m.phaseRad] as const),
    ...Array.from({ length: Math.ceil(local.length / 4) }, (_, i) => [0, 1, 2, 3].map(j => turning[4 * i + j] ?? 0) as [number, number, number, number]),
  ], bubbles: liquidRecord ? [...bubbleRows(liquidRecord, column.optics.matter), [...scatteringPerM(liquidRecord, column.optics.matter), wave.significantHeightM] as const] : [] });
}

/** The same waves at another moment of the clock, so that they run on while a new reading of their water is under way. */
export function wavesOn(waves: PageWaves, moment: Moment): PageWaves {
  if (moment === waves.moment) return waves;
  const { rows, radPerS } = waves, sinceS = seconds(moment - waves.moment);
  return { ...waves, moment, ripples: rippleTiles(waves.ripples.gravityMS2, moment), rows: rows.map((row, i) => {
    const turning = i < SEA_HEAD ? undefined : radPerS[i - SEA_HEAD];
    if (turning === undefined) return row;
    // source: makers/land/waters/sea/wave-modes.ts evaluateCornerModes, the phase of a wave falls as it runs
    const phaseRad = row[3] - turning * sinceS;
    return [row[0], row[1], row[2], phaseRad - 2 * Math.PI * Math.round(phaseRad / (2 * Math.PI))] as const;
  }) };
}

// source: OURS, a corner is one place for every tile that meets there, and so are its waves; a thousandth of a millimetre on the greatest world
const placeOf = (pointM: Vector3) => unit(pointM).map(x => x.toFixed(13)).join();
// source: OURS, about twice the corners of the 2,000 pages a picture asks for at most
const MOST_KNOWN = 60_000;
export type KnownWaves = Map<string, PageWaves>;

export function cornerWaves(water: Waters, tile: WaterTile, page: PageWaves, known: KnownWaves = new Map()): Answer<PageWaves[]> {
  const corners: PageWaves[] = [];
  for (let i = 0; i < tile.corners.length; i++) {
    const point = tile.pointsM[i]!;
    if (tile.corners[i]!.clearanceM <= 0 || point === page.originM) corners.push(page);
    else {
      const place = placeOf(tile.groundM[i]!), before = known.get(place), read = before ? succeeded(before) : wavesAt(water, page.moment, point);
      if (!read.ok) return read;
      if (known.size >= MOST_KNOWN) known.clear();
      known.set(place, read.value);
      corners.push(read.value);
    }
  }
  return succeeded(corners);
}

function waterCorner(tile: WaterTile, waves: PageWaves, table: number, bubbles: number, at: number, from: number, pointM: Vector3): WaterVertex | undefined {
  const { reading: water, light } = tile.corners[from]!;
  if (!light || !water.liquidRecord) return undefined;
  const away = sub(pointM, waves.originM);
  // source: waves die as depth and ice take them, as this corner's reading has it against the middle's
  const much = waves.slopeVariance > 0 ? Math.min(1.5, Math.sqrt(water.wave.totalSlopeVariance / waves.slopeVariance)) : 0;
  const { extinctionLmsPerM, deepReflectanceLms, extinctionSpreadLms, pigmentScatteringPerM } = water.column.optics;
  const { body, emission } = PARTICLE_DESIGNS.plankton!.parts;
  const [smallM, largeM] = body.diameterRangeM;
  const radiusM = (smallM + largeM) / 4;
  // source: stationary birth rate times lifetime divided by layer thickness, bounded by available projected area per volume.
  const concentration = emission.ratePerM2PerS * emission.maxLifeS / (2 * emission.halfExtentM[2]);
  const scatteringPerM = concentration * Math.PI * radiusM ** 2;
  const grainShare = pigmentScatteringPerM > 0 ? Math.min(1, scatteringPerM / pigmentScatteringPerM) : 0;
  const cellM = Math.cbrt(1 / concentration);
  const settlingMS = -emission.initialVelocityMps[2];
  const fallM = cellM * phase(waves.moment, rate(cellM / settlingMS));
  return { pointM, words: [
    table, dot(away, waves.east), dot(away, waves.north), Math.max(0, tile.corners[at]!.clearanceM),
    ...light.sun, much,
    ...light.beamNmgy, water.wave.foamShare,
    ...light.skyNmgy, water.wave.freshFoamShare,
    ...extinctionLmsPerM, water.liquidRecord.refractiveIndex,
    ...deepReflectanceLms, water.iceCoverShare,
    light.angularRadiusRad, water.ice.lightTransmissionShare, len(pointM), waves.longestM,
    waves.farSpread * much * much, water.wave.seed, drawnOut(pointM, water.wave.windMS), bubbles,
    cellM, radiusM, grainShare, fallM,
    ...extinctionSpreadLms.variancePerM2, extinctionSpreadLms.leastPerM[0],
    ...extinctionSpreadLms.returnedPerM, extinctionSpreadLms.leastPerM[1],
    ...extinctionSpreadLms.returnedVariancePerM2, extinctionSpreadLms.leastPerM[2],
    water.wave.meanFoamShare, water.wave.washFoamShare, water.wave.washFreshShare, water.wave.bubblePlumeShare,
  ] };
}

export function waterFaces(tile: WaterTile, pointsM: readonly Vector3[], waves: PageWaves, table: number, bubbles: number,
  emit: (a: WaterVertex, b: WaterVertex, c: WaterVertex) => void,
  anchors?: readonly { waves: PageWaves; table: number }[], openSides = 0) {
  const cornerOf = (at: number, wet: number) => {
    const from = tile.corners[at]!.clearanceM > 0 ? at : wet;
    const anchor = anchors?.[from];
    return waterCorner(tile, anchor?.waves ?? waves, anchor?.table ?? table, bubbles, at, from, pointsM[at]!);
  };
  hems(tile, pointsM, openSides, at => cornerOf(at, at), emit);
  clipWet<WaterVertex>(tile, pointsM, cornerOf, (a, b, share, pointM) => {
    const wet = a.words[DEPTH_WORD]! > 0 ? a : b;
    const anchor = anchors?.find(item => item.table === wet.words[0])?.waves ?? waves;
    const away = sub(pointM, anchor.originM);
    const words = a.words.map((x, i) => x + share * (b.words[i]! - x));
    words.splice(0, 4, wet.words[0]!, dot(away, anchor.east), dot(away, anchor.north), 0);
    return { pointM, words };
  }, emit);
}
