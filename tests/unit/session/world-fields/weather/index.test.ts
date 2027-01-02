import { describe, expect, it } from 'vitest';
import { direction } from '../../../../../src/core/math/geometry/cube';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { globe } from '../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { climateFromGlobe, weatherWorldFromPlanet } from '../../../../../src/kinds/land/planet/living/air/weather-climate';
import { turbulentGustAt } from '../../../../../src/makers/land/weather/sky/gusts';
import {
  buildWeatherTile,
  flashesInInterval,
  sampleWeatherTile,
  weatherAt,
  type WeatherWorld,
} from '../../../../../src/makers/land/weather';
import { filmMoment, SECOND, steps, type Moment } from '../../../../../src/universe/time/clock';
import { EARTH, earthClimate } from '../../../kinds/land/weather/worlds';
import { lonLatDir } from './dir';

const breath = () => new Promise<void>(r => setImmediate(r));

describe('world weather: closed form, clock invariance, and failures as values', () => {
  it('keeps neighbouring gusts on the same field even billions of years from the epoch', () => {
    const at = (offset: number) => turbulentGustAt(EARTH, direction(0, 1 + offset, .31), 10,
      // source: issue 288 historical visit tick, used here to exercise the full clock range.
      -377505075332948547343402805n, [8, 10, 0], 1.5, 0, 3000 * (1 + offset), 50, true);
    const a = at(-1e-9), b = at(1e-9);
    expect(Math.hypot(...a.gustMS)).toBeGreaterThan(0.01);
    expect(Math.hypot(...a.gustMS.map((v, i) => v - b.gustMS[i]!))).toBeLessThan(0.01);
    expect(a.unresolvedRmsMS).toBeCloseTo(b.unresolvedRmsMS, 6);
  });

  it('returns identical bits regardless of query order, time jump, or frame rate', () => {
    const dir = lonLatDir(22, 47);
    const moments: Moment[] = [
      steps(12 * 86400 + 3600 * 14.25),
      steps(-450 * 86400 + 3600 * 6.5),
      steps(10000 * 86400 + 3600 * 19.75),
      steps(185 * 86400 + 3600 * 12),
    ];

    const forward = moments.map(m => {
      const r = weatherAt(EARTH, earthClimate, dir, 1500, m);
      expect(r.ok).toBe(true);
      return r.ok ? r.value : null;
    });

    for (let i = moments.length - 1; i >= 0; i--) {
      const r = weatherAt(EARTH, earthClimate, dir, 1500, moments[i]!);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toEqual(forward[i]);
    }

    const start = steps(200 * 86400);
    const at30fps = filmMoment(start, 300, 1 / 30);
    const at240fps = filmMoment(start, 2400, 1 / 240);
    expect(at30fps).toBe(at240fps);
    const a = weatherAt(EARTH, earthClimate, dir, 500, at30fps);
    const b = weatherAt(EARTH, earthClimate, dir, 500, at240fps);
    expect(a).toEqual(b);
  });

  it('reports failures as typed Result errors without throwing', () => {
    const dir = lonLatDir(10, 40);
    const t = steps(50 * 86400);

    const airlessWorld: WeatherWorld = { ...EARTH, surfacePressurePa: 0 };
    const noAir = weatherAt(airlessWorld, earthClimate, dir, 10, t);
    expect(noAir.ok).toBe(false);
    if (!noAir.ok) expect(noAir.error.kind).toBe('no-atmosphere');

    const badDir = weatherAt(EARTH, earthClimate, [0, 0, 0], 10, t);
    expect(badDir.ok).toBe(false);
    if (!badDir.ok) expect(badDir.error.kind).toBe('invalid-direction');

    const badAlt = weatherAt(EARTH, earthClimate, dir, -50, t);
    expect(badAlt.ok).toBe(false);
    if (!badAlt.ok) expect(badAlt.error.kind).toBe('invalid-altitude');

    const badSpan = flashesInInterval(EARTH, dir, t, t - SECOND, 50000, () => ({
      stormIntensity: 0.5,
      flashRatePerKm2H: 2,
      stormBaseM: 1200,
      stormTopM: 12000,
      steerEastMS: 10,
      steerNorthMS: 0,
    }));
    expect(badSpan.ok).toBe(false);
    if (!badSpan.ok) expect(badSpan.error.kind).toBe('invalid-span');
  });
});

describe('world weather: climate mean agreement', () => {
  it('averages over a multi-year span to the globe climate mean for temperature, wind, moisture, clouds, and rain', async () => {
    const wetPlanet = WORLDS.wet;
    const radiusM = 6.371e6;
    const wetGlobe = globe(wetPlanet, radiusM);
    const world = weatherWorldFromPlanet(wetPlanet, radiusM, wetGlobe.seasonal.record.sky);
    const climate = climateFromGlobe(wetPlanet, wetGlobe);

    const testDirs = [
      lonLatDir(15, 42), lonLatDir(-120, 18), lonLatDir(95, -38),
      lonLatDir(0, 5), lonLatDir(60, 55), lonLatDir(-150, -52),
    ];
    const sampleCount = 600, rains: [number, number][] = [];
    const spanS = 2 * world.sky.yearS;

    for (const dir of testDirs) {
      await breath();
      const months = Array.from({ length: 96 }, (_, k) => climate.sampleAt(dir, steps((k + 0.5) / 96 * world.sky.yearS)));
      const mean = (f: (m: (typeof months)[number]) => number) => months.reduce((a, m) => a + f(m), 0) / months.length;
      const meanClimate = {
        ...months[0]!,
        seaLevelTemperatureK: mean(m => m.seaLevelTemperatureK + m.dayWaveK),
        relativeHumidity: mean(m => m.relativeHumidity),
        meanWindEastMS: mean(m => m.meanWindEastMS),
        meanWindNorthMS: mean(m => m.meanWindNorthMS),
        precipitationMYr: mean(m => m.precipitationMYr),
      };
      const expectedTempK = meanClimate.seaLevelTemperatureK - 0.0065 * (world.gravityMS2 / 9.81) * Math.max(meanClimate.elevationM, 0);

      let sumTemp = 0;
      let sumEast = 0;
      let sumNorth = 0;
      let sumRh = 0;
      let sumRainMmH = 0;
      let sumCloud = 0;

      for (let i = 0; i < sampleCount; i++) {
        const t = steps(((i + 0.5) / sampleCount) * spanS + (i * 5.37) * 3600);
        const res = weatherAt(world, climate, dir, 10, t, { includeGusts: false });
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        sumTemp += res.value.surfaceTemperatureK;
        sumEast += res.value.wind.eastMS;
        sumNorth += res.value.wind.northMS;
        sumRh += res.value.relativeHumidity;
        sumRainMmH += res.value.sky.precipitation.groundRateMmH;
        sumCloud += res.value.sky.cloudCoverTotal;
      }

      const avgTemp = sumTemp / sampleCount;
      const avgEast = sumEast / sampleCount;
      const avgNorth = sumNorth / sampleCount;
      const avgRh = sumRh / sampleCount;
      const avgCloud = sumCloud / sampleCount;
      const climateWindMag = Math.hypot(meanClimate.meanWindEastMS, meanClimate.meanWindNorthMS);
      const windErr = Math.hypot(avgEast - meanClimate.meanWindEastMS, avgNorth - meanClimate.meanWindNorthMS);

      expect(Math.abs(avgTemp - expectedTempK)).toBeLessThan(1.5);
      expect(windErr).toBeLessThan(Math.max(4.5, 0.55 * climateWindMag + 2.5));
      expect(Math.abs(avgRh - meanClimate.relativeHumidity)).toBeLessThan(0.18);
      expect(avgCloud).toBeGreaterThan(0.02);
      expect(avgCloud).toBeLessThan(0.98);
      rains.push([(sumRainMmH / sampleCount) * 8.766, meanClimate.precipitationMYr]);
    }
    const [fell, due] = rains.reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
    expect(Math.abs(fell / due - 1)).toBeLessThan(0.2);
  });
});

describe('world weather: seam-free cube faces and poles', () => {
  it('matches identically across shared cube-face edges and stays smooth over both poles', () => {
    const t = steps(95 * 86400 + 3600 * 11);
    const tileRes = buildWeatherTile(EARTH, earthClimate, { level: 'globe', cellsPerFace: 8 }, t);
    expect(tileRes.ok).toBe(true);
    if (!tileRes.ok) return;
    const tile = tileRes.value;

    for (let k = -3; k <= 3; k++) {
      const s = k / 4;
      const dA = direction(0, 1 - 1e-7, s);
      const dB = direction(2, s, 1 - 1e-7);
      const a = sampleWeatherTile(tile, EARTH, dA, 500);
      const b = sampleWeatherTile(tile, EARTH, dB, 500);
      expect(a.ok && b.ok).toBe(true);
      if (a.ok && b.ok) {
        expect(Math.abs(a.value.pressurePa - b.value.pressurePa)).toBeLessThan(0.5);
        expect(Math.abs(a.value.temperatureK - b.value.temperatureK)).toBeLessThan(0.01);
        expect(Math.hypot(
          a.value.velocityMS[0] - b.value.velocityMS[0],
          a.value.velocityMS[1] - b.value.velocityMS[1],
          a.value.velocityMS[2] - b.value.velocityMS[2],
        )).toBeLessThan(0.05);
      }
    }

    for (const poleSign of [1, -1]) {
      const poleDir: Vector3 = [0, 0, poleSign];
      const poleSample = weatherAt(EARTH, earthClimate, poleDir, 1000, t, { includeGusts: false });
      expect(poleSample.ok).toBe(true);
      if (!poleSample.ok) continue;

      const eps = 0.008;
      const ringDirs: Vector3[] = [
        [eps, 0, poleSign * Math.sqrt(1 - eps * eps)],
        [-eps, 0, poleSign * Math.sqrt(1 - eps * eps)],
        [0, eps, poleSign * Math.sqrt(1 - eps * eps)],
        [0, -eps, poleSign * Math.sqrt(1 - eps * eps)],
      ];
      for (const rd of ringDirs) {
        const s = weatherAt(EARTH, earthClimate, rd, 1000, t, { includeGusts: false });
        expect(s.ok).toBe(true);
        if (!s.ok) continue;
        expect(Number.isFinite(s.value.pressurePa)).toBe(true);
        expect(Number.isFinite(s.value.temperatureK)).toBe(true);
        expect(Math.abs(s.value.pressurePa - poleSample.value.pressurePa)).toBeLessThan(200);
        expect(Math.abs(s.value.temperatureK - poleSample.value.temperatureK)).toBeLessThan(1.5);
        const dv = Math.hypot(
          s.value.wind.velocityMS[0] - poleSample.value.wind.velocityMS[0],
          s.value.wind.velocityMS[1] - poleSample.value.wind.velocityMS[1],
          s.value.wind.velocityMS[2] - poleSample.value.wind.velocityMS[2],
        );
        expect(dv).toBeLessThan(3.0);
      }
    }
  });
});
