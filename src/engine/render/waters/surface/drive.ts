import { add, dot, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { BoundedMap } from '../../../../core/memory/cache';
import { LONG_OCTAVES, NARROW_BETA, BROAD_BETA, OCTAVES, longestM, octaveBit } from '../../../../makers/land/sea/octaves';
import { clamp } from '../../../../makers/land/terrain/noise';
import { eastNorthAt } from '../../../../makers/land/waters/compass';
import { integrateSpectrumBand, spreadingBeta, type SwellTrain, type WaveShape } from '../../../../makers/land/waters/light/spectrum';
import type { WaveReading } from '../../../../makers/land/waters/sea/waves';
import { besideShare, chartOn, placeRow, turnBetween, type Row } from './chart';

// source: OURS, the swells of two storms; more than that cannot be told apart by eye, and their heights join the greatest
const SWELLS = 2;
const SWELL_ROWS = 2;
export const DRIVE_ROWS = 16 + SWELLS * (1 + SWELL_ROWS);
// source: OURS, a ten-thousandth of the slope of a sea is not seen, nor a hundredth of its height
const LEAST_SLOPE = 1e-4, LEAST_HEIGHT = 1e-2;

interface Driven { readonly broad: readonly number[]; readonly narrow: readonly number[]; readonly finer: number }
const driven = new BoundedMap<string, Driven>(4096);

// source: OURS, the slope that a wind makes of each octave, part of it running nearly together as the spreading of that length asks
function windDrives(shape: WaveShape): Driven {
  const { windSpeed10mMS, fetchM, durationHours, depthM, gravityMS2, gas, liquid, liquidDensityKgM3 } = shape.state;
  return driven.getOrMake([windSpeed10mMS, fetchM, durationHours, depthM, gravityMS2, gas.densityKgM3, liquid.id, liquidDensityKgM3].join('/'), () => {
    const broad: number[] = [], narrow: number[] = [];
    for (let i = 0; i < OCTAVES; i++) {
      const firstPerM = 2 * Math.PI / longestM(gravityMS2, i), variance = integrateSpectrumBand(shape, firstPerM, 2 * firstPerM, 8).slopeVariance;
      const together = i < LONG_OCTAVES ? clamp((spreadingBeta(shape, Math.SQRT2 * firstPerM) - BROAD_BETA) / (NARROW_BETA - BROAD_BETA), 0, 1) : 0;
      broad.push(variance * (1 - together));
      if (i < LONG_OCTAVES) narrow.push(variance * together);
    }
    const lastPerM = 2 * Math.PI / longestM(gravityMS2, OCTAVES);
    return { broad, narrow, finer: integrateSpectrumBand(shape, lastPerM, Math.max(16 * lastPerM, 8 * shape.capillaryWavenumberPerM), 24).slopeVariance };
  });
}

// source: makers/land/sea/rust/src/waves/spectrum.rs swell_b, the slope of a swell within each octave
function swellDrives({ significantHeightM, wavelengthM, spectralWidth }: SwellTrain, gravityMS2: number): number[] {
  const kPerM = 2 * Math.PI / wavelengthM, steps = 4;
  return Array.from({ length: LONG_OCTAVES }, (_, i) => {
    let variance = 0;
    for (let n = 0; n < steps; n++) {
      const k = 2 * Math.PI / longestM(gravityMS2, i) * 2 ** ((n + 0.5) / steps), off = Math.log(k / kPerM) / spectralWidth;
      variance += k * k * significantHeightM ** 2 / 16 * Math.exp(-0.5 * off * off) / (Math.sqrt(2 * Math.PI) * spectralWidth) * Math.LN2 / steps;
    }
    return variance;
  });
}

export interface Drive {
  readonly rows: readonly Row[];
  readonly axes: readonly [Vector3, Vector3];
  readonly slopeVariance: number;
  readonly longestM: number;
  readonly octaves: number;
}

const rowsOf = (values: readonly number[], count: number): Row[] =>
  Array.from({ length: count }, (_, i) => [values[4 * i] ?? 0, values[4 * i + 1] ?? 0, values[4 * i + 2] ?? 0, values[4 * i + 3] ?? 0]);

export function drive(wave: WaveReading, pointM: Vector3, radiusM: number, face: number, beside: number, levelUp?: Vector3): Drive {
  const { shape, share, directionRad } = wave.windSea, { gravityMS2 } = shape.state;
  const way = unit(pointM), [east, north] = eastNorthAt(levelUp ?? way), here = chartOn(face, pointM, radiusM);
  const other = besideShare(face, beside, way, radiusM), there = other > 0 ? chartOn(beside, pointM, radiusM) : undefined;
  const heading = (rad: number): Row => {
    const runs = add(scale(east, Math.cos(rad)), scale(north, Math.sin(rad)));
    return [dot(runs, here.along), dot(runs, here.across), wave.significantHeightM, wave.peakWavelengthM];
  };
  const wind = windDrives(shape), broad = wind.broad.map(x => x * share), narrow = wind.narrow.map(x => x * share);
  const [first, ...rest] = [...wave.swells].filter(s => s.significantHeightM > 1e-3).sort((a, b) => b.significantHeightM - a.significantHeightM);
  const kept = first ? [first, ...rest.slice(0, SWELLS - 1)] : [];
  const swells = kept.map(train => ({ train, slopes: swellDrives(train, gravityMS2) }));
  const all = [...broad, ...narrow, ...swells.flatMap(({ slopes }) => slopes)].reduce((sum, x) => sum + x, wind.finer * share);
  const heights = (slopes: readonly number[]) => slopes.map((x, i) => x * (longestM(gravityMS2, i) / (2 * Math.PI)) ** 2);
  const allHeights = [broad, narrow, ...swells.map(s => s.slopes)].flatMap(heights).reduce((sum, x) => sum + x, 0);
  const seen = (x: number, i: number) => x > LEAST_SLOPE * all || x * (longestM(gravityMS2, i) / (2 * Math.PI)) ** 2 > LEAST_HEIGHT * allHeights;
  let octaves = 0, longest = 0;
  const mark = (slopes: readonly number[], isNarrow: boolean) => slopes.forEach((x, i) => {
    if (!seen(x, i)) return;
    octaves |= octaveBit(i, isNarrow);
    longest = Math.max(longest, longestM(gravityMS2, i));
  });
  mark(broad, false);
  for (const slopes of [narrow, ...swells.map(s => s.slopes)]) mark(slopes, true);
  // source: src/makers/land/sea/rust/src/tiles.rs Sea::steady, crests draw together until the rms of their stretch is 0.17
  const stretch = Math.sqrt([...broad.slice(0, LONG_OCTAVES), ...narrow, ...swells.flatMap(({ slopes }) => slopes)].reduce((sum, x) => sum + x, 0));
  const drawn = Math.min(1, 0.17 / Math.max(stretch, 1e-4)), root = (x: number, i: number) => seen(x, i) ? Math.sqrt(x) : 0;
  const [cos, sin] = there ? turnBetween(here, there) : [1, 0];
  return { axes: [here.along, here.across], slopeVariance: all, longestM: longest, octaves, rows: [
    [...here.along, wind.finer * share], [...here.across, drawn],
    placeRow(here), here.grows, there ? placeRow(there) : [0, 0, 0, 0], there?.grows ?? [0, 0, 0, 0],
    [cos, sin, other, 8 * face + beside], heading(directionRad),
    ...rowsOf(broad.map(root), OCTAVES / 4), ...rowsOf(narrow.map(root), OCTAVES / 4),
    ...Array.from({ length: SWELLS }, (_, i): Row[] => {
      const swell = swells[i];
      if (!swell) return Array.from({ length: 1 + SWELL_ROWS }, () => [0, 0, 0, 0] as const);
      const [x, y] = heading(swell.train.directionRad);
      return [[x, y, 1 + (swell.train.sourceId ?? 0), 0], ...rowsOf(swell.slopes.map(root).slice(0, 4 * SWELL_ROWS), SWELL_ROWS)];
    }).flat(),
  ] };
}
