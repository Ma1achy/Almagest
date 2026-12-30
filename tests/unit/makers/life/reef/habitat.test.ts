import { describe, expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import type { PlaceAsked, Spot, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import type { Common } from '../../../../../src/universe/common';
import { YEAR_S, steps } from '../../../../../src/universe/time/clock';
import type { WaterReading } from '../../../../../src/makers/land/waters/face';
import { len, sub, type Vector3 } from '../../../../../src/makers/life/flora/growth/kit';
import {
  OLD_REFERENCE_PROFILE,
  type PlacementWant,
  type SeaHabitat,
  bleachingAndAgeState,
  classifySubstrate,
  coverAtLocalSpot,
  coverAtSpot,
  ecologicalLiking,
  explainHabitat,
  habitatFromReadings,
  levelOfColony,
  profileSeaFloorPatch,
  readHabitatFromFaces,
  settlePatch,
} from '../../../../../src/makers/life/reef/habitat';
import { CORAL_RECORDS, CORALS, organismCatalog } from '../../../../../src/makers/life/reef/records';

function makeWaterReading(overrides: {
  bodyKind?: WaterReading['bodyKind'];
  surfacePresent?: boolean;
  depthM?: number;
  warmthK?: number;
  saltGKg?: number;
  calcite?: number;
  waveHeightM?: number;
  flowSpeedMS?: number;
  kdPerM?: number;
  visibleWm2?: number;
  surfaceShare?: number;
  ventActive?: boolean;
  ventStrength?: number;
  ventFluidK?: number;
  habitable?: boolean;
  shelter?: number;
} = {}): WaterReading {
  const depthM = overrides.depthM ?? 7;
  const warmthK = overrides.warmthK ?? 299.5;
  const kdPerM = overrides.kdPerM ?? 0.065;
  const surfacePresent = overrides.surfacePresent ?? true;
  const bodyKind = overrides.bodyKind ?? (surfacePresent ? 'sea' : 'none');
  const surfaceShare = overrides.surfaceShare ?? Math.exp(-kdPerM * depthM);
  const visibleWm2 = overrides.visibleWm2 ?? 420 * surfaceShare;
  const habitable = overrides.habitable ?? true;
  const base = {
    present: surfacePresent,
    surfacePresent,
    bodyKind,
    liquid: surfacePresent ? 'water' as const : null,
    liquidRecord: null,
    bedHeightM: -depthM,
    stillLevelM: 0,
    surfaceLevelM: 0,
    depthM,
    waterTableM: 0,
    aquiferDepthM: 0,
    flowEastMS: overrides.flowSpeedMS ?? 0.15,
    flowNorthMS: 0,
    flowUpMS: 0,
    flowSpeedMS: overrides.flowSpeedMS ?? 0.15,
    flowVectorBodyMS: [overrides.flowSpeedMS ?? 0.15, 0, 0] as Vector3,
    warmthK,
    saltGKg: overrides.saltGKg ?? 35,
    clearnessM: 1 / kdPerM,
    iceThicknessM: 0,
    iceCoverShare: 0,
    wave: {
      significantHeightM: overrides.waveHeightM ?? 1.3,
      peakPeriodS: 8,
      directionEast: -1,
      directionNorth: 0,
      breakingShare: (overrides.waveHeightM ?? 1.3) > 1.8 ? 0.6 : 0.1,
    },
    column: {
      depthM,
      clearanceAboveFloorM: 0,
      pressurePa: 101325 + 1025 * 9.81 * depthM,
      pressureBar: 1 + 0.1 * depthM,
      densityKgM3: 1025,
      warmthK,
      saltGKg: overrides.saltGKg ?? 35,
      oxygenShare: 0.9,
      calciteSaturation: overrides.calcite ?? 0.92,
      mixedLayerDepthM: 35,
      dailyClimbLayerDepthM: null,
      sealedByHighPressureIce: false,
      layer: 'mixed' as const,
      zone: overrides.ventActive ? 'hydrothermal-vent' as const : depthM > 200 ? 'mesopelagic' as const : 'epipelagic' as const,
      wildZone: overrides.ventActive ? 'vents' as const : 'shallows' as const,
      habitability: habitable
        ? { habitable: true as const, growsImagined: false }
        : { habitable: false as const, growsImagined: false as const, reason: 'boiled' as const },
      grownConditions: overrides.shelter !== undefined ? { shelter: overrides.shelter } : null,
      vent: {
        active: overrides.ventActive ?? false,
        strength: overrides.ventStrength ?? 0,
        fluidWarmthK: overrides.ventFluidK ?? 620,
        plumeWarmingK: overrides.ventActive ? 8 : 0,
      },
      optics: {
        totalVisibleWm2: visibleWm2,
        surfaceShare,
        minAttenuationPerM: kdPerM,
        bestWavelengthNm: 490,
      },
    },
    why: 'mock-water',
  };
  return base as unknown as WaterReading;
}

function makeReferenceHabitat(overrides: Partial<Parameters<typeof habitatFromReadings>[0]> = {}): SeaHabitat {
  return habitatFromReadings({
    seed: 5,
    address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A3' }),
    moment: steps(1_000_000),
    water: makeWaterReading(),
    imaginedLife: false,
    ...overrides,
  });
}

describe('reef habitat zonation, settlement, and dynamics', () => {
  const organisms = organismCatalog({
    imaginedLife: false,
    starWarmthK: 5772,
    bestWaterNm: 490,
    gravityMS2: 9.81,
    seed: 5,
  });
  const refHabitat = makeReferenceHabitat();
  const refPatch = profileSeaFloorPatch({
    seed: 5,
    line: OLD_REFERENCE_PROFILE,
    swell: { heightM: 1.3, periodS: 8, headingRad: Math.PI, bedDepthM: 12, gravityMS2: 9.81 },
    kdPerM: 0.065,
    spursM: 15,
    rough: 1,
    wanderM: 14,
    habitat: refHabitat,
  });
  const atX = (x: number, y = 3): Vector3 => refPatch.at(refPatch.alongForX(x), y, 0.3).p;
  const wantAt = (x: number, overrides: Partial<PlacementWant> = {}): PlacementWant => {
    const p = atX(x);
    return { eye: [p[0], p[1], p[2] + 3], look: p, fovDeg: 95, widthPx: 900, farM: 5, knobPx: 3, ...overrides };
  };

  it('produces emergent crest and deep-wall zones purely from light, flow, and slope', () => {
    const topCorals = (light: number, flow: number, steep: number): string[] =>
      CORAL_RECORDS
        .map(k => [k.name, ecologicalLiking(k, { light, flow, steep, warmthC: 26, salinityGKg: 35, calciteSaturation: 0.9 })] as const)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(entry => entry[0]);

    const crest = topCorals(0.95, 0.95, 0.05);
    const deep = topCorals(0.05, 0.15, 0.9);
    expect(crest).toContain('fingers');
    expect(deep).toContain('deep-plate');
    expect(crest).not.toContain('deep-plate');

    for (const coral of CORAL_RECORDS) {
      if (coral.traits.symbiotic) {
        expect(ecologicalLiking(coral, { light: 1e-4, flow: 0.4, steep: 0.5 })).toBeLessThan(1e-3);
      }
    }
    expect(ecologicalLiking(CORALS['sun-cups']!, { light: 0.02, flow: 0.55, steep: 0.95 })).toBeGreaterThan(0.1);
  });

  it('places eye-independent crowded colonies whose near cover matches far cover within 0.10 and Williams et al. 2013 bounds', () => {
    const w = wantAt(30);
    const settledA = settlePatch(refPatch, w, organisms);
    const settledB = settlePatch(refPatch, { ...w, eye: [w.eye[0] + 0.7, w.eye[1] + 0.4, w.eye[2] + 0.2] }, organisms);
    const seedsB = new Set(settledB.map(c => c.seed));
    const mid = settledA.filter(c => len(sub(c.p, w.look)) < 2 && c.sizeM > 0.25);
    expect(mid.length).toBeGreaterThan(10);
    expect(mid.filter(c => seedsB.has(c.seed)).length / mid.length).toBeGreaterThan(0.9);

    const sizes = settledA.map(c => c.sizeM).sort((a, b) => a - b);
    expect(sizes[Math.floor(0.97 * sizes.length)]! / sizes[Math.floor(0.05 * sizes.length)]!).toBeGreaterThan(4);
    const large = settledA.filter(c => c.sizeM > 0.2);
    const touching = large.filter(p =>
      large.some(q => q !== p && len(sub(q.p, p.p)) < 0.55 * (q.sizeM + p.sizeM)),
    ).length;
    expect(touching / large.length).toBeGreaterThan(0.5);

    let nearHits = 0;
    let farSum = 0;
    let samples = 0;
    for (const x of [22, 34, 48]) {
      const coralPlaced = settlePatch(refPatch, wantAt(x), organisms)
        .filter(c => c.record.traits.coverGroup === 'coral');
      const centre = atX(x);
      const gridN = 34;
      const radius = 2.2;
      for (let i = 0; i < gridN; i++) {
        for (let j = 0; j < gridN; j++) {
          const px = centre[0] - radius + (2 * radius * i) / gridN;
          const py = centre[1] - radius + (2 * radius * j) / gridN;
          samples++;
          if (coralPlaced.some(q => Math.hypot(q.p[0] - px, q.p[1] - py) < q.sizeM * 0.46)) nearHits++;
          if (i % 3 === 0 && j % 3 === 0) {
            farSum += 9 * coverAtLocalSpot(refPatch.spot(refPatch.alongForX(px), py), organisms).coralCover;
          }
        }
      }
    }
    nearHits /= samples;
    farSum /= samples;
    expect(Math.abs(nearHits - farSum)).toBeLessThan(0.10);

    let slopeCover = 0;
    for (let i = 0; i < 60; i++) {
      slopeCover += coverAtLocalSpot(refPatch.spot(refPatch.alongForX(15 + i * 0.7), i * 1.3), organisms).coralCover / 60;
    }
    expect(slopeCover).toBeGreaterThan(0.20);
    expect(slopeCover).toBeLessThan(0.74);
  });

  it('distinguishes coral reef, kelp forest, seagrass meadow, hydrothermal vent, deep drifters, and dry ground from physics alone', () => {
    const reef = coverAtSpot(makeReferenceHabitat({ water: makeWaterReading({ depthM: 7, warmthK: 300, waveHeightM: 1.2, shelter: 0 }) }));
    const kelp = coverAtSpot(makeReferenceHabitat({ water: makeWaterReading({ depthM: 9, warmthK: 285.5, waveHeightM: 1.4, shelter: 0.1 }), looseM: 0.01 }));
    const grass = coverAtSpot(makeReferenceHabitat({ water: makeWaterReading({ depthM: 3, warmthK: 294, waveHeightM: 0.35, flowSpeedMS: 0.08, shelter: 0.7 }), looseM: 0.6 }));
    const vent = coverAtSpot(makeReferenceHabitat({ water: makeWaterReading({ depthM: 2200, warmthK: 275.5, ventActive: true, ventStrength: 0.85, visibleWm2: 0, surfaceShare: 0 }) }));
    const pelagic = coverAtSpot(makeReferenceHabitat({ water: makeWaterReading({ depthM: 600, warmthK: 280, visibleWm2: 0, surfaceShare: 0 }) }));
    const dry = coverAtSpot(makeReferenceHabitat({ water: makeWaterReading({ surfacePresent: false, bodyKind: 'none', depthM: 0 }) }));
    const boiled = coverAtSpot(makeReferenceHabitat({ water: makeWaterReading({ depthM: 15, warmthK: 390, habitable: false }) }));

    expect(reef.community).toBe('coral-reef');
    expect(reef.coralCover).toBeGreaterThan(0.2);
    expect(kelp.community).toBe('kelp-forest');
    expect(kelp.kelpCover).toBeGreaterThan(0.4);
    expect(kelp.coralCover).toBeLessThan(0.05);
    expect(grass.community).toBe('seagrass-meadow');
    expect(grass.seagrassCover).toBeGreaterThan(0.4);
    expect(vent.community).toBe('hydrothermal-vent');
    expect(vent.ventCover).toBeGreaterThan(0.5);
    expect(pelagic.community).toBe('pelagic-drifters');
    expect(dry.community).toBe('dry');
    expect(boiled.community).toBe('barren-seafloor');
  });

  it('models deterministic bleaching under heat stress, higher boulder resistance, recovery over time, and substrate shift', () => {
    const healthyHab = makeReferenceHabitat({ stressOverrideDhw: 0 });
    const hotHab = makeReferenceHabitat({ stressOverrideDhw: 10.5 });
    const stag = CORALS.staghorn!;
    const boulder = CORALS.boulder!;
    const sunCups = CORALS['sun-cups']!;

    const hStag = bleachingAndAgeState(healthyHab, 42, stag);
    const bStag = bleachingAndAgeState(hotHab, 42, stag);
    const bBoulder = bleachingAndAgeState(hotHab, 42, boulder);
    const bSun = bleachingAndAgeState(hotHab, 42, sunCups);

    expect(hStag.bleachShare).toBe(0);
    expect(hStag.phase).toBe('healthy');
    expect(bStag.bleachShare).toBeGreaterThan(0.7);
    expect(bStag.phase).toBe('bleached');
    expect(bBoulder.bleachShare).toBeLessThan(bStag.bleachShare);
    expect(bSun.bleachShare).toBe(0);

    const habYearA = makeReferenceHabitat({ moment: steps(0) });
    const habYearB = makeReferenceHabitat({ moment: steps(3.2 * YEAR_S) });
    expect(bleachingAndAgeState(habYearA, 99, stag)).toEqual(bleachingAndAgeState(habYearA, 99, stag));
    expect(bleachingAndAgeState(habYearA, 99, stag).ageYears).not.toBe(bleachingAndAgeState(habYearB, 99, stag).ageYears);

    const phasesSeen = new Set<string>();
    for (let month = 0; month < 84; month += 2) {
      const habT = makeReferenceHabitat({ moment: steps((month / 12) * YEAR_S) });
      phasesSeen.add(bleachingAndAgeState(habT, 42, stag).phase);
    }
    expect(phasesSeen.has('healthy') || phasesSeen.has('recovering')).toBe(true);
    expect(phasesSeen.has('stressed') || phasesSeen.has('bleached')).toBe(true);

    let shiftedCount = 0;
    for (let i = 0; i < 12; i++) {
      const subHealthy = classifySubstrate(5, 0.065, [24 + i * 1.1, 3 + i * 0.7, -6], [0, 0, 1], -0.2, 0, 0);
      const subBleached = classifySubstrate(5, 0.065, [24 + i * 1.1, 3 + i * 0.7, -6], [0, 0, 1], -0.2, 0, 0.9);
      if (subHealthy[1][0] !== subBleached[1][0]) shiftedCount++;
    }
    const subDeep = classifySubstrate(5, 0.065, [0, 0, -2200], [0, 0, 1], -3, 0, 0);
    expect(subDeep[0]).toBeGreaterThanOrEqual(7);
    expect(shiftedCount).toBeGreaterThan(3);

    const levelNear = levelOfColony(
      { record: stag, p: [0, 0, -6], n: [0, 0, 1], sizeM: 0.6, seed: 1, spinRad: 0, env: { light: 0.5, flow: 0.4 }, alongM: 0, acrossM: 0 },
      { eye: [0, 0, -5.2], look: [0, 0, -6], fovDeg: 60, widthPx: 1600 },
    );
    const levelFar = levelOfColony(
      { record: stag, p: [0, 0, -6], n: [0, 0, 1], sizeM: 0.6, seed: 1, spinRad: 0, env: { light: 0.5, flow: 0.4 }, alongM: 0, acrossM: 0 },
      { eye: [0, 0, 35], look: [0, 0, -6], fovDeg: 60, widthPx: 1600 },
    );
    expect(levelNear).toBeLessThan(levelFar);
  });

  it('reads faces through Take, reports missing optional faces honestly, and fails cleanly when waters is not in yet', async () => {
    const asked: PlaceAsked = { address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A3' }), moment: steps(86400) };
    const spot: Spot = { direction: [1, 0, 0], cellM: 10 };
    const how: Common = { imagined: 0, peoples: 0 };

    const missingWaters: Take = async face => failed({ kind: 'not-in-yet', face, asker: 'reef' });
    const resMissing = await readHabitatFromFaces(missingWaters, asked, spot, 123, how);
    expect(resMissing.ok).toBe(false);
    if (!resMissing.ok) expect(resMissing.error.kind).toBe('not-in-yet');

    const waterReading = makeWaterReading({ depthM: 8, warmthK: 300 });
    const partialTake = (async (face: string) => {
      if (face === 'waters') {
        return succeeded({
          of: async () => succeeded({ at: () => succeeded(waterReading) }),
        });
      }
      return failed({ kind: 'not-in-yet', face, asker: 'reef' });
    }) as Take;
    const resPartial = await readHabitatFromFaces(partialTake, asked, spot, 123, how);
    expect(resPartial.ok).toBe(true);
    if (resPartial.ok) {
      expect(resPartial.value.submerged).toBe(true);
      expect(resPartial.value.imaginedLife).toBe(false);
      expect(resPartial.value.missingFaces.map(m => m.face)).toEqual([
        'climate', 'ground', 'life', 'light', 'substances',
      ]);
      const why = explainHabitat(
        resPartial.value,
        coverAtSpot(resPartial.value),
        bleachingAndAgeState(resPartial.value, 1),
      );
      expect(why.community).toBe('coral-reef');
      expect(why.missing.length).toBe(5);
    }
  });
});
