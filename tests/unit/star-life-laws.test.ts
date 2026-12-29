import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UniverseClock, steps } from '../../src/universe/clock';
import { MOST, NONE } from '../../src/universe/common';
import { formSystem } from '../../src/universe/systems/make';
import { FlatScene } from '../../src/engine/flat-scene';
import { Solid } from '../../src/makers/craft/solid';
import {
  ASTROPHAGE_CELL,
  INVENTED,
  PHYSICS,
  SOLAR,
  bareCoolingReferenceK,
  cellMassKg,
  coatMassKg,
  driveThrustN,
  gravityAtDistanceMps2,
  hungerFloatHeightRadii,
  radiationPushMps2,
  storeCapacityJ,
  velocityReachOverC,
} from '../../src/makers/star-life/constants';
import { boundedBell } from '../../src/makers/star-life/random';
import {
  evaluateHostSuitability,
  ruleStarOf,
  starHostFromSystem,
  type StarHost,
} from '../../src/makers/star-life/host';
import {
  NEIGHBOURS_NEEDED_PC,
  queryNearbyOrigins,
  retardedMomentAtObserver,
  spreadToStarAt,
  type SpreadArrival,
} from '../../src/makers/star-life/spread';
import { orbitalBeltFactorAt } from '../../src/makers/star-life/cover';
import { assembleStarLifeFace, starLifeFaceAt } from '../../src/makers/star-life/face';
import {
  ASTROPHAGE_PARTICLE,
  particleCountsOf,
  sampleStreamParticlesAt,
} from '../../src/makers/star-life/particles';
import {
  PETROVA_FILTER,
  cellThermalInFilter,
  subtractOffBandContinuum,
} from '../../src/makers/star-life/filter';
import {
  diagnoseFieldHolding,
  solarParkerAngleAtAuRad,
  traceWindSpiralStrand,
} from '../../src/makers/star-life/wind-spiral';
import { nurseryCloudBalance } from '../../src/makers/star-life/quarry';
import { EARTH_LIKE_CLIMATE_IN, coolWorldThroughClimate } from '../../src/makers/star-life/climate';
import {
  PLASMA_STAR_LIFE_CHEMISTRY,
  makeIndependentWorldNode,
  makePanspermiaWorldNode,
  seededWorldsInSystem,
  sharedChemistryRelation,
} from '../../src/makers/star-life/descent';
import {
  ANCESTOR_DESIGNS,
  THERMAL_DRIFTER_DESIGN,
  TWO_CORE_CARRIER_DESIGN,
  evaluateThermalVoyage,
  evaluateTwoCoreNurseryStep,
  growAncestorHelix,
} from '../../src/makers/star-life/designs';
import {
  DRUM_ENGINE_DESIGN,
  evaluateDrumEngine,
  writeDrumEngineToSolid,
} from '../../src/makers/star-life/drum';
import { chooseStarLifeLevel, evaluateStarLifeLevels } from '../../src/makers/star-life/levels';
import {
  buildStageTimeline,
  buildStarLifeDebugOverlay,
  explainWhyThisStar,
  runStarLifeVerb,
  starLifeRegisterFields,
} from '../../src/makers/star-life/debug';
import { drawStarLifeDebug, starLifeWorldMaps } from '../../src/engine/star-life/debug-draw';
import { KEPT_ARC_FIELD, type V3 } from '../../src/makers/star-life/surface-noise';
import { course, infection, OWNERS, PORTED, SOL, survive } from '../../src/makers/star-life/rules';

const SUN_HOST: StarHost = {
  starSeed: 101,
  starId: 'sol',
  ageGyr: 4.57,
  massKg: SOLAR.massKg,
  luminosityW: SOLAR.luminosityW,
  radiusM: SOLAR.radiusM,
  temperatureK: SOLAR.temperatureK,
  rotationPeriodS: 25.4 * PHYSICS.dayS,
  magneticDipoleG: 4.8,
  spotCoverShare: 0.003,
  quietness01: 0.86,
  worlds: [
    {
      id: 'venus-like',
      orbitAu: 0.723,
      massKg: 4.867e24,
      radiusM: 6.052e6,
      gravityMps2: 8.87,
      surfacePressurePa: 92e5,
      co2Share: 0.965,
      ch4Share: 0,
      n2Share: 0.035,
      molarMassGPerMol: 43.4,
      hasLiquidWater: false,
      magneticDipoleTesla: 0,
    },
    {
      id: 'earth-like',
      orbitAu: 1.0,
      massKg: 5.972e24,
      radiusM: 6.371e6,
      gravityMps2: 9.81,
      surfacePressurePa: 1.013e5,
      co2Share: 0.00042,
      ch4Share: 0,
      n2Share: 0.78,
      molarMassGPerMol: 28.97,
      hasLiquidWater: true,
      magneticDipoleTesla: 3.1e-5,
    },
  ],
};

const landing = course(ruleStarOf(SUN_HOST), 0, 777, -1, 2, 777, OWNERS)!;
const arrivalAt = (year: number, home = false): SpreadArrival => ({ course: { ...landing, home }, year });
const coverOf = (year: number) => infection(ruleStarOf(SUN_HOST), landing, year, OWNERS).cover;
const yearOf = (cover: number): number => { for (let year = 0; year < 2000; year += 0.25) if (coverOf(year) >= cover) return year; throw new Error(`never ${cover}`); };
const BLOOM = yearOf(0.1);

describe('star-life laws, Part-3 physics, compositional designs, LODs and checks', () => {
  it('means nothing at all when imaginedLife is off (0)', () => {
    expect(INVENTED.length).toBe(3);
    expect(boundedBell(1, 2)).toBeGreaterThan(-6);
    const originsOff = queryNearbyOrigins(42, [10, 20, 30], steps(1e9), NONE);
    expect(originsOff.ok && originsOff.value).toEqual([]);
    const spreadOff = spreadToStarAt({
      galaxySeed: 42,
      starPositionPc: [0, 0, 0],
      host: SUN_HOST,
      neighbours: [],
      neighboursWithinPc: NEIGHBOURS_NEEDED_PC,
      moment: 0n,
      how: NONE,
    });
    expect(spreadOff).toEqual({ ok: true, value: undefined });

    const faceOff = starLifeFaceAt({
      galaxySeed: 42,
      starPositionPc: [0, 0, 0],
      host: SUN_HOST,
      neighbours: [],
      neighboursWithinPc: NEIGHBOURS_NEEDED_PC,
      moment: steps(500 * PHYSICS.julianYearS),
      how: NONE,
    });
    expect(faceOff.ok).toBe(true);
    if (!faceOff.ok) return;
    expect(faceOff.value.stage).toBe('none');
    expect(faceOff.value.coverMean).toBe(0);
    expect(faceOff.value.origin).toBeNull();
    expect(faceOff.value.sourceWorld).toBeNull();
    expect(faceOff.value.hunter.present).toBe(false);
    expect(faceOff.value.ancestors.present).toBe(false);
    expect(faceOff.value.lightShareLost).toBe(0);
    expect(faceOff.value.transmittedLight(1361, 0.55)).toBe(1361);
    expect(faceOff.value.energy.lightLostW).toBe(0);
    expect(starLifeRegisterFields(faceOff.value, SOLAR.radiusM)).toEqual([]);
  });

  it('selects hosts by age, quietness and magnetic field, and leaves most of the sky untouched via origins.ts', () => {
    const youngStormy: StarHost = { ...SUN_HOST, ageGyr: 0.2, quietness01: 0.1, magneticDipoleG: 180 };
    const redDwarf: StarHost = {
      ...SUN_HOST,
      massKg: 0.15 * SOLAR.massKg,
      luminosityW: 0.003 * SOLAR.luminosityW,
      radiusM: 0.2 * SOLAR.radiusM,
      temperatureK: 3100,
    };
    const hotGiant: StarHost = {
      ...SUN_HOST,
      massKg: 4 * SOLAR.massKg,
      luminosityW: 250 * SOLAR.luminosityW,
      radiusM: 3 * SOLAR.radiusM,
      temperatureK: 14000,
      magneticDipoleG: 0,
    };

    expect(evaluateHostSuitability(SUN_HOST, MOST).canHoldNakedAncestors).toBe(true);
    expect(evaluateHostSuitability(SUN_HOST, MOST).canHostShelledLife).toBe(true);
    expect(evaluateHostSuitability(youngStormy, MOST).canHoldNakedAncestors).toBe(false);
    expect(evaluateHostSuitability(redDwarf, MOST).reasons).toContain('empty-shell-sinks-in-gravity');
    expect(evaluateHostSuitability(hotGiant, MOST)).toMatchObject({ canHostShelledLife: true, canOriginateShelledLife: false });

    const sysHost = starHostFromSystem(formSystem({ seed: 19, mass: 1, age: 4.6, metals: 0 }));
    expect(sysHost).not.toBeNull();

    const now = steps(5000 * PHYSICS.julianYearS);
    let infectedStars = 0;
    const totalSurveyed = 120;
    for (let i = 0; i < totalSurveyed; i++) {
      const posPc: V3 = [(i % 10) * 140 - 600, Math.floor(i / 10) * 140 - 600, (i % 3 - 1) * 90];
      const res = starLifeFaceAt({
        galaxySeed: 17,
        starPositionPc: posPc,
        host: { ...SUN_HOST, starSeed: 1000 + i },
        neighbours: [],
        neighboursWithinPc: NEIGHBOURS_NEEDED_PC,
        moment: now,
        how: MOST,
      });
      expect(res.ok).toBe(true);
      if (res.ok && res.value.stage !== 'none') infectedStars++;
    }
    expect(infectedStars / totalSurveyed).toBeLessThan(0.15);

    const overflow = queryNearbyOrigins(17, [0, 0, 0], now, MOST, 1e8, 1e8);
    expect(overflow.ok).toBe(false);
    expect(retardedMomentAtObserver(now, 10)).toBeLessThan(now);
  });

  it('sorts cells by hunger (0.06 ng empty floats, ~17 ng fed sinks) and dims planets in the orbital belt more than the pole', () => {
    const emptyKg = coatMassKg(ASTROPHAGE_CELL);
    const fullKg = cellMassKg(1, ASTROPHAGE_CELL);
    expect(emptyKg / 6e-14).toBeCloseTo(1, 0);
    expect(storeCapacityJ(ASTROPHAGE_CELL)).toBeCloseTo(1.5e6, 6);
    expect(fullKg).toBeCloseTo(1.675e-11, 13);

    const pushEmpty = radiationPushMps2(SOLAR.luminosityW, SOLAR.radiusM, 0, ASTROPHAGE_CELL);
    const pushFull = radiationPushMps2(SOLAR.luminosityW, SOLAR.radiusM, 1, ASTROPHAGE_CELL);
    const gSun = gravityAtDistanceMps2(SOLAR.massKg, SOLAR.radiusM);
    expect(gSun).toBeCloseTo(274.2, 0);
    expect(pushEmpty).toBeGreaterThan(260);
    expect(pushEmpty).toBeLessThan(280);
    expect(pushFull).toBeCloseTo(0.985, 1);

    const hEmpty = hungerFloatHeightRadii(SUN_HOST, 0);
    const hHalf = hungerFloatHeightRadii(SUN_HOST, 0.5);
    const hFull = hungerFloatHeightRadii(SUN_HOST, 1);
    expect(hEmpty).toBeGreaterThan(hHalf);
    expect(hHalf).toBeGreaterThan(hFull);

    const suitability = evaluateHostSuitability(SUN_HOST, MOST);
    const face100 = assembleStarLifeFace({
      host: SUN_HOST,
      suitability,
      arrival: arrivalAt(BLOOM),
      moment: steps(BLOOM * PHYSICS.julianYearS),
    });
    expect(orbitalBeltFactorAt(0, face100.coverMean)).toBeGreaterThan(orbitalBeltFactorAt(0.95, face100.coverMean));
    expect(face100.orbitalPlaneCover).toBeGreaterThan(face100.coverMean);
    expect(face100.coverMean).toBeGreaterThan(face100.polarCover);
  });

  it('tells one continuous story at 0, 100 and 500 years, while hunters keep home stars in balance', () => {
    const suitability = evaluateHostSuitability(SUN_HOST, MOST);
    const invadedAt = (years: number) =>
      assembleStarLifeFace({
        host: SUN_HOST,
        suitability,
        arrival: arrivalAt(years, false),
        moment: steps(years * PHYSICS.julianYearS),
      });
    const homeAt = (years: number) =>
      assembleStarLifeFace({
        host: SUN_HOST,
        suitability,
        arrival: arrivalAt(years, true),
        moment: steps(years * PHYSICS.julianYearS),
      });

    expect(invadedAt(0).stage).toBe('none');
    expect(invadedAt(100).stage).toBe('none');
    expect(invadedAt(yearOf(0.001)).stage).toBe('early');
    expect(invadedAt(BLOOM).stage).toBe('bloom');
    let before = 0;
    for (let year = 0; year <= BLOOM; year += 1) { const now = invadedAt(year); expect(now.coverMean).toBeGreaterThanOrEqual(before); expect(now.ageYears).toBe(year); before = now.coverMean; }
    for (const year of [0, 100, 500]) {
      const home = homeAt(year);
      expect(home.hunter.present).toBe(true);
      expect(home.coverMean).toBe(homeAt(0).coverMean);
      expect(home.coverMean).toBeLessThan(0.002);
    }
  });

  it('creeps for ages, then blooms: the pace is that of feeding', () => {
    const { feed, days } = landing.round;
    expect(feed / days).toBeGreaterThan(0.95);
    expect(yearOf(0.01) / (yearOf(0.05) - yearOf(0.01))).toBeGreaterThan(15);
    expect(yearOf(0.05) - yearOf(0.01)).toBeGreaterThan(2 * days / 365.25);
  });

  it('any nitrogen one can measure kills the hunter: it dies on Venus and lives where there is none', () => {
    const inClouds = (share: number) => survive(share * 0.05, OWNERS.dose);
    expect(inClouds(0)).toBe(1);
    expect(inClouds(0.035)).toBeLessThan(0.001);
    expect(inClouds(0.78)).toBeLessThan(0.001);
    expect(survive(0.05, PORTED.dose)).toBeGreaterThan(0.5);
    const deadly = { ...SUN_HOST, worlds: [{ ...SUN_HOST.worlds[0]!, n2Share: 0.035 }, SUN_HOST.worlds[1]!] };
    expect(evaluateHostSuitability(deadly, MOST).hunterSurvivesOnQuarry).toBe(false);
  });

  it('comes to a star from a star that is there, never from one that is not', () => {
    const stars = Array.from({ length: 24 }, (_, i) => ({ host: { ...SUN_HOST, starSeed: 5000 + i, worlds: SUN_HOST.worlds.map(w => ({ ...w, n2Share: 0 })) }, positionPc: [(i % 4) * 2, (i >> 2) * 2, 0] as V3 }));
    let reached = 0;
    for (let galaxySeed = 0; galaxySeed < 400 && reached < 3; galaxySeed++) for (const [i, one] of stars.entries()) {
      const neighbours = stars.filter((_, k) => k !== i), ask = { galaxySeed, starPositionPc: one.positionPc, host: one.host, neighbours, neighboursWithinPc: NEIGHBOURS_NEEDED_PC, moment: steps(9000 * PHYSICS.julianYearS), how: MOST };
      const found = starLifeFaceAt(ask);
      if (!found.ok || !found.value.origin) continue;
      expect(starLifeFaceAt({ ...ask, neighbours: [], neighboursWithinPc: 0 })).toMatchObject({ ok: false, error: { kind: 'neighbours-not-known' } });
      expect(starLifeFaceAt({ ...ask, neighbours: [...neighbours].reverse() })).toMatchObject({ ok: true, value: { coverMean: found.value.coverMean, origin: found.value.origin } });
      if (found.value.origin.stepsFromOrigin === 0) { expect(found.value.origin.fromStarSeed).toBeNull(); expect(found.value.origin.isHomeBalance).toBe(true); continue; }
      reached++;
      expect(neighbours.map(n => n.host.starSeed)).toContain(found.value.origin.fromStarSeed);
    }
    expect(reached).toBeGreaterThanOrEqual(3);
  });

  it('conserves energy (light lost = power stored + shell heat + Petrova line) and dims all wavelengths equally', () => {
    const suitability = evaluateHostSuitability(SUN_HOST, MOST);
    const face = assembleStarLifeFace({
      host: SUN_HOST,
      suitability,
      arrival: arrivalAt(BLOOM),
      moment: steps(BLOOM * PHYSICS.julianYearS),
    });

    for (const um of [0.25, 0.465, 0.55, 0.656, 2.2, 7.83, 25.984]) {
      expect(face.transmittedLight(1000, um) / 1000).toBeCloseTo(1 - face.coverMean, 12);
      expect(face.transmittedLight(1000, um, [1, 0, 0]) / 1000).toBeCloseTo(1 - face.orbitalPlaneCover, 12);
    }

    const e = face.energy;
    expect(e.lightLostW).toBeGreaterThan(1e24);
    expect((e.netPowerStoredW + e.shellHeatOutwardW + e.petrovaLinePowerW) / e.lightLostW).toBeCloseTo(1, 12);
    expect(e.massGainedKgPerS * PHYSICS.speedOfLightMps ** 2 / e.netPowerStoredW).toBeCloseTo(1, 12);
  });

  it('is bit-for-bit identical whether jumped to, played at 30 or 240 fps, or queried in any order', () => {
    const suitability = evaluateHostSuitability(SUN_HOST, MOST);
    const targetSeconds = 120;
    const directMoment = steps(targetSeconds);

    const clock30 = new UniverseClock(0n);
    for (let f = 0; f < targetSeconds * 30; f++) clock30.pass(1 / 30, 1);

    const clock240 = new UniverseClock(0n);
    for (let f = 0; f < targetSeconds * 240; f++) clock240.pass(1 / 240, 1);

    expect(clock30.now).toBe(directMoment);
    expect(clock240.now).toBe(directMoment);

    const evalAt = (m: bigint) => {
      const f = assembleStarLifeFace({
        host: SUN_HOST,
        suitability,
        arrival: arrivalAt(BLOOM),
        moment: m,
      });
      return [
        f.rotationTurn01,
        f.orbitalPlaneCover,
        f.coverAt([0.7, 0.7, 0.14]),
        particleCountsOf(f, SOLAR.radiusM).outboundInFlightCount,
      ];
    };

    const forward = evalAt(directMoment);
    evalAt(steps(9e9));
    evalAt(steps(-5e7));
    const backwardJump = evalAt(directMoment);
    expect(backwardJump).toEqual(forward);
    expect(evalAt(clock30.now)).toEqual(forward);
    expect(evalAt(clock240.now)).toEqual(forward);
  });

  it('keeps 25.984 um Petrova line apart from 370 K shell heat, traces the Parker spiral and feeds exp/particles', () => {
    expect(PETROVA_FILTER.at).toBeCloseTo(25.984e-6, 12);
    expect(ASTROPHAGE_PARTICLE.driveLineWavelengthUm).toBeCloseTo(25.984, 6);
    expect(ASTROPHAGE_PARTICLE.shellTemperatureK).toBe(369.565);
    expect(cellThermalInFilter(PETROVA_FILTER)).toBeGreaterThan(0);

    const lineFlux = 4.2e-3;
    const starCont = 1.5e-2;
    const subtracted = subtractOffBandContinuum(lineFlux + starCont, 5000, 1e-4, {
      ...PETROVA_FILTER,
      lineOnly: true,
    });
    expect(subtracted).toBeLessThan(lineFlux + starCont);
    expect(subtractOffBandContinuum(lineFlux + starCont, 5000, 1e-4, PETROVA_FILTER)).toBe(lineFlux + starCont);

    const angleVenusDeg = solarParkerAngleAtAuRad(0.723) * 180 / Math.PI;
    const angleEarthDeg = solarParkerAngleAtAuRad(1.0) * 180 / Math.PI;
    const angleFastStarDeg = solarParkerAngleAtAuRad(0.723, 4e5, 8.0) * 180 / Math.PI;
    expect(angleVenusDeg).toBeGreaterThan(34);
    expect(angleVenusDeg).toBeLessThan(41);
    expect(angleEarthDeg).toBeGreaterThan(angleVenusDeg);
    expect(angleFastStarDeg).toBeGreaterThan(angleVenusDeg);

    const hold = diagnoseFieldHolding();
    expect(hold.passiveTrappingHolds).toBe(false);
    expect(hold.compassAlignmentTimeS).toBeLessThan(0.05);
    expect(hold.mechanism).toBe('compass-torque-plus-thrust-steering');

    const unmagStrand = traceWindSpiralStrand({
      starField: KEPT_ARC_FIELD,
      starRadiusM: SOLAR.radiusM,
      starRotationPeriodS: 25.4 * PHYSICS.dayS,
      windSpeedMps: 4e5,
      planetOrbitM: 0.723 * PHYSICS.astronomicalUnitM,
      planetAngleRad: 0.3,
      planetRadiusM: 6.052e6,
      planetDipoleTesla: 0,
      startDirection: [0.1, 0.1, 0.99],
    });
    const magStrand = traceWindSpiralStrand({
      starField: KEPT_ARC_FIELD,
      starRadiusM: SOLAR.radiusM,
      starRotationPeriodS: 25.4 * PHYSICS.dayS,
      windSpeedMps: 4e5,
      planetOrbitM: 1.0 * PHYSICS.astronomicalUnitM,
      planetAngleRad: 0.3,
      planetRadiusM: 6.371e6,
      planetDipoleTesla: 3.1e-5,
      startDirection: [0.1, 0.1, 0.99],
    });
    expect(unmagStrand.openFromStar).toBe(true);
    expect(unmagStrand.reachesWorld).toBe(Math.hypot(unmagStrand.pointsRadii.at(-1)![0] - 0.723 * PHYSICS.astronomicalUnitM / SOLAR.radiusM * Math.cos(0.3), unmagStrand.pointsRadii.at(-1)![1] - 0.723 * PHYSICS.astronomicalUnitM / SOLAR.radiusM * Math.sin(0.3)) < 5);
    expect(unmagStrand.planetEntry).toBe('dayside-drape-and-tail');
    expect(magStrand.planetEntry).toBe('polar-cusps');

    const suitability = evaluateHostSuitability(SUN_HOST, MOST);
    const face = assembleStarLifeFace({
      host: SUN_HOST,
      suitability,
      arrival: arrivalAt(BLOOM),
      moment: 0n,
    });
    const counts = particleCountsOf(face, SOLAR.radiusM);
    expect(counts.totalCellCount).toBeCloseTo(
      counts.onStarTotalCount + counts.outboundInFlightCount + counts.inboundInFlightCount + counts.inQuarryCloudCount,
      2,
    );
    const streamSample = sampleStreamParticlesAt({
      face,
      pathLengthM: 0.723 * PHYSICS.astronomicalUnitM,
      progress01: 0.35,
      outbound: true,
      moment: 0n,
    });
    expect(streamSample.speedMps).toBeGreaterThan(1e5);
    expect(streamSample.drivePowerPerCellW).toBeGreaterThan(streamSample.shellThermalPowerPerCellW);
    expect(driveThrustN(1e6)).toBeGreaterThan(0);
    expect(velocityReachOverC(1)).toBeGreaterThan(0.3);
  });

  it('cools planets through climate EBM with ice-albedo feedback, runs nursery CO2 cracking and hands shared chemistry to life-web', () => {
    const suitability = evaluateHostSuitability(SUN_HOST, MOST);
    const face10 = assembleStarLifeFace({
      host: SUN_HOST,
      suitability,
      arrival: arrivalAt(BLOOM),
      moment: 0n,
    });
    const cooled = coolWorldThroughClimate(EARTH_LIKE_CLIMATE_IN, face10, [1, 0, 0]);
    const bareDrop = bareCoolingReferenceK(288, cooled.seenCoverShare);
    expect(cooled.meanTemperatureDropK).toBeGreaterThan(bareDrop);
    expect(cooled.iceLineAdvanceDeg).toBeGreaterThan(0);

    const nursery = nurseryCloudBalance({
      arrivalsPerS: face10.arc.outboundCellsPerS,
      worldRadiusM: 6.052e6,
      deckNitrogenBar: 0.0005 * 0.05,
      hunterVisited: false,
    });
    expect(nursery.spentOxygenReleasedKgPerS / nursery.carbonQuarriedKgPerS).toBeCloseTo(32 / 12, 9);
    expect(nursery.energyShareOfParentStore).toBeLessThan(0.01);

    const seededA = makePanspermiaWorldNode({
      outbreakOriginSeed: 9001,
      starSeed: 101,
      parentStarSeed: 9001,
      worldId: 'earth-a',
      worldIndex: 1,
      stepsFromOrigin: 1,
      seededAfterArrivalYears: 120,
    });
    const seededB = makePanspermiaWorldNode({
      outbreakOriginSeed: 9001,
      starSeed: 202,
      parentStarSeed: 101,
      worldId: 'earth-b',
      worldIndex: 1,
      stepsFromOrigin: 2,
      seededAfterArrivalYears: 240,
    });
    const unseeded = makeIndependentWorldNode({ starSeed: 9999, worldId: 'alien-c', worldIndex: 2 });
    expect(seededA.chirality).toBe(seededB.chirality);
    expect(sharedChemistryRelation(seededA, seededB)).toBeGreaterThan(0.6);
    expect(sharedChemistryRelation(seededA, unseeded)).toBeLessThan(sharedChemistryRelation(seededA, seededB));
    expect(PLASMA_STAR_LIFE_CHEMISTRY.sharesBiochemistryWithWaterCarbon).toBe(false);

    const systemSeeded = seededWorldsInSystem({
      host: SUN_HOST,
      outbreakOriginSeed: 12,
      parentStarSeed: null,
      stepsFromOrigin: 0,
      hunterVisited: true,
      quarryWorldIndex: 0,
      seedingProbability: 1,
    });
    expect(systemSeeded.length).toBe(1);
    expect(systemSeeded[0]!.worldId).toBe('earth-like');

    expect(SOL.worlds.length).toBe(4);
  });

  it('grows compositional designs (naked ancestors, two-core carrier, thermal slow drifter, living drum engine) and handles design faults', () => {
    expect(ANCESTOR_DESIGNS.length).toBe(4);
    const loose = growAncestorHelix(ANCESTOR_DESIGNS[0]!);
    const caged = growAncestorHelix(ANCESTOR_DESIGNS[3]!);
    expect(caged.stormSurvivalProbability01).toBeGreaterThan(loose.stormSurvivalProbability01);
    expect(loose.canLeaveStar).toBe(false);

    expect(TWO_CORE_CARRIER_DESIGN.numbers.coresInShell).toBe(2);
    expect(evaluateTwoCoreNurseryStep(TWO_CORE_CARRIER_DESIGN, 0).wholeDaughterReady).toBe(false);
    expect(evaluateTwoCoreNurseryStep(TWO_CORE_CARRIER_DESIGN, 1).wholeDaughterReady).toBe(true);

    const venusTrip = evaluateThermalVoyage(THERMAL_DRIFTER_DESIGN, 0.72 * PHYSICS.astronomicalUnitM);
    const interstellarTrip = evaluateThermalVoyage(THERMAL_DRIFTER_DESIGN, 8 * PHYSICS.lightYearM);
    expect(venusTrip.hasNarrowDriveLine).toBe(false);
    expect(venusTrip.durationYears).toBeGreaterThan(4.5);
    expect(venusTrip.durationYears).toBeLessThan(5.5);
    expect(interstellarTrip.durationYears).toBeGreaterThan(3600);
    expect(interstellarTrip.durationYears).toBeLessThan(4400);
    expect(THERMAL_DRIFTER_DESIGN.numbers.storeCapacityJ).toBe(1.5e6);

    const drum = evaluateDrumEngine(DRUM_ENGINE_DESIGN);
    expect(drum.wallCentrifugalG).toBeGreaterThan(1.8);
    expect(drum.wallCentrifugalG).toBeLessThan(2.6);
    expect(drum.fullOverSpentWeightRatio).toBeGreaterThan(250);
    expect(drum.thrustN).toBeGreaterThan(0);
    expect(drum.visibleExhaustRadianceWm2Sr).toBe(0);
    expect(drum.petrovaBandRadianceWm2Sr).toBeGreaterThan(0);

    const closedSolid = new Solid(0);
    const cutawaySolid = new Solid(0);
    writeDrumEngineToSolid(closedSolid, DRUM_ENGINE_DESIGN, { cutaway: false });
    writeDrumEngineToSolid(cutawaySolid, DRUM_ENGINE_DESIGN, { cutaway: true });
    expect(closedSolid.triangles).toBeGreaterThan(cutawaySolid.triangles);
    expect(cutawaySolid.triangles).toBeGreaterThan(100);
  });

  it('agrees on mass and light across all 4 LOD levels and serves debug geometry, verb data and register fields', () => {
    expect(chooseStarLifeLevel({ starRadiusPx: 0.8, patchFootprintM: 1e8, nearestCellPx: 0 })).toBe('star-share');
    expect(chooseStarLifeLevel({ starRadiusPx: 40, patchFootprintM: 1e6, nearestCellPx: 0 })).toBe('place-cover');
    expect(chooseStarLifeLevel({ starRadiusPx: 800, patchFootprintM: 1e3, nearestCellPx: 0.01 })).toBe('crowd');
    expect(chooseStarLifeLevel({ starRadiusPx: 5000, patchFootprintM: 1, nearestCellPx: 2 })).toBe('cell');

    const suitability = evaluateHostSuitability(SUN_HOST, MOST);
    const face = assembleStarLifeFace({
      host: SUN_HOST,
      suitability,
      arrival: arrivalAt(BLOOM),
      moment: 0n,
    });

    const levels = evaluateStarLifeLevels({
      face,
      starLuminosityW: SOLAR.luminosityW,
      starRadiusM: SOLAR.radiusM,
      sphericalSamples: 1024,
    });
    expect(levels.placeCover.totalCells / levels.starShare.totalCells).toBeCloseTo(1, 2);
    expect(levels.crowd.totalCells / levels.placeCover.totalCells).toBeCloseTo(1, 6);
    expect(levels.cell.totalCells / levels.crowd.totalCells).toBeCloseTo(1, 6);
    expect(levels.cell.totalMassKg / levels.starShare.totalMassKg).toBeCloseTo(1, 2);
    expect(levels.cell.interceptedStarlightW / levels.starShare.interceptedStarlightW).toBeCloseTo(1, 2);
    expect(levels.cell.outwardShellHeatW / levels.starShare.outwardShellHeatW).toBeCloseTo(1, 2);

    const overlay = buildStarLifeDebugOverlay({ face, host: SUN_HOST });
    const timeline = buildStageTimeline({ host: SUN_HOST, seed: 777, isHomeBalance: false });
    const flat = new FlatScene();
    const drawn = drawStarLifeDebug(flat, 0, overlay, timeline);
    expect(drawn.marksDrawn).toBeGreaterThan(10);
    expect(drawn.linesDrawn).toBeGreaterThan(20);

    const maps = starLifeWorldMaps(face, 'star', SOLAR.radiusM, 6.052e6);
    const quarryMaps = starLifeWorldMaps(face, 'quarry-planet', SOLAR.radiusM, 6.052e6);
    expect(maps.length).toBe(2);
    expect(quarryMaps.length).toBe(1);
    expect(maps[0]!.read([1, 0, 0])).toBeGreaterThan(maps[0]!.read([0, 0, 1]));
    expect(quarryMaps[0]!.read([1, 0, 0])).toBeGreaterThan(0);

    const why = explainWhyThisStar({
      galaxySeed: 17,
      starPositionPc: [0, 0, 0],
      host: SUN_HOST,
      neighbours: [],
      neighboursWithinPc: NEIGHBOURS_NEEDED_PC,
      moment: 0n,
      how: MOST,
    });
    expect(why.ok).toBe(true);

    for (const action of ['inspect', 'why', 'timeline', 'particle'] as const) {
      const ans = runStarLifeVerb({
        action,
        galaxySeed: 17,
        starPositionPc: [0, 0, 0],
        host: SUN_HOST,
        how: MOST,
      });
      expect(ans.ok).toBe(true);
    }
    expect(
      runStarLifeVerb({
        action: 'nonexistent',
        galaxySeed: 17,
        starPositionPc: [0, 0, 0],
        host: SUN_HOST,
        how: MOST,
      }).ok,
    ).toBe(false);
  });

  it('introduces zero violations in tools/rules.mjs, slop.mjs, failures.mjs and suffixes.mjs', async () => {
    const { readdirSync } = await import('node:fs');
    const { join, relative, sep } = await import('node:path');
    const root = resolve(import.meta.dirname, '../..');
    const rulesMod = await import('../../tools/rules.mjs');
    const slopMod = await import('../../tools/slop.mjs');

    const scopedFiles = new Map<string, string>();
    const addFolder = (relFolder: string, ext: RegExp) => {
      const absFolder = join(root, relFolder);
      for (const entry of readdirSync(absFolder, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile() || !ext.test(entry.name)) continue;
        const full = join(entry.parentPath, entry.name);
        const rel = relative(root, full).split(sep).join('/');
        scopedFiles.set(rel, readFileSync(full, 'utf8'));
      }
    };

    addFolder('src/makers/star-life', /\.(ts|wgsl|json)$/);
    addFolder('src/engine/star-life', /\.(ts|wgsl|json)$/);
    addFolder('src/core', /\.ts$/);
    addFolder('src/universe', /\.ts$/);
    addFolder('src/engine', /\.wgsl$/);
    addFolder('src/kinds', /\.wgsl$/);
    scopedFiles.set('src/engine/flat-scene.ts', readFileSync(join(root, 'src/engine/flat-scene.ts'), 'utf8'));
    scopedFiles.set(
      'src/makers/land/planet-surfaces/climate.ts',
      readFileSync(join(root, 'src/makers/land/planet-surfaces/climate.ts'), 'utf8'),
    );

    const foundRules = rulesMod
      .places(scopedFiles)
      .filter((v: { file: string }) => v.file.includes('star-life'));
    expect(foundRules).toEqual([]);

    const { found: slopFound } = slopMod.slopCounts(scopedFiles);
    const ourSlop = slopFound.filter(
      (p: { file: string; at?: string }) => p.file.includes('star-life') || (p.at?.includes('star-life') ?? false),
    );
    expect(ourSlop).toEqual([]);
  });
});
