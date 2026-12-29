import { across, add, cross, unit } from '../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Minerals } from '../../../makers/land/minerals/gives';
import { ORE_KINDS, type PlaceMatterRecord } from '../../../makers/land/minerals';
import type { OreKind } from '../../../makers/land/minerals/soil-ores';
import type { PlateEdge } from '../../../makers/land/planet-sites/living/gives';
import type { AnswerFault } from '../../../universe/address/faces';
import { elements, type Element } from '../../../universe/elements';

type Dir = readonly [number, number, number];
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function dirFromLatLon(latDeg: number, lonDeg: number): Dir {
  const lat = latDeg * DEG_TO_RAD;
  const lon = lonDeg * DEG_TO_RAD;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

export function latLonFromDir(dir: Dir): { readonly latitudeDeg: number; readonly longitudeDeg: number } {
  const z = Math.max(-1, Math.min(1, dir[2]));
  return {
    latitudeDeg: Math.asin(z) * RAD_TO_DEG,
    longitudeDeg: Math.atan2(dir[1], dir[0]) * RAD_TO_DEG,
  };
}

const TRACE_KEYS = ['K', 'Ti', 'P', 'Th', 'U'] as const;
type TraceKey = typeof TRACE_KEYS[number];

function isElement(word: string): word is Element {
  return (elements as readonly string[]).includes(word);
}
function isTrace(word: string): word is TraceKey {
  return (TRACE_KEYS as readonly string[]).includes(word);
}
function isOreKind(word: string): word is Exclude<OreKind, 'none'> {
  return word !== 'none' && (ORE_KINDS as readonly string[]).includes(word);
}

export interface TargetMetric {
  readonly label: string;
  readonly score: (place: PlaceMatterRecord) => number;
  readonly oreGrade: (place: PlaceMatterRecord) => number;
}

export function targetMetric(raw: string): Result<TargetMetric, { readonly kind: 'usage'; readonly say: string }> {
  const trimmed = raw.trim();
  const low = trimmed.toLowerCase();
  if (!trimmed || low === 'iron' || low === 'iron-oxide') {
    const oreGrade = (p: PlaceMatterRecord) => p.ores.deposits.find(d => d.kind === 'iron-oxide')?.gradeShare ?? 0;
    return succeeded({
      label: low === 'iron-oxide' ? 'iron-oxide' : 'iron',
      score: p => (low === 'iron-oxide' ? oreGrade(p) : oreGrade(p) + 0.1 * p.elements.Fe),
      oreGrade,
    });
  }
  if (isOreKind(low)) {
    const oreGrade = (p: PlaceMatterRecord) => p.ores.deposits.find(d => d.kind === low)?.gradeShare ?? 0;
    return succeeded({ label: low, score: oreGrade, oreGrade });
  }
  const symbol = trimmed.length <= 2 ? trimmed[0]!.toUpperCase() + trimmed.slice(1).toLowerCase() : trimmed;
  if (isElement(symbol)) {
    return succeeded({ label: symbol, score: p => p.elements[symbol], oreGrade: p => p.ores.gradeShare });
  }
  if (isTrace(symbol)) {
    return succeeded({ label: symbol, score: p => p.traces[symbol], oreGrade: p => p.ores.gradeShare });
  }
  return failed({
    kind: 'usage',
    say: `Unknown target '${raw}'. Give iron, an ore kind (${ORE_KINDS.filter(k => k !== 'none').join(', ')}) or an element symbol`,
  });
}

export interface SurveyPeak {
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly direction: Dir;
  readonly elevationM?: number;
  readonly value: number;
  readonly oreGrade: number;
  readonly ironShare: number;
  readonly rock: string;
  readonly rockId: string;
  readonly plateEdge?: PlateEdge;
  readonly nearVent?: boolean;
  readonly crustAgeGyr: number;
  readonly why: string;
}

export interface WorldMineralMap {
  readonly body: string;
  readonly regime: string;
  readonly what: string;
  readonly unit: 'mass share';
  readonly cellM: number;
  readonly rows: number;
  readonly cols: number;
  readonly min: number;
  readonly mean: number;
  readonly max: number;
  readonly peak: SurveyPeak;
  readonly cells: readonly (readonly number[])[];
}

function summarizeSpot(
  dir: Dir,
  place: PlaceMatterRecord,
  metric: TargetMetric,
  elevationM?: number,
): SurveyPeak {
  const { latitudeDeg, longitudeDeg } = latLonFromDir(dir);
  return {
    latitudeDeg: Number(latitudeDeg.toFixed(4)),
    longitudeDeg: Number(longitudeDeg.toFixed(4)),
    direction: [dir[0], dir[1], dir[2]],
    ...elevationM !== undefined && { elevationM: Math.round(elevationM) },
    value: metric.label === 'iron' ? place.elements.Fe : metric.score(place),
    oreGrade: metric.oreGrade(place),
    ironShare: place.elements.Fe,
    rock: place.rock,
    rockId: place.rockId,
    ...place.formation.plateEdge !== undefined && { plateEdge: place.formation.plateEdge },
    ...place.formation.nearVent !== undefined && { nearVent: place.formation.nearVent },
    crustAgeGyr: place.formation.crustAgeGyr,
    why: place.why,
  };
}

export function mapWorld(
  world: Minerals,
  metric: TargetMetric,
  rows: number,
  cols: number,
  cellM?: number,
  heightAt?: (dir: Dir) => number,
): Result<WorldMineralMap, AnswerFault> {
  const mapCellM = cellM ?? Math.max(5e3, (2 * Math.PI * world.radiusM) / cols);
  const cells: number[][] = [];
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let bestScore = -1;
  let bestDir: Dir = [1, 0, 0];
  let bestPlace: PlaceMatterRecord | undefined;

  for (let r = 0; r < rows; r++) {
    const latDeg = 90 - ((r + 0.5) / rows) * 180;
    const row: number[] = [];
    for (let c = 0; c < cols; c++) {
      const lonDeg = -180 + ((c + 0.5) / cols) * 360;
      const dir = dirFromLatLon(latDeg, lonDeg);
      const heightM = heightAt?.(dir);
      const sampled = world.at({ direction: [dir[0], dir[1], dir[2]], cellM: mapCellM, ...heightM !== undefined && { heightM } });
      if (!sampled.ok) return sampled;
      const value = metric.label === 'iron' ? sampled.value.elements.Fe : metric.score(sampled.value);
      const score = metric.score(sampled.value);
      row.push(Number(value.toFixed(5)));
      if (value < min) min = value;
      if (value > max) max = value;
      sum += value;
      if (score > bestScore) {
        bestScore = score;
        bestDir = dir;
        bestPlace = sampled.value;
      }
    }
    cells.push(row);
  }

  return succeeded({
    body: world.bodyId,
    regime: world.profile.regime,
    what: metric.label,
    unit: 'mass share',
    cellM: mapCellM,
    rows,
    cols,
    min,
    mean: sum / (rows * cols),
    max,
    peak: summarizeSpot(bestDir, bestPlace!, metric, heightAt?.(bestDir)),
    cells,
  });
}

export interface HillScaleReading {
  readonly cellM: number;
  readonly value: number;
  readonly oreGrade: number;
  readonly ironShare: number;
}

export interface HillTransectPoint {
  readonly offsetKm: number;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly elevationM?: number;
  readonly value: number;
  readonly oreGrade: number;
  readonly rock: string;
  readonly plateEdge?: PlateEdge;
  readonly nearVent?: boolean;
}

export interface OpenHillReport {
  readonly body: string;
  readonly regime: string;
  readonly what: string;
  readonly unit: 'mass share';
  readonly hill: SurveyPeak;
  readonly scales: readonly HillScaleReading[];
  readonly transect: readonly HillTransectPoint[];
}

export function openHill(
  world: Minerals,
  metric: TargetMetric,
  heightAt?: (dir: Dir) => number,
): Result<OpenHillReport, AnswerFault> {
  const coarse = mapWorld(world, metric, 18, 36, Math.max(40e3, world.radiusM / 32), heightAt);
  if (!coarse.ok) return coarse;

  let bestDir: Dir = coarse.value.peak.direction;
  let bestScore = -1;
  const radiusM = Math.max(1e3, world.radiusM);

  const refineSteps: readonly [spanM: number, cellM: number][] = [
    [Math.min(300e3, radiusM * 0.25), 25e3],
    [Math.min(40e3, radiusM * 0.05), 3e3],
    [Math.min(6e3, radiusM * 0.01), 300],
  ];

  for (const [spanM, cellM] of refineSteps) {
    const center = bestDir;
    const east = across([center[0], center[1], center[2]]);
    const north = cross([center[0], center[1], center[2]], east);
    const halfRad = spanM / radiusM;
    for (let j = -3; j <= 3; j++) {
      for (let i = -3; i <= 3; i++) {
        const candidate = unit(add(add([center[0], center[1], center[2]], east, (i / 3) * halfRad), north, (j / 3) * halfRad));
        const heightM = heightAt?.(candidate);
        const sampled = world.at({ direction: candidate, cellM, ...heightM !== undefined && { heightM } });
        if (!sampled.ok) return sampled;
        const score = metric.score(sampled.value);
        if (score > bestScore) {
          bestScore = score;
          bestDir = candidate;
        }
      }
    }
  }

  const hillHeightM = heightAt?.(bestDir);
  const finest = world.at({ direction: [bestDir[0], bestDir[1], bestDir[2]], cellM: 300, ...hillHeightM !== undefined && { heightM: hillHeightM } });
  if (!finest.ok) return finest;

  const scales: HillScaleReading[] = [];
  for (const cellM of [200e3, 25e3, 3e3, 300]) {
    const sampled = world.at({ direction: [bestDir[0], bestDir[1], bestDir[2]], cellM, ...hillHeightM !== undefined && { heightM: hillHeightM } });
    if (!sampled.ok) return sampled;
    scales.push({
      cellM,
      value: metric.label === 'iron' ? sampled.value.elements.Fe : metric.score(sampled.value),
      oreGrade: metric.oreGrade(sampled.value),
      ironShare: sampled.value.elements.Fe,
    });
  }

  const east = across([bestDir[0], bestDir[1], bestDir[2]]);
  const stepKm = Math.min(3, Math.max(0.2, (radiusM / 1e3) * 0.002));
  const transect: HillTransectPoint[] = [];
  for (let k = -4; k <= 4; k++) {
    const offsetKm = k * stepKm;
    const at = unit(add([bestDir[0], bestDir[1], bestDir[2]], east, (offsetKm * 1e3) / radiusM));
    const heightM = heightAt?.(at);
    const sampled = world.at({ direction: at, cellM: 500, ...heightM !== undefined && { heightM } });
    if (!sampled.ok) return sampled;
    const { latitudeDeg, longitudeDeg } = latLonFromDir(at);
    transect.push({
      offsetKm: Number(offsetKm.toFixed(2)),
      latitudeDeg: Number(latitudeDeg.toFixed(4)),
      longitudeDeg: Number(longitudeDeg.toFixed(4)),
      ...heightM !== undefined && { elevationM: Math.round(heightM) },
      value: metric.label === 'iron' ? sampled.value.elements.Fe : metric.score(sampled.value),
      oreGrade: metric.oreGrade(sampled.value),
      rock: sampled.value.rock,
      ...sampled.value.formation.plateEdge !== undefined && { plateEdge: sampled.value.formation.plateEdge },
      ...sampled.value.formation.nearVent !== undefined && { nearVent: sampled.value.formation.nearVent },
    });
  }

  return succeeded({
    body: world.bodyId,
    regime: world.profile.regime,
    what: metric.label,
    unit: 'mass share',
    hill: summarizeSpot(bestDir, finest.value, metric, hillHeightM),
    scales,
    transect,
  });
}
