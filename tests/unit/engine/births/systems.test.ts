import { describe, expect, it } from 'vitest';
import { positionAt, convert, universeFrame } from '../../../../src/core/camera/frames';
import { drawBirthTimeline, drawSystemBirth } from '../../../../src/engine/births/draw';
import { systemFrame } from '../../../../src/session/star-systems/scene';
import { FlatScene } from '../../../../src/engine/debug-picture/scene';
import {
  beltsRecordFromSnapshot,
  birthRecordFromHostDisc,
  boiledRowFromHostDisc,
  fieldDiscFromHostDisc,
} from '../../../../src/kinds/young-disc/from-birth';
import { fieldNumbers } from '../../../../src/kinds/young-disc/belts/rows';
import { recordOf } from '../../../../src/makers/worlds/young-disc';
import { fieldOf, readField } from '../../../../src/search/fields';
import { fieldList } from '../../../../src/search/field/list';
import { FieldSource, fieldSite } from '../../../../src/search/field/site';
import { answerBirths } from '../../../../src/engine/births/verb';
import { formationHappenings } from '../../../../src/makers/happenings/births';
import {
  DRIFTER_RANK_OFFSET,
  bareHistoryEpochs,
  drifterCellOf,
  driftersInCellNeighborhood,
  evaluateDoublePlanet,
  momentAtAgeMyr,
  nestedWorldPairFrames,
  systemAt,
  worldPairsAt,
} from '../../../../src/universe/births/face';
import { UniverseClock, YEAR_S, steps } from '../../../../src/universe/time/clock';
import { HOME } from '../../../../src/universe/address/home';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../../src/universe/systems/make';
import { AU, EARTH_KG, EARTH_M, SUN_KG, type Spec } from '../../../../src/universe/systems/record';
import { GLYPHS } from '../../../../src/core/drawing/dots';

const SUN_W = 3.828e26;

describe('systemAt closed-form lifecycle and today bit-exactness', () => {
  it('progresses from cloud to falling gas, disc, belts, and equals makeSystem to the last bit today', () => {
    const spec: Spec = { seed: 79, mass: 1.0, age: 4.6, metals: 0.12 };
    const todayRes = systemAt(spec, 0n);
    expect(todayRes.ok).toBe(true);
    if (!todayRes.ok) return;
    const today = todayRes.value;
    expect(today.stage).toBe('finished');
    expect(today.system).toEqual(makeSystem(spec));

    const cloudRes = systemAt(spec, momentAtAgeMyr(today.birthMoment, -0.35));
    const infallRes = systemAt(spec, momentAtAgeMyr(today.birthMoment, 0.08));
    const discLife = today.discs[0]!.lifetimeMyr;
    const discRes = systemAt(spec, momentAtAgeMyr(today.birthMoment, Math.min(1.1, 0.55 * discLife)));
    const beltsRes = systemAt(spec, momentAtAgeMyr(today.birthMoment, discLife + 6));

    expect(cloudRes.ok && infallRes.ok && discRes.ok && beltsRes.ok).toBe(true);
    if (!cloudRes.ok || !infallRes.ok || !discRes.ok || !beltsRes.ok) return;

    expect(cloudRes.value.stage).toBe('cloud');
    expect(cloudRes.value.system.bodies).toHaveLength(0);
    expect(infallRes.value.stage).toBe('falling-gas');
    expect(infallRes.value.discs[0]!.infall.active).toBe(true);
    expect(infallRes.value.discs[0]!.jet.active).toBe(true);
    expect(discRes.value.stage).toBe('disc');
    expect(discRes.value.discs[0]!.alive).toBe(true);
    expect(beltsRes.value.stage).toBe('belts');
    expect(beltsRes.value.discs[0]!.alive).toBe(false);

    if (today.system.belts.length > 0 && beltsRes.value.debrisBelts.length > 0) {
      expect(beltsRes.value.debrisBelts[0]!.currentMassKg).toBeGreaterThan(today.system.belts[0]!.mass * 2);
    }

    for (const seed of [1, 7, 19, 42, 108, 333]) {
      const s: Spec = { seed, mass: 0.5 + (seed % 7) * 0.2, age: 1.5 + (seed % 5), metals: ((seed % 5) - 2) * 0.15 };
      const snap = systemAt(s, 0n);
      expect(snap.ok).toBe(true);
      if (snap.ok) expect(snap.value.system).toEqual(makeSystem(s));
    }
  });

  it('gives identical bits when jumped to, played at 30 or 240 fps, or asked backwards', () => {
    const spec: Spec = { seed: 42, mass: 1.05, age: 0.0012, metals: 0.05 };
    const start = -steps(120 * YEAR_S);
    const target = start + steps(60 * YEAR_S);

    const jumped = systemAt(spec, target);
    const clock30 = new UniverseClock(start);
    for (let i = 0; i < 30 * 10; i++) clock30.pass(1 / 30, 6 * YEAR_S);
    const played30 = systemAt(spec, clock30.now);

    const clock240 = new UniverseClock(start);
    for (let i = 0; i < 240 * 10; i++) clock240.pass(1 / 240, 6 * YEAR_S);
    const played240 = systemAt(spec, clock240.now);

    expect(clock30.now).toBe(target);
    expect(clock240.now).toBe(target);
    expect(played30).toEqual(jumped);
    expect(played240).toEqual(jumped);

    const times = [-0.5, 0.05, 0.4, 1.2, 8.0, 120.0, 4600.0];
    if (!jumped.ok) return;
    const b0 = jumped.value.birthMoment;
    const forward = times.map(t => systemAt(spec, momentAtAgeMyr(b0, t)));
    const backward = [...times].reverse().map(t => systemAt(spec, momentAtAgeMyr(b0, t))).reverse();
    expect(backward).toEqual(forward);
  });
});

describe('mass conservation from cloud to planets, star and loss', () => {
  it('conserves total mass at every epoch with non-negative components and monotonic wind loss', () => {
    for (const seed of [3, 14, 29, 79, 144, 256, 512]) {
      const spec: Spec = { seed, mass: 0.4 + (seed % 9) * 0.2, age: 4.5, metals: 0.05 };
      const base = systemAt(spec, 0n);
      expect(base.ok).toBe(true);
      if (!base.ok) continue;
      const b0 = base.value.birthMoment;
      let prevLoss = 0;
      for (const ageMyr of [-0.8, -0.01, 0.01, 0.15, 0.6, 1.8, 5.0, 25.0, 200.0, 4500.0]) {
        const res = systemAt(spec, momentAtAgeMyr(b0, ageMyr));
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        const L = res.value.ledger;
        const parts = [
          L.starsKg, L.envelopeKg, L.discGasKg, L.discDustKg,
          L.boundWorldsKg, L.beltsAndRingsKg, L.ejectedWorldsKg, L.windAndEvaporationLostKg,
        ];
        for (const v of parts) {
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
        }
        const sum = parts.reduce((a, b) => a + b, 0);
        expect(Math.abs(sum - L.initialCloudKg) / L.initialCloudKg).toBeLessThan(1e-11);
        expect(Math.abs(L.totalAccountedKg - L.initialCloudKg) / L.initialCloudKg).toBeLessThan(1e-11);
        if (ageMyr < 0) expect(L.windAndEvaporationLostKg).toBe(0);
        expect(L.windAndEvaporationLostKg + 1e-6 * L.initialCloudKg).toBeGreaterThanOrEqual(prevLoss);
        prevLoss = L.windAndEvaporationLostKg;
      }
    }
  });
});

describe('young discs, <5 Myr rule, published disc fractions, grains, boiled proplyds, and young-disc bridge', () => {
  it('ensures every star under 5 Myr either has a disc or states an explicit physical reason why not', () => {
    const validReasons = new Set(['close-companion', 'photoevaporated', 'early-dispersal', 'remnant-stripped']);
    let withDisc = 0;
    let explainedWithout = 0;
    for (let i = 0; i < 400; i++) {
      const ageGyr = 0.0001 + (i % 48) * 0.0001;
      const spec: Spec = {
        seed: 2000 + i * 13,
        mass: 0.2 + (i % 12) * 0.25,
        age: ageGyr,
        metals: ((i % 5) - 2) * 0.15,
        ...(i % 11 === 0 ? { crowd: 24 } : {}),
        ...(i % 29 === 0 ? { dead: 14 } : {}),
      };
      const res = systemAt(spec, 0n);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      expect(res.value.ageMyr).toBeLessThan(5);
      expect(res.value.stage).not.toBe('finished');
      for (const d of res.value.discs) {
        if (d.hasDisc) {
          expect(d.alive).toBe(true);
          expect(d.noDiscReason).toBeNull();
          withDisc++;
        } else {
          expect(d.alive).toBe(false);
          expect(d.noDiscReason).not.toBeNull();
          expect(validReasons.has(d.noDiscReason!)).toBe(true);
          explainedWithout++;
        }
      }
    }
    expect(withDisc).toBeGreaterThan(150);
    expect(explainedWithout).toBeGreaterThan(40);
  });

  it('matches published disc survival fractions by age, stellar mass, and OB-cluster FUV boiling', () => {
    const fractionAt = (massSuns: number, ageMyr: number, crowd = 8, count = 320) => {
      let alive = 0;
      for (let i = 0; i < count; i++) {
        const res = systemAt({ seed: 9000 + i * 17, mass: massSuns, age: ageMyr / 1000, metals: 0, stars: 1, crowd }, 0n);
        if (res.ok && res.value.discs[0]?.alive) alive++;
      }
      return alive / count;
    };

    const sun05 = fractionAt(1.0, 0.5);
    const sun2 = fractionAt(1.0, 2.0);
    const sun5 = fractionAt(1.0, 5.0);
    const sun12 = fractionAt(1.0, 12.0);
    expect(sun05).toBeGreaterThan(0.75);
    expect(sun2).toBeGreaterThan(0.42);
    expect(sun2).toBeLessThan(0.68);
    expect(sun5).toBeGreaterThan(0.12);
    expect(sun5).toBeLessThan(0.32);
    expect(sun12).toBeLessThan(0.08);

    const lowMass10 = fractionAt(0.3, 10.0);
    const highMass2 = fractionAt(2.4, 2.0);
    expect(lowMass10).toBeGreaterThan(0.14);
    expect(lowMass10).toBeLessThan(0.36);
    expect(highMass2).toBeLessThan(sun2);

    const orionCluster2 = fractionAt(1.0, 2.0, 25);
    expect(orionCluster2).toBeLessThan(sun2 * 0.7);
  });

  it('grows larger sticky icy pebbles outside the snow line, settles pebbles thinner than gas, and bridges to kinds/young-disc', () => {
    let checkedGaps = 0;
    let checkedSnowJump = 0;
    for (let seed = 1; seed <= 160; seed++) {
      const res = systemAt({
        kind: 'spec',
        spec: { seed, mass: 1.0, age: 0.001, metals: 0.2, stars: 1 },
        environment: {
          hotStar: { massSuns: 30, luminositySuns: 1.2e5, ionizingPhotonsPerS: 3e48, distancePc: 0.44, direction: [0.6, 0.8, 0] },
        },
      }, 0n);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      const d = res.value.discs[0]!;
      if (!d.alive) continue;
      const inGapTrough = d.gaps.some(g => Math.abs(g.radiusAu - d.grainsAtSnowLine.radiusAu) < 0.75 * g.widthAu);
      if (!inGapTrough && d.innerEdgeAu < 0.5 * d.iceLinesAu.water && d.grainsAtSnowLine.radiusAu < 0.85 * d.gasOuterAu) {
        expect(d.grainsAtSnowLine.maxGrainRadiusMm).toBeGreaterThan(d.grainsAt1Au.maxGrainRadiusMm);
        checkedSnowJump++;
      }
      expect(d.grainsAtSnowLine.pebbleScaleHeightAu).toBeLessThan(d.grainsAtSnowLine.gasScaleHeightAu);
      expect(d.grainsAtSnowLine.smallDustScaleHeightAu).toBeLessThanOrEqual(d.grainsAtSnowLine.gasScaleHeightAu);

      const birthRec = birthRecordFromHostDisc(d);
      expect(recordOf(birthRec)).toHaveLength(47);
      const fieldRec = fieldDiscFromHostDisc(d);
      expect(fieldNumbers(fieldRec).length).toBe(41 + 4 * fieldRec.gaps.length);

      const boiledRow = boiledRowFromHostDisc(d);
      expect(boiledRow).not.toBeNull();
      expect(boiledRow).toHaveLength(16);
      expect(d.boiled!.awayFromHotStar[0] * 0.6 + d.boiled!.awayFromHotStar[1] * 0.8).toBeCloseTo(-1, 6);

      if (d.gaps.length > 0) checkedGaps++;
    }
    expect(checkedGaps).toBeGreaterThan(5);
    expect(checkedSnowJump).toBeGreaterThan(15);

    const matureWithBelts = systemAt({ seed: 79, mass: 1.0, age: 0.02, metals: 0.12 }, 0n);
    expect(matureWithBelts.ok).toBe(true);
    if (matureWithBelts.ok && matureWithBelts.value.debrisBelts.length > 0) {
      const beltsRec = beltsRecordFromSnapshot(matureWithBelts.value);
      expect(beltsRec).not.toBeNull();
      expect(beltsRec!.belts[0]).toHaveLength(16);
    }
  });
});

describe('formation events, thrown-out worlds, and causal rings', () => {
  it('hands dated events to exp/happenings and bare-history and tracks thrown-out worlds through ejection', () => {
    let foundEjection = false;
    for (let seed = 1; seed < 80; seed++) {
      const today = systemAt({ seed, mass: 1.1, age: 4.5, metals: 0.25 }, 0n);
      if (!today.ok || today.value.thrownOut.length === 0) continue;
      foundEjection = true;
      const ej = today.value.thrownOut[0]!;
      expect(ej.stateAtMoment).toBe('ejected');

      const before = systemAt({ seed, mass: 1.1, age: 4.5, metals: 0.25 }, momentAtAgeMyr(today.value.birthMoment, 0.5 * today.value.discs[0]!.lifetimeMyr));
      expect(before.ok).toBe(true);
      if (before.ok) {
        expect(before.value.thrownOut[0]!.stateAtMoment).toBe('growing');
        expect(before.value.system.bodies.some(b => b.id === ej.id)).toBe(true);
      }
      expect(today.value.system.bodies.some(b => b.id === ej.id)).toBe(false);

      const haps = formationHappenings(today.value.address, today.value.events);
      expect(haps.length).toBe(today.value.events.length);
      expect(haps.some(h => h.id.includes('birth:eject:'))).toBe(true);
      for (const h of haps) {
        expect(h.start <= h.peak).toBe(true);
        expect(h.peak <= h.end).toBe(true);
      }
      const epochs = bareHistoryEpochs(today.value.birthMoment, today.value.discs, today.value.settledAgeMyr, 4500);
      expect(epochs.map(e => e.stage)).toEqual(['cloud', 'falling-gas', 'disc', 'belts', 'finished']);
      break;
    }
    expect(foundEjection).toBe(true);
  });

  it('derives ring causes, matter shares, moon Lindblad gaps and spiral waves, spokes, and Laplace tilts', () => {
    let totalRings = 0;
    let withResonance = 0;
    const causesSeen = new Set<string>();
    for (let seed = 1; seed <= 120; seed++) {
      const res = systemAt({ seed, mass: 1.0, age: 4.2, metals: 0.1 }, 0n);
      if (!res.ok) continue;
      for (const r of res.value.rings) {
        totalRings++;
        causesSeen.add(r.cause);
        const matterSum = r.matter.waterIceShare + r.matter.silicateRockShare + r.matter.organicSootShare;
        expect(matterSum).toBeCloseTo(1, 10);
        expect(r.massKg).toBeGreaterThan(0);
        expect(r.tilt.laplaceRadiusM).toBeGreaterThan(0);
        if (r.features.some(f => f.kind === 'gap' || f.kind === 'density-wave')) withResonance++;
      }
    }
    expect(totalRings).toBeGreaterThan(25);
    expect(withResonance).toBeGreaterThan(3);
    expect(causesSeen.size).toBeGreaterThanOrEqual(2);
  });
});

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
        const frames = nestedWorldPairFrames(s, sysFrame, m);
        expect(pairs.length).toBeGreaterThan(0);
        expect(frames.length).toBe(pairs.length);
        const p = pairs[0]!;
        const f = frames[0]!;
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

describe('LOD conservation, FlatScene debug drawing, verb, failure handling, and register fields', () => {
  it('conserves dust mass and scattered/thermal light across glow, bands, and pieces LODs', () => {
    for (const ageGyr of [0.001, 0.025]) {
      const low = systemAt({ seed: 79, mass: 1.0, age: ageGyr, metals: 0.12 }, 0n, { radiusPx: 2 });
      const mid = systemAt({ seed: 79, mass: 1.0, age: ageGyr, metals: 0.12 }, 0n, { radiusPx: 18 });
      const high = systemAt({ seed: 79, mass: 1.0, age: ageGyr, metals: 0.12 }, 0n, { radiusPx: 80 });
      expect(low.ok && mid.ok && high.ok).toBe(true);
      if (!low.ok || !mid.ok || !high.ok) continue;
      expect(low.value.levels[0]!.chosenLevel).toBe('glow');
      expect(mid.value.levels[0]!.chosenLevel).toBe('bands');
      expect(high.value.levels[0]!.chosenLevel).toBe('pieces');

      for (const bundle of high.value.levels) {
        const bandDust = bundle.bands.reduce((s, b) => s + b.dustMassKg, 0);
        const pieceDust = bundle.pieces.reduce((s, p) => s + p.dustMassKg, 0);
        const bandScat = bundle.bands.reduce((s, b) => s + b.scatteredWatts, 0);
        const pieceScat = bundle.pieces.reduce((s, p) => s + p.scatteredWatts, 0);
        expect(Math.abs(bandDust - bundle.glow.totalDustMassKg) / Math.max(bundle.glow.totalDustMassKg, 1)).toBeLessThan(1e-10);
        expect(Math.abs(pieceDust - bundle.glow.totalDustMassKg) / Math.max(bundle.glow.totalDustMassKg, 1)).toBeLessThan(1e-10);
        expect(Math.abs(bandScat - bundle.glow.scatteredWatts) / Math.max(bundle.glow.scatteredWatts, 1)).toBeLessThan(1e-10);
        expect(Math.abs(pieceScat - bundle.glow.scatteredWatts) / Math.max(bundle.glow.scatteredWatts, 1)).toBeLessThan(1e-10);
      }
    }
  });

  it('draws 3D birth rings/lines/marks and screen timeline, answers every births verb action, and surfaces typed faults', () => {
    const out = new FlatScene(GLYPHS);
    const frame = systemFrame(makeSystem({ seed: 79, mass: 1, age: 4.6, metals: 0.12 }), universeFrame(), [0, 0, 0]);
    const young = systemAt('system:79?age=0.0002&mass=1&metals=0.12', 0n);
    expect(young.ok).toBe(true);
    if (!young.ok) return;

    const drawn = drawSystemBirth(out, frame, young.value);
    expect(drawn.linesAdded).toBeGreaterThan(20);
    expect(drawn.marksAdded).toBeGreaterThan(5);
    const tl = drawBirthTimeline(out, young.value, { widthPx: 1280, heightPx: 720, writeLabels: true });
    expect(tl.ticksDrawn).toBe(8);
    expect(tl.cursorXPx).toBeGreaterThan(tl.x0Px);
    expect(tl.cursorXPx).toBeLessThan(tl.x1Px);
    expect(out.letters.count).toBeGreaterThan(0);

    for (const action of ['at', 'timeline', 'disc', 'rings', 'company', 'levels', 'why'] as const) {
      const res = answerBirths({ args: [action, 'system:79?age=0.001'] });
      expect(res.ok, action).toBe(true);
    }
    const dbl = answerBirths({ args: ['double', '1', '1', '60000', '1', '1'] });
    expect(dbl.ok).toBe(true);

    expect(answerBirths({ args: ['at', 'bad-address'] })).toMatchObject({ ok: false, error: { kind: 'invalid-address' } });
    expect(answerBirths({ args: ['unknown-subcommand'] })).toMatchObject({ ok: false, error: { kind: 'usage' } });
    expect(systemAt({ seed: 1, mass: 1, age: 0.001, metals: 0, birth: 'class-0' }, 0n)).toMatchObject({ ok: false, error: { kind: 'kept-record' } });
  });

  it('registers system.grains (no longer missing) and disc pebble/lifetime fields in the field register', () => {
    const grainsField = fieldOf('system.grains');
    expect(grainsField.state).toBe('used');
    expect(fieldList.find(f => f.id === 'system.grains')?.why).toBeUndefined();

    const source = new FieldSource(1);
    const host = source.host({ ticks: '0', galaxy: HOME, star: [0, 0, 0, 0, 5] });
    const site = fieldSite(host, { systemM: [2.5 * AU, 0, 0] });

    const maxMm = readField(grainsField, site);
    expect(typeof maxMm).toBe('number');
    expect(maxMm as number).toBeGreaterThan(0);

    const mix = grainsField.mix!(site);
    expect(mix).toBeDefined();
    const totalShare = Array.from(mix!.share).reduce((a, b) => a + b, 0);
    expect(totalShare).toBeCloseTo(1, 10);

    for (const id of ['system.birthStage', 'system.discLifetime', 'system.maxGrain', 'system.pebbleShare', 'system.pebbleHeight']) {
      const val = readField(fieldOf(id), site);
      expect(val, id).not.toBeNull();
    }
  });
});
