// The eight benchmark places in the one universe (seed 1): one shared list for
// the in-page benchmark (src/app/bench/) and the benchmark tool (src/app/measure/,
// tools/measure/). Every place was found by the engine's property search
// (Sky.search, Finder.ask, Growth.causes) and carries its real universe address
// plus a deterministic camera path. Pure data and pure measurement helpers only
// so Node tools can bundle this file without WASM or WebGPU.

import { USUAL_UNIVERSE } from '../../names/universe';
import { numberOf } from '../../names/number';
import type { StarAt, Where } from '../../names/where';
import type { Address } from '../../universe/interface';
import { SCENE_RD } from '../../core/dynamics-units';
import type { FrameTelemetry } from '../../engine/renderer';
import type { FlightFrames } from '../../core/camera';

export const BENCH_PLACE_SET_VERSION = '2026-12-26.1';

export type PlaceId = 'disc' | 'galaxy' | 'cluster' | 'merger' | 'system' | 'planet' | 'ground' | 'plants';
export type PlaceGroup = 'galaxy' | 'universe' | 'system' | 'surface';

export type PlaceView =
  | { kind: 'disc'; radiusRd: number; height: number; sweepRad: number; fov: number }
  | { kind: 'orbit'; inclDeg: number; azDeg: number; zoom: number; toInclDeg: number; toAzDeg: number; toZoom: number; cutInclDeg: number; cutAzDeg: number; cutZoom: number }
  | { kind: 'cluster'; startMpc: number; endMpc: number; lookDir: readonly [number, number, number]; fov: number }
  | { kind: 'system'; distAu: number; elevDeg: number; sweepDeg: number; fov: number }
  | { kind: 'planet'; body: string; altitudeRadii: number; sweepDeg: number; fov: number }
  | { kind: 'ground'; body: string; lat: number; lon: number; altitudeM: number; distanceM: number; pitchDownDeg: number; fov: number }
  | { kind: 'plants'; body: string; lat: number; lon: number; eyeHeightM: number; walkM: number; panDeg: number; fov: number };

export interface UniversePlace {
  id: PlaceId;
  group: PlaceGroup;
  /** Plain English label for the interface and reports. */
  label: string;
  /** Seed of the universe (USUAL_UNIVERSE = 1). */
  seed: number;
  /** Address in the one universe (`galaxy`, optional `star`, `body`, `point`). */
  where: Where & { galaxy: Address };
  /** Human-readable universe number (`UnG ...` or `UnS ...`). */
  number: string;
  /** Fixed universe clock moment (steps since epoch) so orbits and spin match every run. */
  moment: bigint;
  /** Deterministic camera framing and path parameters. */
  view: PlaceView;
  /** The property search that found this place. */
  search: { kind: 'catalogue' | 'star' | 'surface'; query: string };
  /** Parameter or observation change used by the edit-timing move. */
  edit: { params?: Record<string, unknown>; obs?: Record<string, unknown> };
}

// Galaxy addresses in seed 1 found by Sky.search (tools/objects/universe/scenes.ts).
const HOME_GALAXY: Address = { level: 10, cell: [273, 448, 247], path: [0] };
const FIELD_GALAXY: Address = { level: 10, cell: [209, 459, 220], path: [0] };
const CLUSTER_GALAXY: Address = { level: 7, cell: [35, 51, 17], path: [1] };
const MERGER_GALAXY: Address = { level: 10, cell: [203, 436, 210], path: [0] };

// Stars in HOME_GALAXY (seed 1) found by Finder.ask over HOME_GALAXY's real StarField.
// Verified bit-for-bit against FarStars.star(HOME_GALAXY, star.in) in tests/unit/bench-places.test.ts.
const SYSTEM_STAR: StarAt = {
  seed: 4592249732145359,
  at: [1.0999784469604492, 0.00020585469610523432, 0.004097516182810068],
  light: 0.4228518340096317,
  age: 4.45079,
  metals: 0.001268,
  crowd: 7,
  in: [8, 175, 0, 0, 31],
};

const GROUND_STAR: StarAt = {
  seed: 5372340235267580,
  at: [1.0988723039627075, -0.0015137131558731198, 0.0044626519083976746],
  light: 0.01944217351671847,
  age: 1.45902,
  metals: -0.0578,
  crowd: 7,
  in: [8, 175, -1, 0, 1520],
};

const PLANTS_STAR: StarAt = {
  seed: 1035877921211375,
  at: [1.0966746807098389, 0.002561250003054738, 0.005004905164241791],
  light: 2.1717749796455474,
  age: 3.99542,
  metals: -0.01639,
  crowd: 7,
  in: [8, 175, 0, 0, 37],
};

function place(spec: Omit<UniversePlace, 'seed' | 'number' | 'moment'> & { moment?: bigint }): UniversePlace {
  const num = numberOf(spec.where);
  if (!num) throw new Error(`Benchmark place '${spec.id}' has no universe address number`);
  return { ...spec, seed: USUAL_UNIVERSE, number: num, moment: spec.moment ?? 0n };
}

const DUST_EDIT = { params: { dust: 1.2 } };

export const UNIVERSE_PLACES: readonly UniversePlace[] = [
  place({
    id: 'disc',
    group: 'galaxy',
    label: 'Inside a galaxy disc',
    where: { galaxy: HOME_GALAXY },
    view: { kind: 'disc', radiusRd: 2.0 * SCENE_RD, height: 0.005, sweepRad: 0.28, fov: 50 },
    search: { kind: 'catalogue', query: 'spiral galaxy logStars [10.5, 11.1] logHost [11.9, 12.6]' },
    edit: DUST_EDIT,
  }),
  place({
    id: 'galaxy',
    group: 'galaxy',
    label: 'Outside one galaxy',
    where: { galaxy: FIELD_GALAXY },
    view: {
      kind: 'orbit',
      inclDeg: 58, azDeg: 90, zoom: 1.15,
      toInclDeg: 42, toAzDeg: 135, toZoom: 1.65,
      cutInclDeg: 88, cutAzDeg: 145, cutZoom: 1.0,
    },
    search: { kind: 'catalogue', query: 'isolated spiral galaxy logStars [10.3, 11] company [0, 0]' },
    edit: DUST_EDIT,
  }),
  place({
    id: 'cluster',
    group: 'universe',
    label: 'Galaxy cluster',
    where: { galaxy: CLUSTER_GALAXY },
    view: { kind: 'cluster', startMpc: 0.72, endMpc: 0.46, lookDir: [-0.842151921, -0.421075961, 0.336860768], fov: 60 },
    search: { kind: 'catalogue', query: 'rich cluster host logHost [14.7, 15.6] satellite false' },
    edit: DUST_EDIT,
  }),
  place({
    id: 'merger',
    group: 'universe',
    label: 'Galaxy merger',
    where: { galaxy: MERGER_GALAXY },
    view: {
      kind: 'orbit',
      inclDeg: 35, azDeg: 40, zoom: 0.9,
      toInclDeg: 52, toAzDeg: 85, toZoom: 1.25,
      cutInclDeg: 72, cutAzDeg: 160, cutZoom: 1.6,
    },
    search: { kind: 'catalogue', query: 'merging galaxy pair merging true logStars [10.3, 11.2]' },
    edit: DUST_EDIT,
  }),
  place({
    id: 'system',
    group: 'system',
    label: 'Star system',
    where: { galaxy: HOME_GALAXY, star: SYSTEM_STAR },
    view: { kind: 'system', distAu: 1.05, elevDeg: 24, sweepDeg: 28, fov: 50 },
    search: { kind: 'star', query: 'planet with moons' },
    edit: DUST_EDIT,
  }),
  place({
    id: 'planet',
    group: 'system',
    label: 'Orbit over a planet',
    where: { galaxy: HOME_GALAXY, star: SYSTEM_STAR, body: 'A4' },
    view: { kind: 'planet', body: 'A4', altitudeRadii: 1.55, sweepDeg: 26, fov: 48 },
    search: { kind: 'star', query: 'ocean world' },
    edit: DUST_EDIT,
  }),
  place({
    id: 'ground',
    group: 'surface',
    label: 'Low flight over ground',
    where: { galaxy: HOME_GALAXY, star: GROUND_STAR, body: 'A1', point: { lat: -6.8686, lon: 88.3388 } },
    view: { kind: 'ground', body: 'A1', lat: -6.8686, lon: 88.3388, altitudeM: 160, distanceM: 1200, pitchDownDeg: 10, fov: 55 },
    search: { kind: 'star', query: 'rock world' },
    edit: DUST_EDIT,
  }),
  place({
    id: 'plants',
    group: 'surface',
    label: 'Standing among plants',
    where: { galaxy: HOME_GALAXY, star: PLANTS_STAR, body: 'A1', point: { lat: 5.8935, lon: 3.2904 } },
    view: { kind: 'plants', body: 'A1', lat: 5.8935, lon: 3.2904, eyeHeightM: 1.7, walkM: 8, panDeg: 22, fov: 55 },
    search: { kind: 'surface', query: 'ocean world with o2 > 0.02, sunlit land, T 8..24 C, wet > 0.42, trees >= 20' },
    edit: DUST_EDIT,
  }),
];

export function findPlace(id: string): UniversePlace {
  const found = UNIVERSE_PLACES.find(p => p.id === id);
  if (!found) throw new Error(`Unknown benchmark place '${id}'; valid places are ${UNIVERSE_PLACES.map(p => p.id).join(', ')}`);
  return found;
}

// ---------------------------------------------------------------- shared result metrics

export interface FpsSummary {
  /** Median pictures a second (1000 / median frame interval ms). */
  median: number | null;
  /** Worst hundredth pictures a second (1000 / mean of slowest 1% frame intervals, at least 1 frame). */
  worstHundredth: number | null;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Pictures a second from positive frame durations (ms): median and the worst
 * hundredth (1% low, matching src/app/measure/frame-numbers.ts).
 */
export function fpsSummary(durationsMs: Iterable<number | null | undefined>): FpsSummary {
  const sorted = [...durationsMs]
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return { median: null, worstHundredth: null };
  const pos = 0.5 * (n - 1), lo = Math.floor(pos), hi = Math.min(lo + 1, n - 1);
  const p50 = sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
  const slowCount = Math.max(1, Math.floor(n / 100));
  let slowMean = 0;
  for (let i = 0; i < slowCount; i++) slowMean += sorted[n - 1 - i]! / slowCount;
  return {
    median: p50 > 0 ? round2(1000 / p50) : null,
    worstHundredth: slowMean > 0 ? round2(1000 / slowMean) : null,
  };
}

export interface DrawnSessionLike {
  camera: { width: number; height: number };
  renderer: {
    gpu?: { shown?: { width: number; height: number } | null };
    telemetry?: { renderScale?: number };
  };
}

/** Resolution really drawn by the engine (taking internal renderScale and gpu.shown into account). */
export function drawnResolution(
  session: DrawnSessionLike,
  canvas?: { width: number; height: number } | null,
): { width: number; height: number } {
  const shown = session.renderer.gpu?.shown;
  if (shown && shown.width > 0 && shown.height > 0) {
    return { width: shown.width, height: shown.height };
  }
  const scale = session.renderer.telemetry?.renderScale;
  if (typeof scale === 'number' && Number.isFinite(scale) && scale > 0) {
    return {
      width: Math.max(64, Math.floor(session.camera.width * scale)),
      height: Math.max(64, Math.floor(session.camera.height * scale)),
    };
  }
  if (canvas && canvas.width > 0 && canvas.height > 0) {
    return { width: canvas.width, height: canvas.height };
  }
  return { width: Math.max(64, Math.floor(session.camera.width)), height: Math.max(64, Math.floor(session.camera.height)) };
}

export interface LoadingSessionLike {
  renderer?: { flat?: { numbers: { late: number; error: string } } };
  lastTelemetry?: FrameTelemetry | null;
  universe?: { ready?: boolean; depth?: number } | null;
  flightFrames?: () => FlightFrames;
}

/** Plain-English names of engine parts that are still loading or refining. Empty when settled. */
export function stillLoading(session: LoadingSessionLike): string[] {
  const out: string[] = [];
  const tel = session.lastTelemetry;
  const flat = session.renderer?.flat;
  if (flat) {
    if (flat.numbers.error) out.push(flat.numbers.error);
    if (flat.numbers.late || tel?.held) out.push('selection');
    if (session.universe && (!session.universe.ready || Number.isFinite(session.universe.depth))) out.push('catalogue');
    return out;
  }
  if (tel?.held || tel?.preparing) out.push('shaders');
  if (tel?.dustAccumulating || tel?.waiting) out.push('dust');
  if ((tel?.hierarchy?.spawnsThisFrame ?? 0) > 0) out.push('stars');
  if (tel?.opticsPending) out.push('optics');
  if (tel?.unfinished) out.push('surface');
  if (session.flightFrames?.().solid?.some(s => s.waits)) out.push('ground');
  if (session.universe && (!session.universe.ready || (session.universe.depth !== undefined && Number.isFinite(session.universe.depth)))) {
    out.push('catalogue');
  }
  const g = globalThis as { __vtReady?: boolean; __dustFieldReady?: boolean };
  if (g.__vtReady === false || g.__dustFieldReady === false) out.push('volume');
  return out;
}
