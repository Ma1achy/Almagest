import { describe, expect, it } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { USUAL_UNIVERSE } from '../../../../../src/core/random/universe';
import { gasAt } from '../../../../../src/kinds/land/planet/giants/profile';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import {
  activeStormsAt,
  CLOUD_KIND_CATALOGUE,
  flashesInInterval,
  flashLightAt,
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
} from '../../../../../src/makers/land/weather';
import { SECOND, steps } from '../../../../../src/universe/time/clock';
import weather from '../../../../../src/session/world-fields/weather/plug';
import { askBare } from '../../../../../src/ui/agent/serve.dev';
import { wordsOf } from '../../../../../src/ui/verbs.mjs';
import { sessionFor } from '../../../engine/render/frame/session';
import { EARTH, JUPITER, MARS, TITAN, earthClimate, marsClimate, noGround } from '../../../kinds/land/weather/worlds';
import { lonLatDir } from './dir';

it('runs the advertised storm example at the epoch and reads its dated track', async () => {
  const example = weather.verbs.find(verb => verb.name === 'storm')!.example;
  const session = sessionFor(USUAL_UNIVERSE, defaultCamera());
  const reply = await askBare(session, wordsOf(example)) as {
    value: { id: string; name: string; momentTicks: string; track: readonly { momentTicks: string }[] };
  };
  expect(reply.value).toMatchObject({ id: 'low:N:0:1:-1', name: 'Hala', momentTicks: '0' });
  const dates = reply.value.track.map(point => BigInt(point.momentTicks));
  expect(dates).toHaveLength(23);
  expect(dates.slice(1).every((date, i) => date > dates[i]!)).toBe(true);
}, 60_000);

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

      const lat = Math.asin(pt.centerDir[2]) * 180 / Math.PI;
      const lon = Math.atan2(pt.centerDir[1], pt.centerDir[0]) * 180 / Math.PI;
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
        const d = lonLatDir(i * 360 / n, latDeg);
        const now = weatherAt(JUPITER, noGround, d, 0, steps(i * 3 * 86400), { includeGusts: false });
        const told = gasAt(planet, d);
        expect(now.ok).toBe(true);
        if (now.ok) { east += (now.value.wind.eastMS - told.windEastMS) / n; kelvin += (now.value.temperatureK - told.warmthK) / n; }
      }
      expect(Math.abs(east), `east at ${latDeg}`).toBeLessThan(12);
      expect(Math.abs(kelvin), `warmth at ${latDeg}`).toBeLessThan(1);
    }
  });
});

it('asks the climate at the birth of a storm once, however many moments of its life are read, and tells the same storms', () => {
  let asked = 0;
  const counted = (): ClimateMean => ({ sampleAt: (dir, moment) => { asked++; return earthClimate.sampleAt(dir, moment); } });
  const climate = counted(), moments = Array.from({ length: 9 }, (_, n) => steps((140 + n / 8) * 86400));
  const kept = moments.map(moment => activeStormsAt(EARTH, climate, moment)), atOnce = asked;
  asked = 0;
  expect(kept).toEqual(moments.map(moment => activeStormsAt(EARTH, counted(), moment)));
  expect(atOnce).toBeLessThan(asked / 4);
});
