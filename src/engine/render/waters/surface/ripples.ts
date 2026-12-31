import { attempt, succeeded } from '../../../../core/result';
import { direction, faceOf } from '../../../../core/math/geometry/cube';
import { log2, two } from '../../../../core/math/det';
import { dot, len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import { rippleTiles, type RippleTiles } from '../../../../makers/land/sea/ripples';
import { hash4 } from '../../../../makers/land/terrain/noise';
import { eastNorthAt } from '../../../../makers/land/waters/compass';
import type { Waters } from '../../../../makers/land/waters/gives';
import { integrateSpectrumBand } from '../../../../makers/land/waters/light/spectrum';
import type { WaveReading } from '../../../../makers/land/waters/sea/waves';
import type { AnswerFault, Answer } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';

type Row = readonly [number, number, number, number];
export const RIPPLE_ROWS = 2;

// source: OURS, so far does one flat chart carry the short waves; a single number still tells a quarter of a millimetre there
const CHART_M = 2000;
// source: OURS, whole numbers that a single number holds
const NAMES = 2 ** 23;

export const shortWaves = (gravityMS2: number, at: Moment): Answer<RippleTiles> =>
  attempt(() => rippleTiles(gravityMS2, at), (why): AnswerFault => ({ kind: 'not-loaded', face: 'waters', why: String(why) }));

function chartOf(way: Vector3, radiusM: number) {
  const { face, u, v } = faceOf(way), side = two(Math.max(0, Math.round(log2(radiusM / CHART_M))));
  const i = Math.min(side - 1, Math.floor((u + 1) / 2 * side)), j = Math.min(side - 1, Math.floor((v + 1) / 2 * side));
  return { middle: direction(face, (2 * i + 1) / side - 1, (2 * j + 1) / side - 1), name: 1 + hash4(face, i, j, side) % NAMES };
}

// source: OURS, where a corner lies on the chart round it, the way of the wind there, the chart's name, and how strongly this corner's wind sea drives each band, then how far its waves lean
export function rippleRows(water: Waters, wave: WaveReading, originM: Vector3, tiles: RippleTiles, cellM: number, choppy: number): Answer<readonly Row[]> {
  const radiusM = len(originM), { middle, name } = chartOf(unit(originM), radiusM);
  const there = water.at({ direction: middle, cellM });
  if (!there.ok) return there;
  const [windEastMS, windNorthMS] = there.value.wave.windMS, [east, north] = eastNorthAt(middle), away = sub(originM, scale(middle, radiusM));
  const { shape, share } = wave.windSea;
  const strengths = tiles.bands.map(band => Math.sqrt(share * integrateSpectrumBand(shape, band.firstPerM, band.lastPerM).slopeVariance / band.slopeVariance));
  return succeeded([
    [dot(away, east), dot(away, north), Math.atan2(windNorthMS, windEastMS), name],
    [strengths[0]!, strengths[1]!, strengths[2]!, choppy],
  ]);
}
