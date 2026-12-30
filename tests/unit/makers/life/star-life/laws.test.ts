import { describe, expect, it } from 'vitest';
import { UniverseClock, steps } from '../../../../../src/universe/time/clock';
import { MOST, NONE } from '../../../../../src/universe/common';
import { formSystem } from '../../../../../src/universe/systems/make';
import {
  ASTROPHAGE_CELL,
  INVENTED,
  PHYSICS,
  SOLAR,
  cellMassKg,
  coatMassKg,
  gravityAtDistanceMps2,
  hungerFloatHeightRadii,
  radiationPushMps2,
  storeCapacityJ,
} from '../../../../../src/makers/life/star-life/constants';
import { boundedBell } from '../../../../../src/makers/life/star-life/random';
import {
  evaluateHostSuitability,
  starHostFromSystem,
  type StarHost,
} from '../../../../../src/makers/life/star-life/spread/host';
import {
  NEIGHBOURS_NEEDED_PC,
  queryNearbyOrigins,
  retardedMomentAtObserver,
  spreadToStarAt,
} from '../../../../../src/makers/life/star-life/growth/spread';
import { orbitalBeltFactorAt } from '../../../../../src/makers/life/star-life/growth/cover';
import { assembleStarLifeFace, starLifeFaceAt } from '../../../../../src/makers/life/star-life/face';
import { particleCountsOf } from '../../../../../src/makers/life/star-life/flight/particles';
import { starLifeRegisterFields } from '../../../../../src/makers/life/star-life/debug';
import type { Vec3 } from '../../../../../src/makers/life/star-life/growth/surface-noise';
import { OWNERS, PORTED, survive } from '../../../../../src/makers/life/star-life/rules';
import { arrivalAt, BLOOM, landing, SUN_HOST, yearOf } from './sun-host';

describe('star-life laws', () => {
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
      const posPc: Vec3 = [(i % 10) * 140 - 600, Math.floor(i / 10) * 140 - 600, (i % 3 - 1) * 90];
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
    const stars = Array.from({ length: 24 }, (_, i) => ({ host: { ...SUN_HOST, starSeed: 5000 + i, worlds: SUN_HOST.worlds.map(w => ({ ...w, n2Share: 0 })) }, positionPc: [(i % 4) * 2, (i >> 2) * 2, 0] as Vec3 }));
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

  it('conserves energy (light lost = power stored + shell heat + Petrova line) and dims every wavelength but its own line equally', () => {
    const suitability = evaluateHostSuitability(SUN_HOST, MOST);
    const face = assembleStarLifeFace({
      host: SUN_HOST,
      suitability,
      arrival: arrivalAt(BLOOM),
      moment: steps(BLOOM * PHYSICS.julianYearS),
    });

    for (const um of [1e-4, 0.25, 0.465, 0.55, 0.656, 2.2, 7.83, 25.7, 26.3, 3e4]) {
      expect(face.transmittedLight(1000, um) / 1000).toBeCloseTo(1 - face.coverMean, 12);
      expect(face.transmittedLight(1000, um, [1, 0, 0]) / 1000).toBeCloseTo(1 - face.orbitalPlaneCover, 12);
      expect(face.warmthLight(um)).toBeGreaterThanOrEqual(0);
    }
    expect(face.transmittedLight(1000, 25.984)).toBe(1000);
    expect(face.warmthLight(25.984)).toBe(0);
    expect(face.warmthLight(10)).toBeGreaterThan(1e6 * face.warmthLight(0.55));
    expect(face.lineLightWSr(1)).toBeGreaterThan(100 * face.lineLightWSr(-.9));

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
});
