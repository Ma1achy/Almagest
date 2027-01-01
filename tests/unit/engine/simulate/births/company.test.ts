import { describe, it, expect } from 'vitest';
import {
  evaluateDoublePlanet,
  worldPairsAt,
  nestedWorldPairFrames,
  systemAt,
  drifterCellOf,
  DRIFTER_RANK_OFFSET,
  driftersInCellNeighborhood,
} from '../../../../../src/universe/births/face';
import { EARTH_KG, EARTH_M, SUN_KG, AU } from '../../../../../src/universe/systems/record';
import { SUN_W } from './reference';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { systemFrame } from '../../../../../src/session/star-systems/scene';
import { outward } from '../../../../../src/universe/systems/orbits/outward';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { convert, positionAt } from '../../../../../src/core/physics/frames/coordinates';
import { HOME } from '../../../../../src/universe/address/home';

describe('company: habitable double planets, nested frames at any time, moons, trojans, dead suns, and drifters', () => {
  it('answers the owner question: two Earths 60,000 km apart turn in ~29 hours, ~12 deg wide, and can both live in a binary star system', () => {
    const pair = evaluateDoublePlanet({
      primaryMassKg: EARTH_KG,
      primaryRadiusM: EARTH_M,
      secondaryMassKg: EARTH_KG,
      secondaryRadiusM: EARTH_M,
      separationM: 60000e3,
      hostStarMassKg: SUN_KG,
      hostLuminosityWatts: SUN_W,
      heliocentricOrbitM: AU,
    });
    expect(pair.mutualDayHours).toBeGreaterThan(28.4);
    expect(pair.mutualDayHours).toBeLessThan(29.1);
    expect(pair.secondarySkyDiameterDeg).toBeGreaterThan(11.9);
    expect(pair.secondarySkyDiameterDeg).toBeLessThan(12.5);
    expect(pair.lockingTimeMyr).toBeLessThan(0.2);
    expect(pair.postLockTidalHeatWm2).toBe(0);
    expect(pair.stellarTideLifetimeGyr).toBeGreaterThan(15);
    expect(pair.bothHabitable).toBe(true);

    const circumbinary = evaluateDoublePlanet({
      primaryMassKg: EARTH_KG,
      primaryRadiusM: EARTH_M,
      secondaryMassKg: 0.9 * EARTH_KG,
      secondaryRadiusM: 0.97 * EARTH_M,
      separationM: 55000e3,
      hostStarMassKg: 0.88 * SUN_KG,
      hostLuminosityWatts: 1.25 * SUN_W,
      heliocentricOrbitM: 1.15 * AU,
      binaryStarMode: 'circumbinary',
      binaryStarSeparationM: 0.14 * AU,
      binaryStarSecondaryMassKg: 0.82 * SUN_KG,
    });
    expect(circumbinary.bothHabitable).toBe(true);
    expect(circumbinary.worksInBinaryStar).toBe(true);

    const unstableBinary = evaluateDoublePlanet({
      primaryMassKg: EARTH_KG,
      primaryRadiusM: EARTH_M,
      secondaryMassKg: EARTH_KG,
      secondaryRadiusM: EARTH_M,
      separationM: 60000e3,
      hostStarMassKg: 0.9 * SUN_KG,
      hostLuminosityWatts: 1.2 * SUN_W,
      heliocentricOrbitM: 0.35 * AU,
      binaryStarMode: 'circumbinary',
      binaryStarSeparationM: 0.20 * AU,
      binaryStarSecondaryMassKg: 0.8 * SUN_KG,
    });
    expect(unstableBinary.dynamicallyStable).toBe(false);
    expect(unstableBinary.bothHabitable).toBe(false);
  });

  it('keeps double-world nested frames exact on rails at any moment forwards or backwards', () => {
    let testedSeed = -1;
    for (let seed = 1; seed <= 400; seed++) {
      const s = makeSystem({ seed, mass: 1, age: 4.5, metals: 0 });
      if (!s.bodies.some(b => b.twin)) continue;
      testedSeed = seed;
      const sysFrame = systemFrame(s, sceneFrame(1), [0, 0, 0]);
      const testMoments = [
        0n,
        steps(12345.678),
        -steps(5e9 * YEAR_S),
        steps(8e9 * YEAR_S),
      ];
      for (const m of testMoments) {
        const pairs = worldPairsAt(s, m);
        const frames = nestedWorldPairFrames(s, sysFrame, m, outward(s));
        expect(pairs.length).toBeGreaterThan(0);
        expect(frames.length).toBe(pairs.length);
        const p = pairs[0]!;
        const f = frames[0]!;
        const where = places(s, m);
        const inScene = outward(s);
        for (const [id, position, frame] of [
          [p.primaryId, p.primaryPositionM, f.primaryFrame],
          [p.secondaryId, p.secondaryPositionM, f.secondaryFrame],
        ] as const) {
          expect(position).toEqual(where.get(id));
          const scenePosition = inScene(position);
          const fromFrame = convert(positionAt(frame, [0, 0, 0]), sysFrame).offset;
          expect(Math.hypot(...fromFrame.map((x, k) => x - scenePosition[k]!))).toBeLessThan(0.01);
        }
        const primary = s.bodies.find(b => b.id === p.primaryId)!;
        const secondary = s.bodies.find(b => b.id === p.secondaryId)!;
        const total = primary.mass + secondary.mass;
        for (let k = 0; k < 3; k++) {
          const com = (primary.mass * p.primaryPositionM[k]! + secondary.mass * p.secondaryPositionM[k]!) / total;
          expect(Math.abs(com - p.barycentrePositionM[k]!) / primary.orbit!.a).toBeLessThan(1e-11);
        }
        const sep = Math.hypot(
          p.secondaryPositionM[0] - p.primaryPositionM[0],
          p.secondaryPositionM[1] - p.primaryPositionM[1],
          p.secondaryPositionM[2] - p.primaryPositionM[2],
        );
        expect(sep / secondary.orbit!.a).toBeCloseTo(1, 10);

        const secCenterInPrimary = convert(positionAt(f.secondaryFrame, [0, 0, 0]), f.primaryFrame);
        expect(secCenterInPrimary.offset[0] / sep).toBeCloseTo(1, 9);
        expect(Math.abs(secCenterInPrimary.offset[1]) / sep).toBeLessThan(1e-9);
        expect(Math.abs(secCenterInPrimary.offset[2]) / sep).toBeLessThan(1e-9);
      }
      break;
    }
    expect(testedSeed).toBeGreaterThan(0);
  });

  it('produces differentiated moons with seasons, non-drifting L4/L5 trojans, dead-sun worlds, and galaxy-cell drifters', () => {
    let moonsChecked = 0;
    let trojansChecked = 0;
    let wdSurvivors = 0;
    let pulsarWorlds = 0;

    for (let seed = 1; seed <= 180; seed++) {
      const res = systemAt({ seed, mass: 1.0, age: 4.6, metals: 0.1 }, steps(1e8));
      if (!res.ok) continue;
      for (const m of res.value.company.moons) {
        moonsChecked++;
        const moon = res.value.system.bodies.find(body => body.id === m.moonId)!;
        if (moon.make !== 'soot') {
          expect(moon.mix).toBeDefined();
          expect(m.mix).toBe(moon.mix);
          expect(moon.air).toBe(moon.mix!.pressurePa);
        }
        expect(m.mix.layers.core).toBeDefined();
        expect(Number.isFinite(m.currentSeasonWarmthK)).toBe(true);
      }
      if (res.value.company.trojans.length > 0) {
        trojansChecked += res.value.company.trojans.length;
        const farFuture = systemAt({ seed, mass: 1.0, age: 4.6, metals: 0.1 }, steps(5e9 * YEAR_S));
        if (farFuture.ok && farFuture.value.company.trojans.length > 0) {
          const tr = farFuture.value.company.trojans[0]!;
          expect(Math.abs(Math.abs(tr.phaseOffsetRad) - Math.PI / 3)).toBeLessThan(0.25);
        }
      }
    }

    for (let seed = 1; seed <= 1200; seed++) {
      const wd = systemAt({ seed, mass: 1, age: 8.5, metals: 0, dead: 2.5 }, 0n);
      if (wd.ok) wdSurvivors += wd.value.company.deadSunWorlds.length;
      const ns = systemAt({ seed, mass: 1, age: 4.0, metals: 0, dead: 12 }, 0n);
      if (ns.ok) pulsarWorlds += ns.value.company.deadSunWorlds.length;
    }

    expect(moonsChecked).toBeGreaterThan(80);
    expect(trojansChecked).toBeGreaterThan(10);
    expect(wdSurvivors).toBeGreaterThan(5);
    expect(pulsarWorlds).toBeGreaterThan(1);

    let drifterCount = 0;
    let darkOceanDrifters = 0;
    let emptyCellFaults = 0;
    for (let i = 0; i < 120; i++) {
      const cell = drifterCellOf([9, 100 + i, 24, 0, 0], i % 4);
      expect(cell[4]).toBeGreaterThanOrEqual(DRIFTER_RANK_OFFSET);
      const snap = systemAt({ kind: 'drifter', universeSeed: 1, galaxy: HOME, cell }, 0n);
      if (snap.ok) {
        drifterCount++;
        expect(snap.value.stage).toBe('drifter');
        expect(snap.value.company.drifter!.internalHeatWm2).toBeGreaterThan(0);
        if (snap.value.company.drifter!.darkLiquidOcean) darkOceanDrifters++;
      } else {
        expect(snap.error.kind).toBe('no-drifter-at-cell');
        emptyCellFaults++;
      }
    }
    expect(drifterCount).toBeGreaterThan(50);
    expect(darkOceanDrifters).toBeGreaterThan(1);
    expect(emptyCellFaults).toBeGreaterThan(10);
    expect(driftersInCellNeighborhood(1, HOME, [9, 105, 24, 0, 0], 6).length).toBeGreaterThan(0);
  });
});
