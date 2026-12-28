import { describe, expect, it } from 'vitest';
import { MOST } from '../../../../../src/universe/common';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { Solid } from '../../../../../src/makers/built/craft/solid';
import {
  PHYSICS,
  SOLAR,
  bareCoolingReferenceK,
  driveThrustN,
  velocityReachOverC,
} from '../../../../../src/makers/life/star-life/constants';
import { evaluateHostSuitability } from '../../../../../src/makers/life/star-life/spread/host';
import { NEIGHBOURS_NEEDED_PC } from '../../../../../src/makers/life/star-life/growth/spread';
import { strands } from '../../../../../src/makers/life/star-life/flight/arc';
import { approvedArc, flownAlong } from '../../../../../src/makers/life/star-life/flight/flown';
import { assembleStarLifeFace } from '../../../../../src/makers/life/star-life/face';
import {
  ASTROPHAGE_PARTICLE,
  particleCountsOf,
  sampleStreamParticlesAt,
} from '../../../../../src/makers/life/star-life/flight/particles';
import {
  PETROVA_FILTER,
  cellThermalInFilter,
  subtractOffBandContinuum,
} from '../../../../../src/makers/life/star-life/growth/filter';
import {
  diagnoseFieldHolding,
  solarParkerAngleAtAuRad,
  traceWindSpiralStrand,
} from '../../../../../src/makers/life/star-life/growth/wind-spiral';
import { nurseryCloudBalance } from '../../../../../src/makers/life/star-life/flight/quarry';
import { EARTH_LIKE_CLIMATE_IN, coolWorldThroughClimate } from '../../../../../src/makers/life/star-life/growth/climate';
import {
  PLASMA_STAR_LIFE_CHEMISTRY,
  makeIndependentWorldNode,
  makePanspermiaWorldNode,
  seededWorldsInSystem,
  sharedChemistryRelation,
} from '../../../../../src/makers/life/star-life/growth/descent';
import {
  ANCESTOR_DESIGNS,
  THERMAL_DRIFTER_DESIGN,
  TWO_CORE_CARRIER_DESIGN,
  evaluateThermalVoyage,
  evaluateTwoCoreNurseryStep,
  growAncestorHelix,
} from '../../../../../src/makers/life/star-life/designs';
import {
  DRUM_ENGINE_DESIGN,
  evaluateDrumEngine,
  writeDrumEngineToSolid,
} from '../../../../../src/makers/life/star-life/flight/drum';
import { chooseStarLifeLevel, evaluateStarLifeLevels } from '../../../../../src/makers/life/star-life/growth/levels';
import {
  buildStageTimeline,
  buildStarLifeDebugOverlay,
  explainWhyThisStar,
} from '../../../../../src/makers/life/star-life/debug';
import { runStarLifeVerb } from '../../../../../src/makers/life/star-life/verb';
import { drawStarLifeDebug, starLifeWorldMaps } from '../../../../../src/engine/render/star-life/debug-draw';
import { KEPT_ARC_FIELD } from '../../../../../src/makers/life/star-life/growth/surface-noise';
import { SOL } from '../../../../../src/makers/life/star-life/spread/infection';
import { arrivalAt, BLOOM, SUN_HOST } from './sun-host';

describe('star-life Part-3 physics, compositional designs and LODs', () => {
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
    expect(unmagStrand.reachesWorld).toBe(
      Math.hypot(
        unmagStrand.pointsRadii.at(-1)![0] - 0.723 * PHYSICS.astronomicalUnitM / SOLAR.radiusM * Math.cos(0.3),
        unmagStrand.pointsRadii.at(-1)![1] - 0.723 * PHYSICS.astronomicalUnitM / SOLAR.radiusM * Math.sin(0.3),
      ) < 5,
    );
    expect(unmagStrand.planetEntry).toBe('dayside-drape-and-tail');
    expect(magStrand.planetEntry).toBe('polar-cusps');

    const face = assembleStarLifeFace({
      host: SUN_HOST,
      suitability: evaluateHostSuitability(SUN_HOST, MOST),
      arrival: arrivalAt(BLOOM),
      moment: 0n,
    });
    const counts = particleCountsOf(face, SOLAR.radiusM);
    expect(counts.totalCellCount).toBeCloseTo(
      counts.onStarTotalCount + counts.outboundInFlightCount + counts.inboundInFlightCount + counts.inQuarryCloudCount,
      2,
    );
    const place = { field: KEPT_ARC_FIELD, radiusM: SOLAR.radiusM, seed: 5, strands: 8, planet: 0, au: 0.723, planetM: 6.052e6, yearDays: 224.7 };
    const strand = flownAlong(strands(approvedArc(place, 1, 1, 1, 1), true)[0]!.W, SOLAR.radiusM);
    const streamSample = sampleStreamParticlesAt({
      face,
      strand,
      elapsedS: 0.35 * strand.durationS,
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

    const face = assembleStarLifeFace({
      host: SUN_HOST,
      suitability: evaluateHostSuitability(SUN_HOST, MOST),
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
});
