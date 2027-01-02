import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clamp, dot, PI, unit } from '../../../../src/core/math/vec';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { askCrag, CRAGS, cragScene, type CragPlace } from '../../../../src/makers/land/terrain/crags/index';
import {
  chooseLens,
  classifyStand,
  crossLightAngleDeg,
  dayPartFor,
  scoreObservation,
  type LightObservation,
  type SightProfile,
  type ViewObservation,
  type WaterObservation,
} from '../../../../src/session/good-views/score';

interface CragViewJson {
  readonly id: string;
  readonly name: string;
  readonly made: { readonly site: string; readonly wet?: boolean };
  readonly fov: number;
}

const CRAG_VIEWS: readonly CragViewJson[] = JSON.parse(
  readFileSync(new URL('../../../../src/makers/land/terrain/views/crags.json', import.meta.url), 'utf8'),
);

function flatObservation(overrides?: Partial<ViewObservation>): ViewObservation {
  const sight: SightProfile = {
    groundHeightM: 120,
    eyeHeightAboveGroundM: 1.7,
    standSlopeSin: 0.01,
    minHeightM: 118,
    maxHeightM: 124,
    reliefM: 6,
    peakSlopeSin: 0.03,
    targetNormal: [0, 0, 1],
    targetDistanceM: 800,
    nearAnchorM: 40,
    farVisibleM: 1200,
    verticalSpanRad: 0.015,
    targetElevationRad: 0,
    clearanceShare: 1,
    lateralFramingShare: 0.05,
    bareRockShare: 0.05,
    incisionM: 0,
    landformCount: 0,
    landformLabels: [],
    passageCount: 0,
  };
  const light: LightObservation = {
    sun: [0, 0.1, 0.995],
    solarElevationDeg: 84,
    crossLightDeg: 10,
    targetFacingSun: 0.99,
    directPowerNmgy: 1.0,
    skyPowerNmgy: 0.25,
    warmthRatio: 1.0,
    shadowShare: 0,
    otherSunsAloft: 0,
    transmission: 0.95,
    companionAngularDeg: 0,
  };
  return { sight, water: null, light, weather: null, things: null, age: null, ...overrides };
}

interface MeasuredCrag {
  readonly sight: SightProfile;
  readonly water: WaterObservation | null;
  readonly horiz: Vec3;
  readonly defaultSun: Vec3;
  readonly defaultFovDeg: number;
}

const MEASURED_CRAGS = new Map<CragPlace, MeasuredCrag>();

function measureCragGeometry(id: CragPlace): MeasuredCrag {
  const cached = MEASURED_CRAGS.get(id);
  if (cached) return cached;
  const scene = cragScene(id);
  const view = CRAG_VIEWS.find(entry => entry.id === `crag-${id}`)!;
  const isLake = id === 'lake';
  const eye = scene.eye;
  const fwd = unit([scene.fwd[0], scene.fwd[1], scene.fwd[2]]);
  const horiz = unit([fwd[0], fwd[1], 0]);
  const right: Vec3 = [horiz[1], -horiz[0], 0];
  const defaultSun = unit([scene.sun[0], scene.sun[1], scene.sun[2]]);

  const surfaceZ = (x: number, y: number, fp: number): number => askCrag(id, c => {
    const raw = c.top(x, y, fp);
    return isLake ? Math.max(raw, 0) : raw;
  });
  const rawGroundZ = (x: number, y: number, fp: number): number => askCrag(id, c => c.ground(x, y, fp));
  const slopeNormal = (x: number, y: number, step: number): { readonly slopeSin: number; readonly normal: Vec3 } => {
    const zPx = surfaceZ(x + step, y, step);
    const zMx = surfaceZ(x - step, y, step);
    const zPy = surfaceZ(x, y + step, step);
    const zMy = surfaceZ(x, y - step, step);
    const dx = (zPx - zMx) / (2 * step);
    const dy = (zPy - zMy) / (2 * step);
    const normal = unit([-dx, -dy, 1]);
    return { slopeSin: Math.sqrt(clamp(1 - normal[2] * normal[2], 0, 1)), normal };
  };

  const standGroundM = surfaceZ(eye[0], eye[1], 0.5);
  const standSlopeSin = slopeNormal(eye[0], eye[1], 2).slopeSin;
  const distances = [8, 16, 32, 64, 120, 220, 350, 500, 700, 950, 1250, 1600, 2100];

  let minHeightM = standGroundM;
  let maxHeightM = standGroundM;
  let peakSlopeSin = standSlopeSin;
  let targetNormal: Vec3 = [0, 0, 1];
  let targetDistanceM = 300;
  let maxAngularTop = -PI / 2;
  let minAngularBot = PI / 2;
  let blocked = 0;
  let lateralHigh = 0;
  let waterHits = 0;
  let farVisibleM = 50;

  for (const d of distances) {
    const px = eye[0] + horiz[0] * d;
    const py = eye[1] + horiz[1] * d;
    const fp = clamp(d * 0.02, 1, 20);
    const z = surfaceZ(px, py, fp);
    const g = rawGroundZ(px, py, fp);
    if (isLake && g < -0.05) waterHits += 1;

    minHeightM = Math.min(minHeightM, z);
    maxHeightM = Math.max(maxHeightM, z);
    if (d >= 32) {
      const angle = Math.atan2(z - eye[2], d);
      maxAngularTop = Math.max(maxAngularTop, angle);
      minAngularBot = Math.min(minAngularBot, angle);
    }
    if (d <= 64 && z > eye[2] + 0.5) blocked += 1;

    const { slopeSin, normal } = slopeNormal(px, py, Math.max(4, fp));
    const flankOffset = d * 0.36;
    const leftZ = surfaceZ(px - right[0] * flankOffset, py - right[1] * flankOffset, fp);
    const rightZ = surfaceZ(px + right[0] * flankOffset, py + right[1] * flankOffset, fp);
    const leftSlope = slopeNormal(px - right[0] * flankOffset, py - right[1] * flankOffset, Math.max(4, fp));
    const rightSlope = slopeNormal(px + right[0] * flankOffset, py + right[1] * flankOffset, Math.max(4, fp));

    maxHeightM = Math.max(maxHeightM, leftZ, rightZ);
    minHeightM = Math.min(minHeightM, leftZ, rightZ);
    if (d >= 32) {
      maxAngularTop = Math.max(maxAngularTop, Math.atan2(leftZ - eye[2], d), Math.atan2(rightZ - eye[2], d));
    }
    if (leftZ > z + 35 && rightZ > z + 35) lateralHigh += 1;
    else if (Math.max(leftZ, rightZ) > z + 50) lateralHigh += 0.5;

    const bestLocal = [
      { slopeSin, normal, z },
      { slopeSin: leftSlope.slopeSin, normal: leftSlope.normal, z: leftZ },
      { slopeSin: rightSlope.slopeSin, normal: rightSlope.normal, z: rightZ },
    ].reduce((a, b) => (b.slopeSin > a.slopeSin ? b : a));

    if (bestLocal.slopeSin > peakSlopeSin) {
      peakSlopeSin = bestLocal.slopeSin;
      targetNormal = bestLocal.normal;
      targetDistanceM = d;
    }
    if (d > farVisibleM) farVisibleM = d;
  }

  const verticalSpanRad = Math.max(0.03, maxAngularTop - Math.max(minAngularBot, -0.14));
  const reliefM = maxHeightM - minHeightM;

  const sight: SightProfile = {
    groundHeightM: standGroundM,
    eyeHeightAboveGroundM: eye[2] - standGroundM,
    standSlopeSin,
    minHeightM,
    maxHeightM,
    reliefM,
    peakSlopeSin,
    targetNormal,
    targetDistanceM,
    nearAnchorM: 12,
    farVisibleM,
    verticalSpanRad,
    targetElevationRad: Math.asin(clamp(fwd[2], -1, 1)),
    clearanceShare: 1 - blocked / 4,
    lateralFramingShare: clamp(lateralHigh / distances.length, 0, 1),
    bareRockShare: peakSlopeSin > 0.45 ? 0.75 : 0.35,
    incisionM: id === 'valley' ? Math.max(0, maxHeightM - standGroundM) * 0.45 : 0,
    landformCount: 1,
    landformLabels: [id],
    passageCount: 0,
  };

  const water: WaterObservation | null = isLake
    ? {
        standUnderWater: rawGroundZ(eye[0], eye[1], 0.5) < -0.05,
        standNearShore: waterHits > 0,
        surfaceSeenShare: waterHits / distances.length,
        bodyKind: 'lake',
        clearnessM: 14,
        waveHeightM: 0.08,
        foamShare: 0,
        flowSpeedMS: 0,
        dischargeM3S: 0,
        iceCoverShare: 0,
        tideHeightM: 0,
      }
    : null;

  const measured: MeasuredCrag = { sight, water, horiz, defaultSun, defaultFovDeg: view.fov };
  MEASURED_CRAGS.set(id, measured);
  return measured;
}

function measureCragObservation(id: CragPlace, sunOverride?: Vec3, fovOverrideDeg?: number): ViewObservation {
  const { sight, water, horiz, defaultSun, defaultFovDeg } = measureCragGeometry(id);
  const sun = unit(sunOverride ?? defaultSun);
  const sunElDeg = Math.asin(clamp(sun[2], -1, 1)) * (180 / PI);
  const sunHoriz = unit([sun[0], sun[1], 0]);
  const crossDeg = crossLightAngleDeg(horiz, sunHoriz);
  const targetFacingSun = Math.max(0, dot(sight.targetNormal, sun));

  const light: LightObservation = {
    sun,
    solarElevationDeg: sunElDeg,
    crossLightDeg: crossDeg,
    targetFacingSun,
    directPowerNmgy: sunElDeg > 0 ? Math.sin(Math.max(0.05, sunElDeg * PI / 180)) : 0,
    skyPowerNmgy: sunElDeg > -6 ? 0.22 : 0.005,
    warmthRatio: sunElDeg > 0 && sunElDeg < 22 ? 1.5 : 1.1,
    shadowShare: 0,
    otherSunsAloft: 0,
    transmission: 0.86,
    companionAngularDeg: 0,
  };

  return {
    sight,
    water,
    light,
    weather: null,
    things: null,
    age: null,
    requestedFovYDeg: fovOverrideDeg ?? defaultFovDeg,
  };
}

describe('good-views scoring engine', () => {
  it('rejects a flat plain under overhead midday sun', () => {
    const scored = scoreObservation(flatObservation());
    expect(scored.score.liked).toBe(false);
    expect(scored.score.total).toBeLessThan(0.35);
    expect(scored.standKind).toBe('plain');
  });

  it('rejects obstructed or submerged stands', () => {
    const base = measureCragObservation('limestone');
    const buried = scoreObservation({
      ...base,
      sight: { ...base.sight, clearanceShare: 0 },
    });
    expect(buried.score.liked).toBe(false);
    expect(buried.score.total).toBe(0);

    const underwater = scoreObservation({
      ...base,
      water: {
        standUnderWater: true,
        standNearShore: true,
        surfaceSeenShare: 0.8,
        bodyKind: 'lake',
        clearnessM: 10,
        waveHeightM: 0.1,
        foamShare: 0,
        flowSpeedMS: 0,
        dischargeM3S: 0,
        iceCoverShare: 0,
        tideHeightM: 0,
      },
    });
    expect(underwater.score.liked).toBe(false);
    expect(underwater.score.total).toBe(0);
  });

  it('keeps light null when the light face is unavailable instead of fabricating a score', () => {
    const base = measureCragObservation('granite');
    const withoutLight = scoreObservation({ ...base, light: null });
    expect(withoutLight.score.light).toBeNull();
    expect(withoutLight.causes.find(c => c.factor === 'light')?.reading).toBe('not in yet');
    expect(withoutLight.score.total).toBeGreaterThan(0.5);
  });

  it('rewards rare events such as eclipse, lightning, double suns, and natural rock passages', () => {
    const base = measureCragObservation('valley');
    const baseScored = scoreObservation(base);
    const withEclipse = scoreObservation({
      ...base,
      light: { ...base.light!, shadowShare: 0.78, otherSunsAloft: 1 },
      sight: { ...base.sight, passageCount: 1 },
    });
    expect(withEclipse.events.some(e => e.kind === 'eclipse')).toBe(true);
    expect(withEclipse.events.some(e => e.kind === 'double-sun')).toBe(true);
    expect(withEclipse.events.some(e => e.kind === 'rock-passage')).toBe(true);
    expect(withEclipse.score.rare).toBeGreaterThan(baseScored.score.rare);
  }, 30_000);

  it('penalizes a badly mismatched lens relative to the chosen lens', () => {
    const base = measureCragObservation('granite');
    const autoLens = scoreObservation({ ...base, requestedFovYDeg: undefined });
    const extremeTight = scoreObservation({ ...base, requestedFovYDeg: 6 });
    expect(autoLens.lens.fitScore).toBeGreaterThan(extremeTight.lens.fitScore);
    expect(autoLens.score.depth).toBeGreaterThan(extremeTight.score.depth);
  });

  it('classifies day parts, stands, and prime lenses deterministically', () => {
    expect(dayPartFor(-12, 2)).toBe('night');
    expect(dayPartFor(-2, 5.5)).toBe('twilight');
    expect(dayPartFor(5, 6.5)).toBe('dawn');
    expect(dayPartFor(12, 18.5)).toBe('golden-hour');
    expect(dayPartFor(65, 12.2)).toBe('midday');
    expect(dayPartFor(null, null)).toBe('unknown');

    const lens = chooseLens(0.32, false);
    expect(lens.focalLengthMm).toBeGreaterThanOrEqual(28);
    expect(lens.focalLengthMm).toBeLessThanOrEqual(50);
    expect(classifyStand(flatObservation().sight, null)).toBe('plain');
  });

  it('likes all seven of the owner dramatic crag landscapes and ranks them above flat, noon, and night controls', () => {
    const flatScore = scoreObservation(flatObservation()).score.total;
    const summary: Record<string, { total: number; shape: number; depth: number; light: number | null; rare: number; stand: string }> = {};

    for (const id of CRAGS) {
      const obs = measureCragObservation(id);
      const scored = scoreObservation(obs);
      summary[id] = {
        total: scored.score.total,
        shape: scored.score.shape,
        depth: scored.score.depth,
        light: scored.score.light,
        rare: scored.score.rare,
        stand: scored.standKind,
      };
      expect(scored.score.liked, `${id} should be liked (${JSON.stringify(summary[id])})`).toBe(true);
      expect(scored.score.total, `${id} should beat flat plain`).toBeGreaterThan(flatScore + 0.3);
      expect(scored.score.shape, `${id} shape`).toBeGreaterThan(0.6);
      expect(scored.score.light ?? 0, `${id} light`).toBeGreaterThan(0.75);

      const overheadSun: Vec3 = [0.02, 0.02, 0.999];
      const noonScored = scoreObservation(measureCragObservation(id, overheadSun));
      expect(scored.score.total, `${id} raking sun beats noon`).toBeGreaterThan(noonScored.score.total);

      const nightSun: Vec3 = [0.2, 0.2, -0.95];
      const nightScored = scoreObservation(measureCragObservation(id, nightSun));
      expect(scored.score.total, `${id} daylight beats dark night`).toBeGreaterThan(nightScored.score.total);
    }

    expect(Object.keys(summary)).toHaveLength(7);
  }, 60_000);
});
