import { broken } from '../../../../core/result';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Moment } from '../../../../universe/time/clock';
import { cutThroughSea, type SeaCut } from '../../../../makers/land/waters/debug/cut';
import type { DepthZone } from '../../../../makers/land/waters/depth';
import { EARTH_HEAT_WM2, openWaters, type WatersFace, type WatersWorld } from '../../../../makers/land/waters/face';
import { chooseWorldLiquid } from '../../../../makers/land/waters/liquids';
import { sayWatersFault } from '../../../../makers/land/waters/verb';
import { watersWorldOf } from '../living/sea/waters-of';
import { addMaps, type Known, type WorldMap } from './record';
import { round } from './worlds';

const FLOW_DEPTHS_M = [0, 50, 250, 1000, 2500] as const;
const FLOW_DEPTH_NAMES = ['Surface', '50 m', '250 m', '1,000 m', '2,500 m'] as const;

const ZONE_ORDER: readonly DepthZone[] = [
  'dry',
  'ground-water',
  'river',
  'lake',
  'tide-pool',
  'under-ice',
  'littoral',
  'epipelagic',
  'mesopelagic',
  'bathypelagic',
  'abyssopelagic',
  'hadal',
  'brine-pool',
  'hydrothermal-vent',
];

const ZONE_LABELS: readonly string[] = [
  'Dry land',
  'Ground water',
  'River',
  'Lake',
  'Tide pool',
  'Under ice',
  'Shore shallows',
  'Sunlit sea',
  'Twilight sea',
  'Midnight sea',
  'Abyssal plain',
  'Deep trench',
  'Brine hollow',
  'Crust vent',
];

const ZONE_COLOURS: readonly (readonly [number, number, number])[] = [
  [0.62, 0.56, 0.44],
  [0.44, 0.64, 0.52],
  [0.24, 0.72, 0.88],
  [0.18, 0.58, 0.84],
  [0.36, 0.82, 0.76],
  [0.86, 0.92, 0.97],
  [0.28, 0.76, 0.68],
  [0.12, 0.52, 0.79],
  [0.08, 0.34, 0.62],
  [0.06, 0.21, 0.44],
  [0.04, 0.13, 0.29],
  [0.02, 0.07, 0.18],
  [0.52, 0.32, 0.68],
  [0.89, 0.38, 0.14],
];

export function watersWorldFromKnown(w: Known): WatersWorld | null {
  const p = w.planet, g = w.globe;
  if (!p || p.giant || !g) return null;
  const world = watersWorldOf({ planet: p, globe: g, radiusM: w.radiusM, heights: w.ground?.heights });
  const liquid = chooseWorldLiquid({
    warmthK: p.warmth,
    localWarmthK: p.warmth,
    pressurePa: p.pressure,
    waterShare: p.water,
    saltGKg: p.solution?.saltGKg ?? 34.8,
    gases: p.gases,
    hazeKind: p.hazeKind,
    geothermalHeatWm2: world.crustHeatWm2 ?? EARTH_HEAT_WM2,
  });
  if (!liquid) return null;
  const sunFlux = w.suns?.now.reduce((sum, s) => sum + s.flux, 0);
  return { ...world, starFluxWm2: sunFlux && sunFlux > 0 ? sunFlux : undefined };
}

function openKnownFace(w: Known): WatersFace | null {
  const world = watersWorldFromKnown(w);
  if (!world) return null;
  const opened = openWaters(world);
  if (!opened.ok) {
    broken('watersWorldFromKnown produced invalid world: ' + sayWatersFault(opened.error));
  }
  return opened.value;
}

export function cutKnownSea(
  w: Known,
  from: Vector3,
  to: Vector3,
  at: Moment = 0n,
  columns = 48,
  rows = 24,
): SeaCut | null {
  const face = openKnownFace(w);
  if (!face) return null;
  const res = cutThroughSea(face, from, to, at, columns, rows);
  if (!res.ok) {
    broken('cutKnownSea query fault: ' + sayWatersFault(res.error));
  }
  return res.value;
}

export function waterMaps(w: Known): WorldMap[] {
  if (!w.globe) return [];
  const face = openKnownFace(w);
  if (!face) return [];

  const atMoment: Moment = 0n;
  const mapFootprintM = Math.max(500, w.radiusM / 400);
  const readSurface = (d: Vector3, subDepthM = 0) => {
    const res = face.at({ dir: d, footprintM: mapFootprintM, subSurfaceDepthM: subDepthM }, atMoment);
    if (!res.ok) return null;
    return res.value;
  };

  let maxLevelAbs = 0.5;
  let maxFlow = 0.2;
  let maxWave = 0.5;
  let maxTideAbs = 0;
  let maxIce = 0;
  let hasLand = false;

  const probeCount = 96;
  for (let i = 0; i < probeCount; i++) {
    const z = 1 - (2 * i + 1) / probeCount;
    const lon = i * 2.399963229728653;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const sample = readSurface([r * Math.cos(lon), r * Math.sin(lon), z]);
    if (!sample) continue;
    if (sample.surfacePresent) {
      maxLevelAbs = Math.max(maxLevelAbs, Math.abs(sample.surfaceLevelM));
      maxFlow = Math.max(maxFlow, sample.flowSpeedMS);
      maxWave = Math.max(maxWave, sample.wave.significantHeightM);
      maxTideAbs = Math.max(maxTideAbs, Math.abs(sample.level.tide.heightM), 0.5 * sample.level.tide.equilibriumRangeM);
      maxIce = Math.max(maxIce, sample.iceThicknessM);
    } else {
      hasLand = true;
    }
  }

  const out: WorldMap[] = [
    {
      id: 'water-level',
      group: 'Water',
      name: 'Water level',
      unit: 'm',
      scale: { of: 'signed', most: Math.max(0.5, round(maxLevelAbs)) },
      read: d => {
        const s = readSurface(d);
        return s && s.surfacePresent ? s.surfaceLevelM : NaN;
      },
    },
    {
      id: 'sea-flow',
      group: 'Water',
      name: 'Sea currents',
      unit: 'm/s',
      scale: { of: 'amount', low: 0, high: Math.max(0.1, round(maxFlow)), ramp: 'sea' },
      along: { of: 'depth', names: FLOW_DEPTH_NAMES, first: 0 },
      read: (d, depthIdx = 0) => {
        const subM = FLOW_DEPTHS_M[depthIdx] ?? 0;
        const s = readSurface(d, subM);
        return s && s.surfacePresent && s.depthM >= Math.max(0.1, subM) ? s.flowSpeedMS : NaN;
      },
      way: (d, depthIdx = 0) => {
        const subM = FLOW_DEPTHS_M[depthIdx] ?? 0;
        const s = readSurface(d, subM);
        return s && s.surfacePresent && s.depthM >= Math.max(0.1, subM)
          ? [s.flowEastMS, s.flowNorthMS]
          : [0, 0];
      },
    },
    {
      id: 'waves',
      group: 'Water',
      name: 'Waves',
      unit: 'm',
      scale: { of: 'amount', low: 0, high: Math.max(0.5, round(maxWave)), ramp: 'sea' },
      read: d => {
        const s = readSurface(d);
        return s && s.surfacePresent ? s.wave.significantHeightM : NaN;
      },
      way: d => {
        const s = readSurface(d);
        if (!s || !s.surfacePresent) return [0, 0];
        return [
          s.wave.directionEast * s.wave.significantHeightM,
          s.wave.directionNorth * s.wave.significantHeightM,
        ];
      },
    },
  ];

  if (maxTideAbs > 1e-3) {
    out.push({
      id: 'tides',
      group: 'Water',
      name: 'Tides',
      unit: 'm',
      scale: { of: 'signed', most: Math.max(0.1, round(maxTideAbs)) },
      read: d => {
        const s = readSurface(d);
        return s && s.surfacePresent ? s.level.tide.heightM : NaN;
      },
    });
  }

  if (maxIce > 0.01) {
    out.push({
      id: 'sea-ice',
      group: 'Water',
      name: 'Sea ice',
      unit: 'm',
      scale: { of: 'amount', low: 0, high: Math.max(0.5, round(maxIce)), ramp: 'grey' },
      read: d => {
        const s = readSurface(d);
        return s && s.surfacePresent && s.iceThicknessM > 1e-3 ? s.iceThicknessM : NaN;
      },
    });
  }

  if (hasLand && face.world.waterShare > 0) {
    out.push({
      id: 'ground-water',
      group: 'Water',
      name: 'Ground water',
      unit: 'm',
      scale: { of: 'amount', low: 0, high: 65, ramp: 'sea' },
      read: d => {
        const s = readSurface(d);
        return s && !s.surfacePresent ? Math.max(0, s.bedHeightM - s.waterTableM) : NaN;
      },
    });
  }

  out.push({
    id: 'sea-zones',
    group: 'Water',
    name: 'Zones of the deep',
    unit: '',
    scale: { of: 'kinds', names: ZONE_LABELS, colours: ZONE_COLOURS },
    read: d => {
      const s = readSurface(d);
      if (!s) return NaN;
      const idx = ZONE_ORDER.indexOf(s.column.zone);
      return idx >= 0 ? idx : 0;
    },
  });

  return out;
}

addMaps(waterMaps);
