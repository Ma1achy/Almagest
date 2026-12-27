import { gasAt } from '../../src/kinds/planet/giants/profile';
import { describe, expect, it } from 'vitest';
import { direction } from '../../src/core/cube';
import type { V3 } from '../../src/core/sunlight';
import { globe } from '../../src/kinds/planet/living/globe';
import { WORLDS } from '../../src/kinds/planet/living/record';
import { climateFromGlobe, weatherWorldFromPlanet } from '../../src/kinds/planet/living/weather-climate';
import {
  activeStormsAt,
  buildWeatherTile,
  CLOUD_KIND_CATALOGUE,
  explainWeatherAt,
  flashesInInterval,
  flashLightAt,
  sampleWeatherTile,
  stormTrack,
  thunderTiming,
  weatherAt,
  windAt,
  windForClouds,
  windForParticles,
  windForPlants,
  windForSand,
  windForWaves,
  type ClimateMean,
  type WeatherWorld,
} from '../../src/makers/weather';
import { fieldAnswer, fieldOf, readField } from '../../src/search/fields';
import { fieldSite } from '../../src/search/field-site';
import { filmMoment, SECOND, steps, type Moment } from '../../src/universe/clock';
import { EARTH, JUPITER, MARS, TITAN, earthClimate, marsClimate, noGround } from './weather-worlds';
import { catalogueSample } from './field-catalogue';


function lonLatDir(lonDeg: number, latDeg: number): V3 {
  const lon = (lonDeg * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

const breath = () => new Promise<void>(r => setImmediate(r));

describe('world weather: closed form, clock invariance, and failures as values', () => {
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

    const testDirs = [lonLatDir(15, 42), lonLatDir(-120, 18), lonLatDir(95, -38), lonLatDir(0, 5), lonLatDir(60, 55), lonLatDir(-150, -52)];
    const sampleCount = 600, rains: [number, number][] = [];
    const spanS = 2 * world.sky.yearS;

    for (const dir of testDirs) {
      await breath();
      const months = Array.from({ length: 96 }, (_, k) => climate.sampleAt(dir, steps((k + 0.5) / 96 * world.sky.yearS)));
      const mean = (f: (m: (typeof months)[number]) => number) => months.reduce((a, m) => a + f(m), 0) / months.length;
      const meanClimate = { ...months[0]!, seaLevelTemperatureK: mean(m => m.seaLevelTemperatureK + m.dayWaveK), relativeHumidity: mean(m => m.relativeHumidity),
        meanWindEastMS: mean(m => m.meanWindEastMS), meanWindNorthMS: mean(m => m.meanWindNorthMS), precipitationMYr: mean(m => m.precipitationMYr) };
      const expectedTempK = meanClimate.seaLevelTemperatureK - 0.0065 * (world.gravityMS2 / 9.81) * Math.max(meanClimate.elevationM, 0);

      let sumTemp = 0;
      let sumEast = 0;
      let sumNorth = 0;
      let sumRh = 0;
      let sumRainMmH = 0;
      let sumCloud = 0;

      for (let i = 0; i < sampleCount; i++) {
        // Prime-stride hour offset samples all phases of day and year evenly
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
  }, 240000);
});

describe('world weather: seam-free cube faces and poles', () => {
  it('matches identically across shared cube-face edges and stays smooth over both poles', () => {
    const t = steps(95 * 86400 + 3600 * 11);
    const tileRes = buildWeatherTile(EARTH, earthClimate, { level: 'globe', cellsPerFace: 8 }, t);
    expect(tileRes.ok).toBe(true);
    if (!tileRes.ok) return;
    const tile = tileRes.value;

    // Shared edge between face 0 (+x) at u=+1 and face 2 (+y) at v=+1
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

    // Continuity right across North Pole and South Pole in 3D velocity, pressure, temperature
    for (const poleSign of [1, -1]) {
      const poleDir: V3 = [0, 0, poleSign];
      const poleSample = weatherAt(EARTH, earthClimate, poleDir, 1000, t, { includeGusts: false });
      expect(poleSample.ok).toBe(true);
      if (!poleSample.ok) continue;

      const eps = 0.008;
      const ringDirs: V3[] = [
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

describe('world weather: front followed for a week', () => {
  it('tracks a coherent extratropical low and its front downwind across seven days', () => {
    const startMoment = steps(140 * 86400);
    const activeRes = activeStormsAt(EARTH, earthClimate, startMoment);
    expect(activeRes.ok).toBe(true);
    if (!activeRes.ok) return;

    const youngLow = activeRes.value
      .filter(s => s.kind === 'extratropical-low')
      .sort((a, b) => a.ageShare - b.ageShare)[0];
    expect(youngLow).toBeDefined();
    if (!youngLow) return;

    const trackStart = youngLow.birthMoment + steps(3600 * 6);
    const trackEnd = youngLow.deathMoment - steps(3600 * 6);
    const durationDays = Number(trackEnd - trackStart) / Number(SECOND * 86400n);
    expect(durationDays).toBeGreaterThan(6);

    const trackRes = stormTrack(EARTH, earthClimate, youngLow.id, trackStart, trackEnd, 25);
    expect(trackRes.ok).toBe(true);
    if (!trackRes.ok) return;
    const track = trackRes.value;
    expect(track.length).toBe(25);

    let totalDistanceM = 0;
    let sawStrongFront = false;
    let sawPressureDip = false;
    for (let i = 0; i < track.length; i++) {
      const pt = track[i]!;
      if (i > 0) {
        const prev = track[i - 1]!;
        const chord = Math.hypot(
          pt.centerDir[0] - prev.centerDir[0],
          pt.centerDir[1] - prev.centerDir[1],
          pt.centerDir[2] - prev.centerDir[2],
        );
        const stepM = 2 * EARTH.radiusM * Math.asin(Math.min(1, 0.5 * chord));
        expect(stepM).toBeGreaterThan(50000);
        expect(stepM).toBeLessThan(700000);
        totalDistanceM += stepM;
      }

      const atCenter = weatherAt(EARTH, earthClimate, pt.centerDir, 10, pt.moment, { includeGusts: false });
      expect(atCenter.ok).toBe(true);
      if (atCenter.ok && atCenter.value.pressureAnomalyPa < -200) sawPressureDip = true;

      const lat = Math.asin(pt.centerDir[2]) * 180 / Math.PI, lon = Math.atan2(pt.centerDir[1], pt.centerDir[0]) * 180 / Math.PI;
      for (let q = 0; q < 16; q++) {
        const round = lonLatDir(lon + 6 * Math.cos(q * Math.PI / 8), lat + 4 * Math.sin(q * Math.PI / 8));
        const near = weatherAt(EARTH, earthClimate, round, 10, pt.moment, { includeGusts: false });
        if (near.ok && near.value.frontalLift > 0.1) sawStrongFront = true;
      }
    }

    expect(totalDistanceM).toBeGreaterThan(2500000);
    expect(sawPressureDip).toBe(true);
    expect(sawStrongFront).toBe(true);
  });
});

describe('world weather: one unified wind, terrain, clouds, lightning, dust, and giants', () => {
  it('feeds clouds, waves, sand, plants, and particles from one wind sample and responds to terrain', () => {
    const dir = lonLatDir(12, 46);
    const t = steps(172 * 86400 + 3600 * 14);
    const baseSample = earthClimate.sampleAt(dir, t);
    const windwardClimate: ClimateMean = {
      sampleAt: () => ({ ...baseSample, elevationM: 900, seaShare: 0, upwindSlope: 0.45, ridgeHeightM: 2100, leeDistanceM: -6000 }),
    };
    const leeClimate: ClimateMean = {
      sampleAt: () => ({ ...baseSample, elevationM: 900, seaShare: 0, upwindSlope: -0.45, ridgeHeightM: 2100, leeDistanceM: 18000 }),
    };

    const wLow = windAt(EARTH, windwardClimate, dir, 10, t);
    const wHigh = windAt(EARTH, windwardClimate, dir, 9000, t);
    const wLee = windAt(EARTH, leeClimate, dir, 10, t);
    expect(wLow.ok && wHigh.ok && wLee.ok).toBe(true);
    if (!wLow.ok || !wHigh.ok || !wLee.ok) return;

    expect(wLow.value.upMS).toBeGreaterThan(0);
    expect(wLee.value.upMS).toBeLessThan(0);
    expect(wHigh.value.speedMS).not.toBeCloseTo(wLow.value.speedMS, 1);

    const cloudWind = windForClouds(wHigh.value);
    const waveWind = windForWaves(wLow.value);
    const sandWind = windForSand(wLow.value, EARTH, 1.22);
    const plantWind = windForPlants(wLow.value, EARTH.seed, [4, 2, 0], 12, 0.45, 0.12, t);
    const particleWind = windForParticles(wLow.value);

    expect(cloudWind.eastMS).toBe(wHigh.value.eastMS);
    expect(waveWind.frictionSpeedMS).toBe(wLow.value.frictionSpeedMS);
    expect(sandWind.thresholdFrictionSpeedMS).toBeGreaterThan(0.1);
    expect(Math.hypot(...plantWind.feltMS)).toBeGreaterThan(0);
    expect(particleWind.velocityMS).toEqual(wLow.value.velocityMS);

    const windwardSky = weatherAt(EARTH, windwardClimate, dir, 10, t, { includeGusts: false });
    const leeSky = weatherAt(EARTH, leeClimate, dir, 10, t, { includeGusts: false });
    expect(windwardSky.ok && leeSky.ok).toBe(true);
    if (windwardSky.ok && leeSky.ok) {
      expect(windwardSky.value.sky.cloudCoverLow).toBeGreaterThan(leeSky.value.sky.cloudCoverLow);
    }
  });

  it('produces diverse cloud kinds by cause, partition-invariant lightning, Martian dust storms, and giant bands/spots', () => {
    expect(CLOUD_KIND_CATALOGUE.length).toBeGreaterThanOrEqual(40);
    const seenKinds = new Set<string>();
    for (let day = 5; day < 360; day += 17) {
      for (const lat of [-52, -20, 4, 28, 48, 66]) {
        const dir = lonLatDir((day * 23) % 360 - 180, lat);
        const r = weatherAt(EARTH, earthClimate, dir, 10, steps(day * 86400 + ((day * 5) % 24) * 3600), { includeGusts: false });
        if (r.ok) {
          seenKinds.add(r.value.sky.dominantCloudKind);
          for (const sheet of r.value.sky.sheets) seenKinds.add(sheet.kindName);
        }
      }
    }
    expect(seenKinds.size).toBeGreaterThanOrEqual(6);

    // Lightning partition invariance & thunder acoustics on Earth and Titan
    const stormDir = lonLatDir(262, 37);
    const t0 = steps(175 * 86400 + 18 * 3600);
    const tMid = t0 + steps(53.37);
    const t1 = t0 + steps(120);
    const ctx = () => ({
      stormIntensity: 0.75,
      flashRatePerKm2H: 8,
      stormBaseM: 1400,
      stormTopM: 13000,
      steerEastMS: 12,
      steerNorthMS: 3,
    });
    const whole = flashesInInterval(EARTH, stormDir, t0, t1, 50000, ctx);
    const partA = flashesInInterval(EARTH, stormDir, t0, tMid, 50000, ctx);
    const partB = flashesInInterval(EARTH, stormDir, tMid, t1, 50000, ctx);
    expect(whole.ok && partA.ok && partB.ok).toBe(true);
    if (whole.ok && partA.ok && partB.ok) {
      expect(whole.value.length).toBeGreaterThan(0);
      expect([...partA.value, ...partB.value]).toEqual(whole.value);
      const first = whole.value[0]!;
      expect(flashLightAt(first, first.moment)).toBeGreaterThan(0);
      const earthThunder = thunderTiming(EARTH, { ...first, offsetEastM: 3000, offsetNorthM: 4000, cloudToGround: true }, 293.15);
      const titanThunder = thunderTiming(TITAN, { ...first, offsetEastM: 3000, offsetNorthM: 4000, cloudToGround: true }, 94);
      expect(earthThunder).not.toBeNull();
      expect(titanThunder).not.toBeNull();
      expect(earthThunder!.arrivalDelayS).toBeCloseTo(5000 / 343.3, 0);
      expect(titanThunder!.arrivalDelayS).toBeGreaterThan(earthThunder!.arrivalDelayS * 1.4);
    }

    // Martian dust storms
    const marsStorms = activeStormsAt(MARS, marsClimate, steps(90 * 86400));
    expect(marsStorms.ok).toBe(true);
    if (marsStorms.ok) {
      const dustStorm = marsStorms.value.find(s => s.kind === 'dust-storm');
      expect(dustStorm).toBeDefined();
      if (dustStorm) {
        const inside = weatherAt(MARS, marsClimate, dustStorm.centerDir, 10, steps(90 * 86400), { includeGusts: false });
        expect(inside.ok).toBe(true);
        if (inside.ok) expect(inside.value.sky.dust.opticalDepth).toBeGreaterThan(0.25);
      }
    }

    // Banded giant jets & drifting spots
    const jupStorms0 = activeStormsAt(JUPITER, noGround, steps(0));
    const jupStorms10 = activeStormsAt(JUPITER, noGround, steps(10 * 86400));
    expect(jupStorms0.ok && jupStorms10.ok).toBe(true);
    if (jupStorms0.ok && jupStorms10.ok) {
      expect(jupStorms0.value.length).toBeGreaterThanOrEqual(4);
      const spot0 = jupStorms0.value[0]!;
      const spot10 = jupStorms10.value[0]!;
      expect(spot0.name).toBe(spot10.name);
      const moved = Math.hypot(
        spot0.centerDir[0] - spot10.centerDir[0],
        spot0.centerDir[1] - spot10.centerDir[1],
        spot0.centerDir[2] - spot10.centerDir[2],
      );
      expect(moved).toBeGreaterThan(0.01);
      const eq = weatherAt(JUPITER, noGround, lonLatDir(0, 0), 5000, steps(5 * 86400));
      expect(eq.ok).toBe(true);
      if (eq.ok) expect(Math.abs(eq.value.wind.eastMS)).toBeGreaterThan(40);
    }
  });

  it('blows over a giant what its catalogue says of it, with waves and storms on top', () => {
    const planet = { ...WORLDS.giant, like: 'jupiter' as const, seed: JUPITER.seed, gravity: JUPITER.gravityMS2, warmth: JUPITER.meanTemperatureK };
    for (const latDeg of [-45, -15, 0, 23.7, 50]) {
      let east = 0, kelvin = 0;
      const n = 48;
      for (let i = 0; i < n; i++) {
        const d = lonLatDir(i * 360 / n, latDeg), now = weatherAt(JUPITER, noGround, d, 0, steps(i * 3 * 86400), { includeGusts: false }), told = gasAt(planet, d);
        expect(now.ok).toBe(true);
        if (now.ok) { east += (now.value.wind.eastMS - told.windEastMS) / n; kelvin += (now.value.temperatureK - told.warmthK) / n; }
      }
      expect(Math.abs(east), `east at ${latDeg}`).toBeLessThan(12);
      expect(Math.abs(kelvin), `warmth at ${latDeg}`).toBeLessThan(1);
    }
  });
});

describe('world weather: multi-level tiles (globe, region, place), far-near agreement, and < 10 us query', () => {
  it('agrees across globe, region, and place levels and queries under 10 microseconds per point', () => {
    const t = steps(210 * 86400 + 3600 * 15);
    const globeTile = buildWeatherTile(EARTH, earthClimate, { level: 'globe', cellsPerFace: 12 }, t);
    const regionTile = buildWeatherTile(EARTH, earthClimate, { level: 'region', face: 0, lodLevel: 2, tileX: 2, tileY: 2, cellsPerSide: 8 }, t);
    const placeTile = buildWeatherTile(EARTH, earthClimate, { level: 'place', face: 0, lodLevel: 6, tileX: 40, tileY: 40, cellsPerSide: 8 }, t);

    expect(globeTile.ok && regionTile.ok && placeTile.ok).toBe(true);
    if (!globeTile.ok || !regionTile.ok || !placeTile.ok) return;

    // Far sum equals near: average over region tile matches globe tile over the same footprint
    let sumGlobeT = 0;
    let sumRegionT = 0;
    let sumGlobeP = 0;
    let sumRegionP = 0;
    const gridN = 5;
    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) {
        const u = regionTile.value.uMin + ((regionTile.value.uMax - regionTile.value.uMin) * (i + 0.5)) / gridN;
        const v = regionTile.value.vMin + ((regionTile.value.vMax - regionTile.value.vMin) * (j + 0.5)) / gridN;
        const d = direction(0, u, v);
        const gS = sampleWeatherTile(globeTile.value, EARTH, d, 500);
        const rS = sampleWeatherTile(regionTile.value, EARTH, d, 500);
        expect(gS.ok && rS.ok).toBe(true);
        if (gS.ok && rS.ok) {
          sumGlobeT += gS.value.temperatureK;
          sumRegionT += rS.value.temperatureK;
          sumGlobeP += gS.value.pressurePa;
          sumRegionP += rS.value.pressurePa;
        }
      }
    }
    const count = gridN * gridN;
    expect(Math.abs(sumGlobeT / count - sumRegionT / count)).toBeLessThan(1.5);
    expect(Math.abs(sumGlobeP / count - sumRegionP / count)).toBeLessThan(350);

    // Performance check: < 10 microseconds per point after tile is built
    const probeDirs: V3[] = [];
    for (let k = 0; k < 64; k++) {
      const u = placeTile.value.uMin + ((placeTile.value.uMax - placeTile.value.uMin) * ((k % 8) + 0.5)) / 8;
      const v = placeTile.value.vMin + ((placeTile.value.vMax - placeTile.value.vMin) * (Math.floor(k / 8) + 0.5)) / 8;
      probeDirs.push(direction(0, u, v));
    }

    for (let w = 0; w < 200; w++) {
      sampleWeatherTile(placeTile.value, EARTH, probeDirs[w & 63]!, 120);
    }
    const iterations = 1000;
    let acc = 0, elapsedUs = Infinity;
    // The quickest of several rounds: a busy machine only ever adds time.
    for (let round = 0; round < 10; round++) {
      const tStart = performance.now();
      for (let i = 0; i < iterations; i++) {
        const res = sampleWeatherTile(placeTile.value, EARTH, probeDirs[i & 63]!, 10 + (i & 255) * 10);
        if (res.ok) acc += res.value.speedMS;
      }
      elapsedUs = Math.min(elapsedUs, ((performance.now() - tStart) * 1000) / iterations);
    }
    expect(acc).toBeGreaterThan(0);
    expect(elapsedUs).toBeLessThan(10);

    const explanation = explainWeatherAt(EARTH, earthClimate, probeDirs[0]!, 500, t);
    expect(explanation.ok).toBe(true);
    if (explanation.ok) {
      expect(explanation.value.reasons.length).toBeGreaterThan(0);
      expect(explanation.value.dominantCloudKind.length).toBeGreaterThan(0);
    }
  });
});

describe('world weather: field register by height and moment', () => {
  it('answers dynamic weather fields through the register and varies with height and moment', () => {
    const { findWorld } = catalogueSample();
    const host0 = findWorld();
    const dir = direction(0, 0.25, 0.25);

    const lowNow = fieldAnswer(host0, 'planet.weatherPressure', { dir, altitudeM: 10 });
    const highNow = fieldAnswer(host0, 'planet.weatherPressure', { dir, altitudeM: 6000 });
    expect(typeof lowNow.value).toBe('number');
    expect(typeof highNow.value).toBe('number');
    expect(highNow.value as number).toBeLessThan(lowNow.value as number);

    const laterTicks = String(BigInt(host0.address.ticks) + steps(18 * 3600));
    const hostLater = host0.source.host({ ...host0.address, ticks: laterTicks });

    const tempNow = readField(fieldOf('planet.weatherTemperature'), fieldSite(host0, { dir, altitudeM: 10 }));
    const tempLater = readField(fieldOf('planet.weatherTemperature'), fieldSite(hostLater, { dir, altitudeM: 10 }));
    const turbNow = readField(fieldOf('planet.turbulence'), fieldSite(host0, { dir, altitudeM: 10 }));
    const cloudKindNow = readField(fieldOf('planet.weatherCloudKind'), fieldSite(host0, { dir, altitudeM: 10 }));

    expect(typeof tempNow).toBe('number');
    expect(typeof tempLater).toBe('number');
    expect(tempNow).not.toBe(tempLater);
    expect(typeof turbNow).toBe('number');
    expect(turbNow as number).toBeGreaterThanOrEqual(0);
    expect(typeof cloudKindNow).toBe('string');
  }, 240000);
});
