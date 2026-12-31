import { woodland } from '../../../search/field/woodland';
import { describe, expect, it } from 'vitest';
import { direction } from '../../../../../src/core/math/geometry/cube';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { newFields } from '../../../../../src/engine/run/fields/stubs';
import { watersFieldOwners } from '../../../../../src/engine/simulate/waters/fields';
import { WORLDS, landOf, molar } from '../../../../../src/makers/land/planet-sites/living/record';
import { globeOf } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { watersWorldOf } from '../../../../../src/kinds/land/planet/living/sea/waters-of';
import { coloursOf, toward } from '../../../../../src/kinds/land/planet/maps/projection';
import { groundOf } from '../../../../../src/kinds/land/planet/maps/ground';
import { cutKnownSea, waterMaps } from '../../../../../src/kinds/land/planet/maps/waters';
import { bentPlaceM } from '../../../../../src/makers/land/waters/rivers/inland';
import { add, scale, unit } from '../../../../../src/makers/land/terrain/noise';
import { cutThroughSea } from '../../../../../src/makers/land/waters/debug/cut';
import { debugFlowArrows, debugWaterPicture } from '../../../../../src/makers/land/waters/debug/map';
import {
  openWaters,
  waterAt,
  waterPointFromWatcher,
  type WatersWorld,
} from '../../../../../src/makers/land/waters/face';
import type { FloatingBodyRecord } from '../../../../../src/makers/land/waters/sea/float';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';
import {
  dispersionOmegaRadS,
  meanSquareSlope,
  significantWaveHeightM,
  waveShape,
  type WaveState,
} from '../../../../../src/makers/land/waters/light/spectrum';
import { tideAt } from '../../../../../src/makers/land/waters/sea/tides';
import { sayWatersFault, watersAsked } from '../../../../../src/makers/land/waters/verb';
import { fieldOf, readField } from '../../../../../src/search/fields';
import { fieldSite } from '../../../../../src/search/field/site';
import { YEAR_S, filmMoment, moment, steps } from '../../../../../src/universe/time/clock';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import type { StarSystem } from '../../../../../src/universe/systems/record';

function earthLikeWorld(overrides: Partial<WatersWorld> = {}): WatersWorld {
  const gases = overrides.gases ?? { o2: 0.21, co2: 0.0004 };
  return {
    bedHeightM: d => 900 * Math.sin(3 * d[0] + 1) * Math.cos(2 * d[1]) + 1800 * d[2] * d[2] - 700,
    climateAt: d => ({ warmthK: 299 - 30 * d[2] * d[2], windEastMS: 7, windNorthMS: 1, rainMYr: 0.9, currentWarmingK: 0, inlandShare: 0.2 }),
    seed: 42,
    radiusM: 6_371_000,
    gravityMS2: 9.80665,
    ageGyr: 4.5,
    dayS: 86_164,
    tiltRad: 0.4091,
    lockedToStar: false,
    waterShare: 0.71,
    warmthK: 288,
    pressurePa: 101_325,
    gases,
    airMolarMassKgMol: molar(gases),
    haze: 0.08,
    hazeKind: 'salt',
    saltGKg: 35,
    pH: 8.1,
    oxygenMgKg: 8,
    starWarmthK: 5772,
    starFluxWm2: 1361,
    ...overrides,
  };
}

function oneMoonSystem(options: {
  moonMassKg?: number;
  moonDistanceM?: number;
  planetLocked?: boolean;
  planetEccentricity?: number;
} = {}): StarSystem {
  const moonMassKg = options.moonMassKg ?? 7.342e22;
  const moonDistanceM = options.moonDistanceM ?? 3.844e8;
  const planetLocked = options.planetLocked ?? false;
  const planetEccentricity = options.planetEccentricity ?? 0;
  return {
    spec: {
      seed: 7,
      mass: 1,
      age: 4.5,
      metals: 0,
    },
    pairs: [],
    belts: [],
    bodies: [
      {
        id: 'S',
        name: 'FarSun',
        kind: 'star',
        make: 'star',
        about: null,
        orbit: null,
        mass: 1.98847e30,
        radius: 6.957e8,
        temperature: 5772,
        day: 2.1e6,
        tilt: 0,
        lean: 0,
        turn: 0,
        locked: false,
        warmth: 5772,
        air: 0,
      },
      {
        id: 'P',
        name: 'Oceanus',
        kind: 'planet',
        make: 'sea',
        about: 'S',
        mass: 5.972e24,
        radius: 6.371e6,
        temperature: 0,
        day: planetLocked ? 2.36e6 : 86_164,
        tilt: 0,
        lean: 0,
        turn: 0,
        locked: planetLocked,
        warmth: 288,
        air: 101_325,
        orbit: {
          a: 5.0e13,
          e: planetEccentricity,
          inc: 0,
          node: 0,
          peri: 0,
          phase: 0,
        },
      },
      {
        id: 'M',
        name: 'Luna',
        kind: 'moon',
        make: 'rock',
        about: 'P',
        mass: moonMassKg,
        radius: 1.737e6,
        temperature: 0,
        day: 2.36e6,
        tilt: 0,
        lean: 0,
        turn: 0,
        locked: true,
        warmth: 250,
        air: 0,
        orbit: {
          a: moonDistanceM,
          e: 0,
          inc: 0,
          node: 0,
          peri: 0,
          phase: 0,
        },
      },
    ],
  };
}

function windingOnto(world: WatersWorld, on: Vector3, texelM: number): Vector3 {
  let at = on;
  for (let i = 0; i < 40; i++) {
    const bent = bentPlaceM(scale(at, world.radiusM), texelM, world.radiusM, world.seed);
    at = unit(add(at, scale(add(on, scale(bent, -1 / world.radiusM)), 0.5)));
  }
  return at;
}

describe('waters face, liquids and BASE invariants', () => {
  it('answers across seas, lakes, rivers, tide pools, ground water and dry rock for water, brine, methane and lava', () => {
    const riverReach = Float32Array.from([
      1, 0, 0,
      Math.cos(0.01), Math.sin(0.01), 0,
      42, 38,
      900, 1100,
    ]);
    const lakeRow = Float32Array.from([
      0, 1, 0,
      15_000,
      120,
      45,
    ]);
    const sys = oneMoonSystem({ moonMassKg: 2.2e23, moonDistanceM: 2.5e8 });
    const world = earthLikeWorld({
      system: sys,
      bodyId: 'P',
      rivers: riverReach,
      lakes: lakeRow,
      bedHeightM: d => {
        if (d[0] > 0.999) return 35;
        if (d[1] > 0.999) return 90;
        if (d[2] > 0.55) return 140;
        return -1800;
      },
    });
    const opened = openWaters(world);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const face = opened.value;
    const t0 = steps(3600);

    const sea = face.at({ dir: [-1, 0, 0] }, t0);
    expect(sea.ok && sea.value.bodyKind).toBe('sea');
    expect(sea.ok && sea.value.liquid).toBe('water');
    expect(sea.ok && sea.value.depthM).toBeGreaterThan(1500);

    const river = face.at({ dir: windingOnto(world, unit([Math.cos(0.005), Math.sin(0.005), 0]), 0.5) }, t0);
    expect(river.ok && river.value.bodyKind).toBe('river');
    expect(river.ok && river.value.flowSpeedMS).toBeGreaterThan(0.05);
    expect(river.ok && river.value.saltGKg).toBeLessThan(1);

    const lake = face.at({ dir: [0, 1, 0] }, t0);
    expect(lake.ok && lake.value.bodyKind).toBe('lake');
    expect(lake.ok && lake.value.depthM).toBeGreaterThan(30);

    const groundWater = face.at({ dir: toward(45, 45) }, t0);
    expect(groundWater.ok && groundWater.value.bodyKind).toBe('ground-water');
    expect(groundWater.ok && groundWater.value.surfacePresent).toBe(false);
    expect(groundWater.ok && groundWater.value.present).toBe(true);
    expect(groundWater.ok && groundWater.value.waterTableM).toBeLessThan(140);

    const titan = waterAt(
      earthLikeWorld({
        gravityMS2: 1.352,
        radiusM: 2_575_000,
        warmthK: 93.7,
        pressurePa: 146_700,
        waterShare: 0.25,
        gases: { ch4: 0.05 },
        hazeKind: 'tar',
        saltGKg: 0,
        bedHeightM: () => -120,
        climateAt: () => ({
          warmthK: 93.5,
          windEastMS: 2.5,
          windNorthMS: 0.5,
          rainMYr: 0.1,
          currentWarmingK: 0,
          inlandShare: 0.2,
        }),
      }),
      { dir: [1, 0, 0] },
      t0,
    );
    expect(titan.ok && titan.value.liquid).toBe('methane');
    expect(titan.ok && titan.value.surfacePresent).toBe(true);

    const brine = waterAt(
      earthLikeWorld({
        saltGKg: 145,
        warmthK: 264,
        bedHeightM: () => -85,
      }),
      { dir: [0, 1, 0] },
      t0,
    );
    expect(brine.ok && brine.value.liquid).toBe('brine');

    const lava = waterAt(
      earthLikeWorld({
        warmthK: 1720,
        pressurePa: 1200,
        waterShare: 0,
        bedHeightM: () => -40,
      }),
      { dir: [1, 0, 0], subSurfaceDepthM: 5 },
      t0,
    );
    expect(lava.ok && lava.value.liquid).toBe('lava');
    expect(lava.ok && lava.value.column.optics.thermalLuminanceCdM2).toBeGreaterThan(1);

    const dryRock = waterAt(
      earthLikeWorld({
        warmthK: 410,
        pressurePa: 0,
        waterShare: 0,
        bedHeightM: () => 250,
      }),
      { dir: [1, 0, 0] },
      t0,
    );
    expect(dryRock.ok && dryRock.value.present).toBe(false);
    expect(dryRock.ok && dryRock.value.liquid).toBeNull();
  });

  it('gives the exact same state when jumped to a moment (including 1 Gyr), at 30 fps vs 240 fps, and in any query order', () => {
    const world = earthLikeWorld({ system: oneMoonSystem(), bodyId: 'P' });
    const faceA = openWaters(world);
    const faceB = openWaters(world);
    expect(faceA.ok && faceB.ok).toBe(true);
    if (!faceA.ok || !faceB.ok) return;

    const dir = toward(28, -42);
    const deepFuture = moment(steps(1e9 * YEAR_S) + steps(4321.75));
    const jumped = faceA.value.at({ dir, footprintM: 0.25 }, deepFuture);

    for (let k = 20; k >= 1; k--) {
      const earlier = moment(deepFuture - steps(k * 0.5));
      const stepRes = faceB.value.at({ dir, footprintM: 0.25 }, earlier);
      expect(stepRes.ok).toBe(true);
    }
    const played = faceB.value.at({ dir, footprintM: 0.25 }, deepFuture);
    expect(jumped).toEqual(played);

    const t30 = filmMoment(steps(100), 30, 1 / 30);
    const t240 = filmMoment(steps(100), 240, 1 / 240);
    expect(t30).toBe(t240);
    expect(faceA.value.at({ dir, footprintM: 0.2 }, t30)).toEqual(
      faceB.value.at({ dir, footprintM: 0.2 }, t240),
    );

    const dirs = Array.from({ length: 12 }, (_, i) => toward(-60 + i * 11, -150 + i * 27));
    const forward = dirs.map(d => faceA.value.at({ dir: d, footprintM: 1.5 }, steps(9876)));
    const reversed = [...dirs].reverse().map(d => faceB.value.at({ dir: d, footprintM: 1.5 }, steps(9876))).reverse();
    expect(reversed).toEqual(forward);
  });

  it('returns named Result failures for invalid worlds, queries, floating records and verb arguments', () => {
    const badWorld = openWaters(earthLikeWorld({ radiusM: -5 }));
    expect(badWorld).toEqual({
      ok: false,
      error: { kind: 'invalid-world', field: 'radiusM', value: -5 },
    });

    const faceRes = openWaters(earthLikeWorld());
    expect(faceRes.ok).toBe(true);
    if (!faceRes.ok) return;

    const badDir = faceRes.value.at({ dir: [0, 0, 0] }, 0n);
    expect(badDir.ok).toBe(false);
    if (!badDir.ok) expect(badDir.error.kind).toBe('invalid-direction');

    const badFoot = faceRes.value.at({ dir: [1, 0, 0], footprintM: 0 }, 0n);
    expect(badFoot).toEqual({
      ok: false,
      error: { kind: 'invalid-query-number', field: 'footprintM', value: 0 },
    });

    const badVerb = watersAsked({ args: ['fly-away'], flags: {}, world: earthLikeWorld() });
    expect(badVerb.ok).toBe(false);
    if (!badVerb.ok) {
      expect(badVerb.error.kind).toBe('unknown-action');
      expect(sayWatersFault(badVerb.error)).toContain('Use water ');
    }
  });
});

describe('five physical laws beyond BASE.md', () => {
  it('1. conserves total water mass over a full year with climate rivers and rain and closes periodically', () => {
    const radiusM = 6.2e6;
    const globe = globeOf(WORLDS.wet, radiusM);
    const knownWorld = {
      planet: WORLDS.wet,
      globe,
      radiusM,
    };
    const maps = waterMaps(knownWorld);
    expect(maps.length).toBeGreaterThan(0);

    const world = watersWorldOf(knownWorld);
    const opened = openWaters(world);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const budget = opened.value.annualBudget(24);
    expect(budget.samples).toHaveLength(24);
    expect(budget.meanTotalMassKg).toBeGreaterThan(1e19);
    expect(budget.maxRelativeMassDrift).toBeLessThan(1e-12);
    expect(budget.exactYearClosureDiffM).toBeLessThan(1e-12);
    expect(Math.abs(budget.annualNetLandBalanceM3) / (budget.meanTotalMassKg / 1000)).toBeLessThan(1e-9);

    const dir = toward(35, 20);
    const start = opened.value.at({ dir }, 0n);
    const oneYearLater = opened.value.at({ dir }, steps(YEAR_S));
    expect(start.ok && oneYearLater.ok).toBe(true);
    if (!start.ok || !oneYearLater.ok) return;
    expect(oneYearLater.value.level.eustaticSeasonalM).toBeCloseTo(start.value.level.eustaticSeasonalM, 10);
    expect(oneYearLater.value.level.floodOffsetM).toBeCloseTo(start.value.level.floodOffsetM, 10);
  });

  it('2. matches the closed equilibrium tide law of one moon, scales with moon mass, and stands still on a locked circular world', () => {
    const M_planet = 5.972e24;
    const R_planet = 6.371e6;
    const m_moon = 7.342e22;
    const d_moon = 3.844e8;
    const sys = oneMoonSystem({ moonMassKg: m_moon, moonDistanceM: d_moon, planetLocked: false });

    const amplitudeCoeffM = (m_moon / M_planet) * Math.pow(R_planet / d_moon, 3) * R_planet;

    let sphereSum = 0;
    const nSamples = 120;
    for (const tSec of [0, 7123, 29_400, 115_000]) {
      const at = steps(tSec);
      const pos = places(sys, at);
      const pPos = pos.get('P')!;
      const mPos = pos.get('M')!;
      const dx = mPos[0] - pPos[0], dy = mPos[1] - pPos[1], dz = mPos[2] - pPos[2];
      const dist = Math.hypot(dx, dy, dz);
      // source: turnOf rotates body axes about +Z by 2*pi * phase(at, rate(dayS))
      const spinAngle = (2 * Math.PI * (tSec % 86_164)) / 86_164;
      const subLunarSys: Vector3 = [dx / dist, dy / dist, dz / dist];
      const subLunarBody: Vector3 = [
        subLunarSys[0] * Math.cos(spinAngle) + subLunarSys[1] * Math.sin(spinAngle),
        subLunarSys[1] * Math.cos(spinAngle) - subLunarSys[0] * Math.sin(spinAngle),
        subLunarSys[2],
      ];

      for (let i = 0; i < 16; i++) {
        const dir = toward(-65 + i * 8.5, -170 + i * 22);
        const cosPsi = dir[0] * subLunarBody[0] + dir[1] * subLunarBody[1] + dir[2] * subLunarBody[2];
        const expectedM = amplitudeCoeffM * (1.5 * cosPsi * cosPsi - 0.5);
        const got = tideAt(sys, 'P', dir, at);
        expect(Math.abs(got.heightM - expectedM)).toBeLessThan(1e-4);
      }
    }

    for (let i = 0; i < nSamples; i++) {
      const z = 1 - (2 * i + 1) / nSamples;
      const lon = i * 2.399963229728653;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      sphereSum += tideAt(sys, 'P', [r * Math.cos(lon), r * Math.sin(lon), z], steps(5400)).heightM;
    }
    expect(Math.abs(sphereSum / nSamples)).toBeLessThan(2e-3);

    const greatMoonSys = oneMoonSystem({ moonMassKg: 4 * m_moon, moonDistanceM: 0.5 * d_moon });
    const normalRange = tideAt(sys, 'P', [1, 0, 0], 0n).equilibriumRangeM;
    const greatRange = tideAt(greatMoonSys, 'P', [1, 0, 0], 0n).equilibriumRangeM;
    expect(greatRange / normalRange).toBeCloseTo(32, 3);

    for (const tSec of [0, 15_000, 400_000, 1_900_000]) {
      const lockedMoonTide = tideAt(sys, 'M', toward(20, 35), steps(tSec));
      expect(lockedMoonTide.lockedStill).toBe(true);
      expect(Math.abs(lockedMoonTide.heightM)).toBeLessThan(1e-8);
      expect(Math.abs(lockedMoonTide.rateMS)).toBeLessThan(1e-11);
    }

    const closeStarSys = (locked: boolean): StarSystem => ({
      ...oneMoonSystem({ planetLocked: locked, planetEccentricity: 0 }),
      bodies: oneMoonSystem({ planetLocked: locked, planetEccentricity: 0 }).bodies
        .filter(b => b.id !== 'M')
        .map(b => (b.id === 'P' ? { ...b, orbit: { ...b.orbit!, a: 1.2e10 } } : b)),
    });
    expect(tideAt(closeStarSys(false), 'P', [1, 0, 0], 0n).equilibriumRangeM).toBeGreaterThan(20);
    for (const tSec of [0, 9000, 120_000]) {
      const lockedPlanetTide = tideAt(closeStarSys(true), 'P', toward(25, -40), steps(tSec));
      expect(lockedPlanetTide.lockedStill).toBe(true);
      expect(Math.abs(lockedPlanetTide.heightM)).toBeLessThan(1e-9);
      expect(Math.abs(lockedPlanetTide.rateMS)).toBeLessThan(1e-11);
    }
  });

  it('3. scales wave energy and slopes with wind, fetch and planet liquid, and agrees in energy across all LOD footprints', () => {
    const baseState = (windMS: number, fetchM = 600_000): WaveState => ({
      liquid: LIQUID_RECORDS.water,
      liquidDensityKgM3: 1025,
      gas: { densityKgM3: 1.225, kinematicViscosityM2S: 1.5e-5 },
      gravityMS2: 9.80665,
      windSpeed10mMS: windMS,
      fetchM,
      durationHours: 36,
      depthM: 2000,
    });

    const winds = [3, 6, 10, 15, 22];
    const heights = winds.map(u => significantWaveHeightM(waveShape(baseState(u))));
    for (let i = 1; i < heights.length; i++) {
      expect(heights[i]!).toBeGreaterThan(heights[i - 1]!);
    }
    for (const u of [7, 12, 18]) {
      const hs = significantWaveHeightM(waveShape(baseState(u, 1_500_000)));
      const dimensionless = (hs * 9.80665) / (u * u);
      expect(dimensionless).toBeGreaterThan(0.15);
      expect(dimensionless).toBeLessThan(0.32);
    }

    // source: Hasselmann et al. 1973 JONSWAP short-fetch law H_s = 0.0016 * sqrt(u^2 * X / g)
    const shortFetchM = 20_000;
    const u12 = 12;
    const hsShort = significantWaveHeightM(waveShape(baseState(u12, shortFetchM)));
    const jonswapHs = 0.0016 * Math.sqrt((u12 * u12 * shortFetchM) / 9.80665);
    expect(Math.abs(hsShort - jonswapHs) / jonswapHs).toBeLessThan(0.35);

    // source: Cox and Munk 1954 clean-sea sun-glitter slope variance 0.003 + 0.00512 * u10
    for (const u of [5, 10, 15]) {
      const mss = meanSquareSlope(waveShape(baseState(u)));
      const coxMunk = 0.003 + 0.00512 * u;
      expect(Math.abs(mss - coxMunk) / coxMunk).toBeLessThan(0.35);
    }

    const titanMethane: WaveState = {
      liquid: LIQUID_RECORDS.methane,
      liquidDensityKgM3: 450,
      gas: { densityKgM3: 5.3, kinematicViscosityM2S: 3.3e-6 },
      gravityMS2: 1.352,
      windSpeed10mMS: 1.2,
      fetchM: 120_000,
      durationHours: 24,
      depthM: 150,
    };
    expect(significantWaveHeightM(waveShape(titanMethane))).toBeGreaterThan(0.03);
    expect(dispersionOmegaRadS(titanMethane, 0.5)).toBeLessThan(dispersionOmegaRadS(baseState(5), 0.5));

    const world = earthLikeWorld({
      bedHeightM: () => -2400,
      climateAt: () => ({
        warmthK: 290,
        windEastMS: 13,
        windNorthMS: 4,
        rainMYr: 1.0,
        currentWarmingK: 0,
        inlandShare: 0,
      }),
    });
    const face = openWaters(world);
    expect(face.ok).toBe(true);
    if (!face.ok) return;

    const dir = toward(15, -30);
    const t = steps(1234.5);
    const orbitLod = face.value.at({ dir, footprintM: 25_000 }, t);
    const groupLod = face.value.at({ dir, footprintM: 32 }, t);
    const fineLod = face.value.at({ dir, footprintM: 0.015 }, t);
    expect(orbitLod.ok && groupLod.ok && fineLod.ok).toBe(true);
    if (!orbitLod.ok || !groupLod.ok || !fineLod.ok) return;

    expect(orbitLod.value.wave.lod).toBe('orbit');
    expect(groupLod.value.wave.lod).toBe('groups');
    expect(fineLod.value.wave.lod).toBe('waves');

    expect(orbitLod.value.wave.totalEnergyJPerM2).toBeCloseTo(fineLod.value.wave.totalEnergyJPerM2, 6);
    expect(groupLod.value.wave.totalEnergyJPerM2).toBeCloseTo(fineLod.value.wave.totalEnergyJPerM2, 6);
    expect(orbitLod.value.wave.totalSlopeVariance).toBeCloseTo(fineLod.value.wave.totalSlopeVariance, 9);
    expect(orbitLod.value.wave.unresolvedSlopeVariance).toBeGreaterThan(fineLod.value.wave.unresolvedSlopeVariance);
    expect(fineLod.value.wave.resolvedHeightVarianceM2).toBeGreaterThan(orbitLod.value.wave.resolvedHeightVarianceM2);
  });

  it('4. has no step at the shore as the water level and tide move inland and retreat', () => {
    const sys = oneMoonSystem({ moonMassKg: 2.0e23, moonDistanceM: 3.0e8 });
    const beachSlope = 0.035;
    const radiusM = 6_371_000;
    const world = earthLikeWorld({
      system: sys,
      bodyId: 'P',
      radiusM,
      ageGyr: 4.5,
      bedHeightM: d => {
        const xMeters = Math.atan2(d[1], d[0]) * radiusM;
        return beachSlope * xMeters;
      },
      climateAt: () => ({
        warmthK: 291,
        windEastMS: -7.5,
        windNorthMS: 1.0,
        rainMYr: 0.9,
        currentWarmingK: 0,
        inlandShare: 0.5,
      }),
    });
    const faceRes = openWaters(world);
    expect(faceRes.ok).toBe(true);
    if (!faceRes.ok) return;
    const face = faceRes.value;

    const shorelineXAt = (at: bigint): number => {
      let lastWetX = -120;
      let prevDepth = -1;
      let prevActualZ = NaN;
      for (let xM = -30; xM <= 30; xM += 0.02) {
        const lonRad = xM / radiusM;
        const dir: Vector3 = [Math.cos(lonRad), Math.sin(lonRad), 0];
        const r = face.at({ dir, footprintM: 0.2 }, at);
        expect(r.ok).toBe(true);
        if (!r.ok) continue;
        const surfDepth = r.value.surfacePresent ? r.value.depthM : 0;
        const actualZ = Math.max(r.value.bedHeightM, r.value.surfaceLevelM);
        if (prevDepth >= 0) {
          expect(Math.abs(surfDepth - prevDepth)).toBeLessThan(0.025);
          expect(Math.abs(actualZ - prevActualZ)).toBeLessThan(0.025);
        }
        prevDepth = surfDepth;
        prevActualZ = actualZ;
        if (r.value.surfacePresent) lastWetX = xM;
      }
      let prevMicroDepth = -1;
      for (let xM = lastWetX - 0.05; xM <= lastWetX + 0.05; xM += 0.001) {
        const lonRad = xM / radiusM;
        const dir: Vector3 = [Math.cos(lonRad), Math.sin(lonRad), 0];
        const r = face.at({ dir, footprintM: 0.2 }, at);
        expect(r.ok).toBe(true);
        if (!r.ok) continue;
        const surfDepth = r.value.surfacePresent ? r.value.depthM : 0;
        if (prevMicroDepth >= 0) {
          expect(Math.abs(surfDepth - prevMicroDepth)).toBeLessThan(0.002);
        }
        prevMicroDepth = surfDepth;
      }
      return lastWetX;
    };

    const highTideX = shorelineXAt(0n);
    const lowTideX = shorelineXAt(steps(86_164 / 4));
    expect(highTideX).toBeGreaterThan(lowTideX + 8);
  });

  it('5. shows the exact same wave crest to two watchers at different positions and distances', () => {
    const world = earthLikeWorld({
      bedHeightM: () => -600,
      climateAt: () => ({
        warmthK: 289,
        windEastMS: 11,
        windNorthMS: -6,
        rainMYr: 0.8,
        currentWarmingK: 0.5,
        inlandShare: 0.05,
      }),
    });
    const faceRes = openWaters(world);
    expect(faceRes.ok).toBe(true);
    if (!faceRes.ok) return;
    const face = faceRes.value;

    const crestDir = toward(-18.4, 112.7);
    const R = world.radiusM;
    const crestBodyPosM: Vector3 = [crestDir[0] * R, crestDir[1] * R, crestDir[2] * R];

    const shipWatcherPosM: Vector3 = [crestBodyPosM[0] + 640, crestBodyPosM[1] - 310, crestBodyPosM[2] + 125];
    const swimmerWatcherPosM: Vector3 = [crestBodyPosM[0] - 4.5, crestBodyPosM[1] + 7.2, crestBodyPosM[2] - 1.1];

    const shipQuery = waterPointFromWatcher(
      shipWatcherPosM,
      [
        crestBodyPosM[0] - shipWatcherPosM[0],
        crestBodyPosM[1] - shipWatcherPosM[1],
        crestBodyPosM[2] - shipWatcherPosM[2],
      ],
      { footprintM: 0.12 },
    );
    const swimmerQuery = waterPointFromWatcher(
      swimmerWatcherPosM,
      [
        crestBodyPosM[0] - swimmerWatcherPosM[0],
        crestBodyPosM[1] - swimmerWatcherPosM[1],
        crestBodyPosM[2] - swimmerWatcherPosM[2],
      ],
      { footprintM: 0.12 },
    );

    const t = steps(777.25);
    const fromShip = face.at(shipQuery, t);
    const fromSwimmer = face.at(swimmerQuery, t);
    const fromFeet = face.at({ dir: crestDir, bodyPositionM: crestBodyPosM, footprintM: 0.12 }, t);

    expect(fromShip.ok && fromSwimmer.ok && fromFeet.ok).toBe(true);
    if (!fromShip.ok || !fromSwimmer.ok || !fromFeet.ok) return;

    expect(fromShip.value.wave.heightM).toBeCloseTo(fromSwimmer.value.wave.heightM, 12);
    expect(fromShip.value.wave.heightM).toBeCloseTo(fromFeet.value.wave.heightM, 12);
    expect(fromShip.value.surfaceLevelM).toBeCloseTo(fromSwimmer.value.surfaceLevelM, 12);
    expect(fromShip.value.wave.slopeEast).toBeCloseTo(fromSwimmer.value.wave.slopeEast, 12);
    expect(fromShip.value.wave.slopeNorth).toBeCloseTo(fromSwimmer.value.wave.slopeNorth, 12);
    expect(fromShip.value.wave.foamShare).toBeCloseTo(fromSwimmer.value.wave.foamShare, 12);
  });
});

describe('tide pools', () => {
  it('stand only in hollows of the ground between the sea as it stands and high water', () => {
    const radiusM = 6_371_000;
    const system = oneMoonSystem({ moonMassKg: 2.0e23, moonDistanceM: 3.0e8 });
    const hollow: Vector3 = [1, 0, 0];
    const awayM = (d: Vector3) => Math.hypot(d[0] - hollow[0], d[1] - hollow[1], d[2] - hollow[2]) * radiusM;
    const open = openWaters(earthLikeWorld({ system, bodyId: 'P' }));
    if (!open.ok) throw new Error(open.error.kind);
    const low = [0, 10_800, 21_600, 32_400].map(steps).reduce((a, b) => {
      const at = open.value.at({ dir: hollow }, a), then = open.value.at({ dir: hollow }, b);
      return at.ok && then.ok && then.value.level.tide.heightM < at.value.level.tide.heightM ? b : a;
    });
    const still = open.value.at({ dir: hollow }, low);
    if (!still.ok) throw new Error(still.error.kind);
    const shoreM = still.value.level.seaStillLevelM + 0.3;
    const pool = openWaters(earthLikeWorld({ system, bodyId: 'P', bedHeightM: d => (awayM(d) < 3 ? shoreM - 0.1 : shoreM) }));
    const flat = openWaters(earthLikeWorld({ system, bodyId: 'P', bedHeightM: () => shoreM }));
    if (!pool.ok || !flat.ok) throw new Error('no world');
    const held = pool.value.at({ dir: hollow }, low), none = flat.value.at({ dir: hollow }, low);
    expect(held.ok && held.value.bodyKind).toBe('pool');
    expect(held.ok && held.value.stillLevelM).toBeCloseTo(shoreM, 6);
    expect(none.ok && none.value.bodyKind).not.toBe('pool');
  });
});

describe('currents, depth optics, vents, floating bodies, debug views, verb and field register', () => {
  it('steers Ekman currents cum sole, accelerates through straits, attenuates red before blue, warms vents and migrates daily layers', () => {
    const northDir = toward(42, 0);
    const southDir = toward(-42, 0);
    const openWorld = earthLikeWorld({
      bedHeightM: () => -2200,
      climateAt: () => ({
        warmthK: 292,
        windEastMS: 10,
        windNorthMS: 0,
        rainMYr: 0.8,
        currentWarmingK: 1.5,
        inlandShare: 0,
      }),
    });
    const openFace = openWaters(openWorld);
    expect(openFace.ok).toBe(true);
    if (!openFace.ok) return;

    const northSurf = openFace.value.at({ dir: northDir, subSurfaceDepthM: 0 }, 0n);
    const southSurf = openFace.value.at({ dir: southDir, subSurfaceDepthM: 0 }, 0n);
    const northDeep = openFace.value.at({ dir: northDir, subSurfaceDepthM: 900 }, 0n);
    expect(northSurf.ok && southSurf.ok && northDeep.ok).toBe(true);
    if (!northSurf.ok || !southSurf.ok || !northDeep.ok) return;

    expect(northSurf.value.flowSpeedMS).toBeGreaterThan(northDeep.value.flowSpeedMS);
    const calm = openWaters({ ...openWorld, climateAt: d => ({ ...openWorld.climateAt(d), windEastMS: 0 }) });
    if (!calm.ok) throw new Error(calm.error.kind);
    const northCalm = calm.value.at({ dir: northDir }, 0n), southCalm = calm.value.at({ dir: southDir }, 0n);
    if (!northCalm.ok || !southCalm.ok) throw new Error('no reading');
    expect(northSurf.value.current.northMS - northCalm.value.current.northMS).toBeLessThan(-0.005);
    expect(southSurf.value.current.northMS - southCalm.value.current.northMS).toBeGreaterThan(0.005);
    expect(northSurf.value.current.eastMS - northCalm.value.current.eastMS).toBeGreaterThan(0.005);

    const straitWorld = earthLikeWorld({
      bedHeightM: d => (Math.abs(d[2]) > 0.004 ? 120 : -140),
      climateAt: () => ({
        warmthK: 290,
        windEastMS: 9,
        windNorthMS: 0,
        rainMYr: 0.6,
        currentWarmingK: 0,
        inlandShare: 0.4,
      }),
    });
    const straitRes = waterAt(straitWorld, { dir: [1, 0, 0] }, 0n);
    expect(straitRes.ok && straitRes.value.current.straitBoost).toBeGreaterThan(1.3);

    const ventWorld = earthLikeWorld({
      bedHeightM: () => -2400,
      crustAt: () => ({
        heatWm2: 0.32,
        boundaryKind: 'parting',
        boundaryDistanceKm: 1.5,
        boundarySpeedMmYr: 75,
        ventDistanceKm: 0.8,
      }),
    });
    const ventFace = openWaters(ventWorld);
    expect(ventFace.ok).toBe(true);
    if (!ventFace.ok) return;

    const shallowLight = ventFace.value.at({ dir: [1, 0, 0], subSurfaceDepthM: 25 }, 0n);
    const midDepth = ventFace.value.at({ dir: [1, 0, 0], subSurfaceDepthM: 1200 }, 0n);
    const floorVent = ventFace.value.at({ dir: [1, 0, 0], subSurfaceDepthM: 2395 }, 0n);
    expect(shallowLight.ok && midDepth.ok && floorVent.ok).toBe(true);
    if (!shallowLight.ok || !midDepth.ok || !floorVent.ok) return;

    const [blueWm2, , redWm2] = shallowLight.value.column.optics.blueGreenRedWm2;
    expect(blueWm2).toBeGreaterThan(5 * redWm2);
    expect(midDepth.value.column.pressurePa).toBeGreaterThan(shallowLight.value.column.pressurePa);
    expect(floorVent.value.column.vent.active).toBe(true);
    expect(floorVent.value.column.warmthK).toBeGreaterThan(midDepth.value.column.warmthK + 2);
    expect(floorVent.value.column.zone).toBe('hydrothermal-vent');

    const noon = ventFace.value.at({ dir: [1, 0, 0], subSurfaceDepthM: 100 }, steps(86_164 * 0.5));
    const midnight = ventFace.value.at({ dir: [1, 0, 0], subSurfaceDepthM: 100 }, 0n);
    expect(noon.ok && midnight.ok).toBe(true);
    if (noon.ok && midnight.ok) {
      expect(noon.value.column.dailyClimbLayerDepthM!).toBeGreaterThan(
        midnight.value.column.dailyClimbLayerDepthM!,
      );
    }
  });

  it('computes hydrostatic lift, hydrogen buoyancy, trim/heel and wavelength swell filtering for floating bodies', () => {
    const faceRes = openWaters(
      earthLikeWorld({
        bedHeightM: () => -200,
        climateAt: () => ({
          warmthK: 290,
          windEastMS: 8,
          windNorthMS: 0,
          rainMYr: 0.7,
          currentWarmingK: 0,
          inlandShare: 0,
        }),
      }),
    );
    expect(faceRes.ok).toBe(true);
    if (!faceRes.ok) return;
    const face = faceRes.value;

    const timberSkiff: FloatingBodyRecord = {
      id: 'skiff',
      parts: [
        {
          name: 'hull',
          offsetEastM: 0,
          offsetNorthM: 0,
          offsetUpM: 0,
          halfEastM: 1.1,
          halfNorthM: 2.8,
          halfUpM: 0.45,
          massKg: 8 * 1.1 * 2.8 * 0.45 * 480,
        },
        {
          name: 'port-ballast',
          offsetEastM: -0.8,
          offsetNorthM: 0,
          offsetUpM: -0.2,
          halfEastM: 0.2,
          halfNorthM: 0.5,
          halfUpM: 0.15,
          massKg: 8 * 0.2 * 0.5 * 0.15 * 2400,
        },
      ],
    };
    const skiff = face.float(timberSkiff, { dir: [1, 0, 0] }, steps(100));
    expect(skiff.ok).toBe(true);
    if (!skiff.ok) return;
    expect(skiff.value.floats).toBe(true);
    expect(Math.abs(skiff.value.buoyantLiftN - skiff.value.weightN) / skiff.value.weightN).toBeLessThan(5e-3);
    expect(skiff.value.staticLeanEastRad).toBeLessThan(0);
    expect(skiff.value.metacentricHeightM).toBeGreaterThan(0);

    const basaltPod = (hydrogenMoles: number): FloatingBodyRecord => ({
      id: 'pod',
      parts: [
        {
          name: 'shell',
          offsetEastM: 0,
          offsetNorthM: 0,
          offsetUpM: 0,
          halfEastM: 1.0,
          halfNorthM: 1.0,
          halfUpM: 0.8,
          massKg: 9800,
          hydrogenMoles,
        },
      ],
    });
    const sunk = face.float(basaltPod(0), { dir: [1, 0, 0] }, 0n);
    const lifted = face.float(basaltPod(5000), { dir: [1, 0, 0] }, 0n);
    expect(sunk.ok && !sunk.value.floats).toBe(true);
    expect(lifted.ok && lifted.value.floats).toBe(true);

    const hugeShip: FloatingBodyRecord = {
      id: 'freighter',
      parts: [
        {
          name: 'barge',
          offsetEastM: 0,
          offsetNorthM: 0,
          offsetUpM: 0,
          halfEastM: 18,
          halfNorthM: 95,
          halfUpM: 9,
          massKg: 8 * 18 * 95 * 9 * 420,
        },
      ],
    };
    const shipFloat = face.float(hugeShip, { dir: [1, 0, 0] }, 0n);
    expect(shipFloat.ok).toBe(true);
    if (shipFloat.ok) {
      expect(shipFloat.value.swellRideRatio).toBeLessThan(skiff.value.swellRideRatio);
    }
  });

  it('produces debug views, sea cross-section cuts, verb answers, engine field owners, World Maps and seam-continuous field register entries', () => {
    const world = earthLikeWorld();
    const faceRes = openWaters(world);
    expect(faceRes.ok).toBe(true);
    if (!faceRes.ok) return;
    const face = faceRes.value;

    const pic = debugWaterPicture(face, 'flow', 0n, 24, 12);
    const arr = debugFlowArrows(face, 0n, 16, 0, 'flow');
    const cut = cutThroughSea(face, [1, 0, 0], [0, 1, 0], 0n, 16, 8);
    expect(pic.ok && pic.value.pixels.length).toBe(24 * 12);
    expect(arr.ok && arr.value.length).toBeGreaterThan(0);
    expect(cut.ok && cut.value.pixels.length).toBe(16 * 8);

    for (const action of ['at', 'tides', 'waves', 'depth', 'float', 'debug', 'budget', 'harbour'] as const) {
      const args = action === 'debug' ? ['debug', 'flow'] : [action, '10', '-40'];
      const ans = watersAsked({ args, flags: {}, world });
      expect(ans.ok, action).toBe(true);
    }
    const cutVerb = watersAsked({
      args: ['cut', '0', '-30', '0', '30'],
      flags: { change: 'columns=12,rows=6' },
      world,
    });
    expect(cutVerb.ok && (cutVerb.value as { columnsCount: number }).columnsCount).toBe(12);

    const fields = newFields();
    for (const owner of watersFieldOwners(face, 0n)) fields.own(owner);
    fields.seal();
    expect(fields.who('water.level')).toBe('waters');
    expect(fields.who('water.depth')).toBe('waters');
    expect(fields.who('water.flow')).toBe('waters');
    expect(fields.who('medium')).toBe('waters');

    const land = landOf(WORLDS.wet)!;
    const knownWet = { land, planet: land.planet, radiusM: 6.2e6, ...groundOf(land, 6.2e6) };
    const wMaps = waterMaps(knownWet);
    expect(wMaps.map(m => m.id)).toContain('water-level');
    expect(wMaps.map(m => m.id)).toContain('sea-flow');
    expect(wMaps.map(m => m.id)).toContain('waves');
    expect(wMaps.map(m => m.id)).toContain('sea-zones');
    for (const m of wMaps) {
      if (m.scale.of === 'kinds') {
        expect(new Set(coloursOf(m.scale).map(String)).size).toBe(m.scale.names.length);
      }
    }
    const knownCut = cutKnownSea(knownWet, toward(0, -20), toward(0, 20), 0n, 16, 8);
    expect(knownCut?.columns.length).toBe(16);

    for (const id of [
      'planet.currents',
      'planet.tides',
      'planet.iceSheet',
      'planet.seaLevel',
      'planet.waveHeight',
      'planet.foamShare',
      'planet.clearness',
      'planet.waterTable',
      'planet.seaZone',
    ]) {
      const f = fieldOf(id);
      expect(f.state, id).toBe('used');
      expect(f.sample, id).toBeDefined();
    }

    const host = woodland();
    expect(host.body()?.make).toBe('sea');
    const seamA = fieldSite(host, { dir: direction(0, 1 - 1e-9, 0.31) });
    const seamB = fieldSite(host, { dir: direction(0, 1 + 1e-9, 0.31) });
    for (const id of ['planet.currents', 'planet.tides', 'planet.iceSheet', 'planet.waveHeight', 'planet.waterTable']) {
      const f = fieldOf(id);
      const va = readField(f, seamA);
      const vb = readField(f, seamB);
      expect(va, id).not.toBeNull();
      if (typeof va === 'number' && typeof vb === 'number') {
        expect(Math.abs(va - vb), id).toBeLessThan(1e-5 * Math.max(1, Math.abs(va), Math.abs(vb)));
      } else {
        expect(va).toBe(vb);
      }
    }
  });
});
