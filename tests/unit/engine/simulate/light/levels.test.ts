import { describe, it, expect } from 'vitest';
import {
  type TownRecord,
  decomposeTownDistricts,
  compareLevelsAcrossBands,
  type GroundPatchRecord,
  decomposeGroundTile,
  type LivingBodyRecord,
  decomposeCanopyStand,
  gives,
  TWELVE_BANDS,
  bandByName,
  frameLookFeed,
  starTreeFeed,
  bandFromUm,
  telescopeFeed,
  type AirWindowsRecord,
  sensesFeed,
  lifeWebFeed,
  type StarCoronaRecord,
  type WorldDayNightRecord,
  type SwarmRecord,
  civilisationsFeed,
  LIGHT_SPEED_M_S,
  blackBodySurfaceWatts,
  STEFAN_BOLTZMANN_W_M2_K4,
  inspectPointerSpectrum,
  showcaseTwelveBands,
  askLightVerb,
  buildGivesReading,
  buildTakesReading,
} from '../../../../../src/makers/shared/emission-reflection/index';
import { type Moment, steps } from '../../../../../src/universe/time/clock';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';
import { nowIn } from '../../../../../src/universe/time/now';
import { NONE } from '../../../../../src/universe/common';
import { type Body, AU, SUN_M, SUN_KG, SUN_K, EARTH_KG, EARTH_M } from '../../../../../src/universe/systems/record';
import { engineSubstanceTakes, engineSubstanceThermalGives, carriedLampGives } from '../../../../../src/engine/simulate/light/matter-spectrum';
import { valueOf } from '../../../names/value';
import { earth } from '../../../makers/shared/happenings/earth';
import { fromBody } from '../../../../../src/makers/land/planet-sites/living/record';
import { FieldSource, fieldSite } from '../../../../../src/search/field/site';
import { lightFields } from '../../../../../src/search/field/space/light';

describe('level consistency, BASE.md clock/order determinism, feeds, bridge and planted faults', () => {
  it('makes far sums equal near sums across all 12 bands for town districts, ground tiles and canopy stands', () => {
    const town: TownRecord = {
      kind: 'towns',
      address: 'town:metro',
      areaM2: 4e7,
      population: 200000,
      ambientTemperatureK: 288,
      beaconWatts: 5000,
      incidentIrradianceWm2: 240,
    };
    const districts = decomposeTownDistricts(town, 5).map(d => ({ address: d }));
    const townCmp = compareLevelsAcrossBands(town, districts, 0n);
    expect(townCmp.ok && townCmp.value.maxRelativeDifference).toBeLessThan(1e-12);

    const ground: GroundPatchRecord = {
      kind: 'ground',
      address: 'ground:tile',
      areaM2: 16,
      material: 'granite',
      temperatureK: 295,
      incidentIrradianceWm2: 450,
    };
    const subGround = decomposeGroundTile(ground, 4).map(g => ({ address: g }));
    const groundCmp = compareLevelsAcrossBands(ground, subGround, 0n);
    expect(groundCmp.ok && groundCmp.value.maxRelativeDifference).toBeLessThan(1e-12);

    const canopy: LivingBodyRecord = {
      kind: 'living-bodies',
      address: 'canopy:stand',
      organism: 'plant-canopy',
      areaM2: 25,
      temperatureK: 292,
      bioluminescenceW: 0.05,
      incidentIrradianceWm2: 380,
    };
    const trees = decomposeCanopyStand(canopy, 5).map(c => ({ address: c }));
    const canopyCmp = compareLevelsAcrossBands(canopy, trees, 0n);
    expect(canopyCmp.ok && canopyCmp.value.maxRelativeDifference).toBeLessThan(1e-12);
  });

  it('produces bit-identical answers regardless of clock jump vs 32/256 Hz stepping or query order', () => {
    const targetMoment: Moment = steps(12);
    let m32: Moment = 0n;
    for (let i = 0; i < 12 * 32; i++) {
      m32 += steps(1 / 32);
      if (i % 64 === 0) gives('sample:star:17', m32, TWELVE_BANDS[5]!, { seed: 42 });
    }
    let m256: Moment = 0n;
    for (let i = 0; i < 12 * 256; i++) m256 += steps(1 / 256);
    expect(m32).toBe(targetMoment);
    expect(m256).toBe(targetMoment);

    const sky = openCatalogue({ seed: 42 });
    const at = sky.search({ eta: nowIn(NONE).eta, logStars: [9.5, 12], satellite: false, reach: 60 }, { cell: [0, 0, 0], offset: [0, 0, 0] }, 1)[0]!;
    const realGalaxy = `galaxy:${[at.level, ...at.cell, ...at.path].join('/')}`;
    expect(gives(realGalaxy, targetMoment, TWELVE_BANDS[5]!, { seed: 42 }).ok).toBe(true);
    const targets = ['sample:star:17', 'sample:dead-star:pulsar', realGalaxy, 'sample:world:earth', 'sample:town:80000'] as const;
    const forward = targets.flatMap(t =>
      TWELVE_BANDS.map(b => {
        const r = gives(t, targetMoment, b, { seed: 42 });
        return r.ok ? r.value.totalWatts : -1;
      }),
    );

    const steppedReverse = [...targets]
      .reverse()
      .flatMap(t =>
        [...TWELVE_BANDS].reverse().map(b => {
          const r = gives(t, m32, b, { seed: 42 });
          return r.ok ? r.value.totalWatts : -1;
        }),
      )
      .reverse();

    expect(steppedReverse).toEqual(forward);
  });

  it('serves downstream feeds, engine substances, carried lamps, askLightVerb and register fields', async () => {
    const vis = bandByName('visible');
    expect(vis.ok).toBe(true);
    if (!vis.ok) return;

    const frame = frameLookFeed(vis.value);
    expect(frame.unitWm2SrHz).toBeCloseTo(3.631e-32, 40);
    expect(frame.whiteWm2SrHz).toBeGreaterThan(1e-12);

    const st = starTreeFeed('sample:star:7', 10 * 3.08567758e16, [0, 0, 1], 0n, vis.value);
    expect(st.ok && st.value.abMagnitude !== null && Number.isFinite(st.value.abMagnitude)).toBe(true);

    const fuvObs = bandFromUm(0.45, 0.55, 'high-z-lyman');
    expect(fuvObs.ok).toBe(true);
    if (fuvObs.ok) {
      const telZ0 = telescopeFeed('sample:galaxy:spiral', 3e23, 0, 6.5, 0n, fuvObs.value);
      const telZ5 = telescopeFeed('sample:galaxy:spiral', 3e23, 5.2, 6.5, 0n, fuvObs.value);
      expect(telZ0.ok && telZ5.ok).toBe(true);
      if (telZ0.ok && telZ5.ok) {
        expect(telZ5.value.igmTransmission).toBeLessThan(telZ0.value.igmTransmission);
        expect(telZ0.value.collectedPhotonsPerS).toBeGreaterThan(0);
      }
    }

    const sunCand = [{ id: 'sun', address: 'sample:star:7', positionAt: [0, 0, AU] as const, radiusM: SUN_M }];
    const earthAir: AirWindowsRecord = {
      kind: 'air-windows',
      address: 'air:earth',
      areaM2: 1,
      surfacePressurePa: 101325,
      observerAltitudeM: 0,
      gravityMS2: 9.80665,
      temperatureK: 288,
      gases: { o2: 0.21, co2: 0.0004 },
      wetSurface: true,
    };
    const senses = sensesFeed({ observerPositionM: [0, 0, 0], observerNormal: [0, 0, 1], airAbove: earthAir, moment: 0n, candidates: sunCand });
    const lifeGround = lifeWebFeed({ observerPositionM: [0, 0, 0], observerNormal: [0, 0, 1], airAbove: earthAir, moment: 0n, candidates: sunCand });
    const lifeSpace = lifeWebFeed({ observerPositionM: [0, 0, 0], moment: 0n, candidates: sunCand });
    expect(senses.ok && senses.value.photopicLux).toBeGreaterThan(20000);
    expect(lifeGround.ok && lifeGround.value.ppfdUmolM2S).toBeGreaterThan(500);
    expect(lifeGround.ok && lifeSpace.ok && lifeGround.value.uvc100To280Wm2).toBeLessThan(1e-3 * (lifeSpace.ok ? lifeSpace.value.uvc100To280Wm2 : 0));

    const star: StarCoronaRecord = {
      kind: 'stars-and-corona',
      address: 'civ:star',
      seed: 3,
      massKg: SUN_KG,
      radiusM: SUN_M,
      temperatureK: SUN_K,
      rotationDayS: 25 * 86400,
      ageGyr: 4.6,
      metalsDex: 0,
    };
    const world: WorldDayNightRecord = {
      kind: 'worlds-day-night',
      address: 'civ:world',
      seed: 3,
      worldMake: 'sea',
      massKg: EARTH_KG,
      radiusM: EARTH_M,
      warmthK: 288,
      pressurePa: 101325,
      rotationDayS: 86400,
      ageGyr: 4.5,
      starTemperatureK: SUN_K,
      starRadiusM: SUN_M,
      starDistanceM: AU,
      nightCityPowerW: 5e12,
    };
    const swarm: SwarmRecord = {
      kind: 'swarms',
      address: 'civ:swarm',
      coverageFraction: 0.25,
      orbitRadiusM: AU,
      starTemperatureK: SUN_K,
      starRadiusM: SUN_M,
      beaconWatts: 1e12,
    };
    const mid = TWELVE_BANDS.find(x => x.id === 'mid-ir')!;
    const civ = civilisationsFeed({
      systemAddress: 'civ:sys',
      star,
      worlds: [world],
      swarm,
      observerDistanceM: 10 * LIGHT_SPEED_M_S,
      observerMoment: steps(1000),
    });
    expect(civ.ok).toBe(true);
    if (civ.ok) {
      expect(civ.value.lightLagS).toBeCloseTo(10, 5);
      expect(civ.value.opticalDeficitShare).toBeGreaterThan(0.2);
      const hot = blackBodySurfaceWatts;
      const midIr = (k: number) => hot(mid, k, 1).watts / (STEFAN_BOLTZMANN_W_M2_K4 * k ** 4);
      const collectorK = (star.radiusM ** 2 * star.temperatureK ** 4 / (1.75 * AU * AU)) ** 0.25;
      const byLaw = 0.75 + 0.25 * midIr(collectorK) / midIr(star.temperatureK);
      expect(civ.value.midIrExcessRatio / byLaw).toBeGreaterThan(0.85);
      expect(civ.value.midIrExcessRatio / byLaw).toBeLessThan(1.15);
      expect(civ.value.beacon1420FluxWm2).toBeGreaterThan(0);
    }

    const goldTakes = engineSubstanceTakes('gold', vis.value);
    const leafTakes = engineSubstanceTakes('leaf tissue', vis.value, 0.0002);
    const goldHeat = engineSubstanceThermalGives('gold', 350, 1, 0n, bandByName('mid-ir').ok ? (bandByName('mid-ir') as { ok: true; value: typeof vis.value }).value : vis.value);
    const lampOn = carriedLampGives({ torch: { degrees: 24, lumens: 900, kelvin: 4500 } }, 0n, vis.value);
    const lampOff = carriedLampGives({}, 0n, vis.value);
    expect(goldTakes.ok && goldTakes.value.reflected).toBeGreaterThan(0.4);
    expect(leafTakes).toMatchObject({ ok: true });
    expect(leafTakes.ok && leafTakes.value.spread + leafTakes.value.letThrough).toBeGreaterThan(0);
    expect(goldHeat.ok && goldHeat.value.totalWatts).toBeGreaterThan(0);
    expect(lampOn.ok && lampOn.value.byDirection.beamed).toBeGreaterThan(0);
    expect(lampOff.ok && lampOff.value.darkBecause).toMatch(/^Dark, because /);

    const ptr = inspectPointerSpectrum('sample:world:earth', 0n);
    const show = showcaseTwelveBands(1, 0n);
    expect(ptr.ok && ptr.value.bands).toHaveLength(12);
    expect(show.ok && show.value.town.totalWatts).toBeGreaterThan(0);

    const verbShow = await askLightVerb({ args: ['showcase'], flags: {}, seed: 1, moment: 0n, address: null });
    const verbPtr = await askLightVerb({ args: ['pointer', 'sample:town:50000'], flags: { band: 'mid-ir' }, seed: 1, moment: 0n, address: null });
    const verbBad = await askLightVerb({ args: ['unknown-subverb'], flags: {}, seed: 1, moment: 0n, address: null });
    expect(verbShow.ok).toBe(true);
    expect(verbPtr.ok).toBe(true);
    expect(verbBad.ok).toBe(false);

    const sky = openCatalogue({ seed: 1 }), eta = nowIn(NONE).eta;
    const at = sky.search({ eta, logStars: [9.5, 12], satellite: false, reach: 60 }, { cell: [0, 0, 0], offset: [0, 0, 0] }, 1)[0]!;
    const system = earth();
    system.spec.seed = 1;
    const sun: Body = {
      ...system.bodies[0]!, id: 'a', seed: 1, mass: SUN_KG, radius: SUN_M, temperature: SUN_K, day: 25 * 86400,
    };
    const earthBody = system.bodies[1]!;
    const body: Body = {
      ...earthBody, id: 'p1', about: sun.id, seed: 2, make: 'sea', mass: EARTH_KG, radius: EARTH_M,
      warmth: 288, air: 101325, day: 86400, tide: 0, orbit: { ...earthBody.orbit!, a: AU },
    };
    system.bodies = [sun, body];
    const planet = fromBody(body, 2, system.spec.age);
    planet.gases = { o2: 0.21, co2: 0.0004 };
    const host = new FieldSource(1).host({ ticks: '0', galaxy: at });
    const site = fieldSite({
      ...host,
      record: () => valueOf(sky.recordNow(at, eta)),
      sun: () => sun,
      system: () => system,
      body: () => body,
      planet: () => planet,
    }, { altitudeM: 0 });
    expect(lightFields.length).toBeGreaterThanOrEqual(18);
    for (const f of lightFields) {
      const val = f.sample!(site);
      expect(val !== null && Number.isFinite(val), f.id).toBe(true);
    }
  });

  it('catches a planted silent dark and a broken partition', () => {
    const vis = bandByName('visible');
    expect(vis.ok).toBe(true);
    if (!vis.ok) return;

    const plantedSilent = buildGivesReading({
      address: 'planted:silent',
      family: 'ground',
      band: vis.value,
      moment: 0n,
      areaM2: 1,
      parts: [],
    });
    expect(plantedSilent.ok).toBe(false);
    if (!plantedSilent.ok) expect(plantedSilent.error.kind).toBe('silent-dark');

    const plantedPartition = buildTakesReading({
      address: 'planted:partition',
      family: 'ground',
      band: vis.value,
      reflected: 0.5,
      letThrough: 0.4,
      swallowed: 0.4,
      spread: 0,
      opticalDepth: 1,
      basis: 'theory',
      source: 'planted test',
      reason: 'planted bad sum',
    });
    expect(plantedPartition.ok).toBe(false);
    if (!plantedPartition.ok) expect(plantedPartition.error.kind).toBe('broken-partition');
  });
});
