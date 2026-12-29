import { describe, expect, it } from 'vitest';
import { HappeningCalendar } from '../../../../../src/makers/shared/happenings/calendar';
import { compactFlares, geomagneticStorms, stellarFlareActivity, stellarFlares } from '../../../../../src/makers/shared/happenings/laws/flares';
import { galaxyTransients, petersMergerTimeS, systemTransients, transientLightAt } from '../../../../../src/makers/shared/happenings/laws/transients';
import { lives } from '../../../../../src/makers/shared/happenings/lives';
import type { AuroralOval, StellarWindSample } from '../../../../../src/makers/cosmos/magnetism/records';
import type { Galaxy } from '../../../../../src/universe/census/galaxy';
import { ownSeed, SUN_KG, SUN_M, type StarSystem } from '../../../../../src/universe/systems/record';
import { COMPACTS, compactSystem, flareAt } from '../../../../../src/universe/systems/stars/compact';
import { holeSystem } from '../../../../../src/universe/systems/stars/hole';
import { PAIRS, pairSystem } from '../../../../../src/universe/systems/stars/feeding/record';
import { SECOND, steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { SOL } from './earth';

const DAY = steps(86400);
const YEAR = steps(YEAR_S);

describe('watchable cosmic transients (#148)', () => {
  it('computes kilonova merger time from Peters gravitational-wave inspiral', () => {
    const first = { ...SOL, id: 'ns1', name: 'NS A', mass: 1.4 * SUN_KG, radius: 12000, compact: COMPACTS['pulsar-j0030'].compact };
    const second = { ...SOL, id: 'ns2', name: 'NS B', mass: 1.4 * SUN_KG, radius: 12000, compact: COMPACTS['pulsar-j0740'].compact };
    const separationM = 2.0e8;
    const system: StarSystem = {
      spec: { seed: 7, mass: 2.8, age: 1, metals: 0 },
      pairs: [{ id: 'ns-pair', members: ['ns1', 'ns2'], about: null, orbit: { a: separationM, e: 0, inc: 0, node: 0, peri: 0, phase: 0 } }],
      belts: [],
      bodies: [first, second],
    };
    const expectedS = petersMergerTimeS(first.mass, second.mass, separationM, 0);
    expect(expectedS).toBeGreaterThan(0);
    const laws = systemTransients('sys', system);
    const kilonovaLaw = laws.find(l => l.kind === 'kilonova');
    expect(kilonovaLaw).toBeDefined();
    const found = kilonovaLaw!.between({ from: steps(expectedS) - DAY, to: steps(expectedS) + 20n * DAY });
    expect(found.happenings).toHaveLength(1);
    const kn = found.happenings[0]!;
    expect(kn.kind).toBe('kilonova');
    expect(kn.unit).toBe('W');
    expect(kn.start < kn.peak && kn.peak < kn.end).toBe(true);

    const before = transientLightAt(kn, kn.start - SECOND);
    const rising = transientLightAt(kn, kn.start + (kn.peak - kn.start) / 2n);
    const atPeak = transientLightAt(kn, kn.peak);
    const fading = transientLightAt(kn, kn.peak + 5n * DAY);
    const after = transientLightAt(kn, kn.end + SECOND);
    expect(before.active).toBe(false);
    expect(rising.stage).toBe('rising');
    expect(atPeak.shareOfPeak).toBeCloseTo(1, 6);
    expect(fading.stage).toBe('fading');
    expect(fading.powerW).toBeGreaterThan(0);
    expect(fading.powerW).toBeLessThan(atPeak.powerW);
    expect(after.active).toBe(false);
  });

  it('tells active torn stars around a black hole and obeys the Hills mass limit in galaxies', () => {
    const tornSystem = holeSystem({ seed: 1, mass: 1e6, age: 5, metals: 0, fed: 0.5, disc: 'torn' });
    const tornLaws = systemTransients('hole-sys', tornSystem);
    const active = new HappeningCalendar(tornLaws).between({ from: 0n, to: DAY });
    expect(active.ok && active.value.happenings.some(h => h.kind === 'torn-star')).toBe(true);

    const smallBhGalaxy = { stars: 1e10, sfr: 2, blackHole: 2e6 } as Galaxy;
    const giantBhGalaxy = { stars: 1e11, sfr: 0.1, blackHole: 5e9 } as Galaxy;
    const smallLaws = galaxyTransients('gal/small', 42, smallBhGalaxy);
    const giantLaws = galaxyTransients('gal/giant', 42, giantBhGalaxy);
    expect(smallLaws.map(l => l.kind).sort()).toEqual(['kilonova', 'supernova', 'torn-star']);
    expect(giantLaws.map(l => l.kind).sort()).toEqual(['kilonova', 'supernova']);

    const cal = new HappeningCalendar(smallLaws);
    const nextSn = cal.next(0n, { kind: 'supernova' });
    const nextKn = cal.next(0n, { kind: 'kilonova' });
    const nextTde = cal.next(0n, { kind: 'torn-star' });
    expect(nextSn.ok && nextSn.value.kind).toBe('supernova');
    expect(nextKn.ok && nextKn.value.kind).toBe('kilonova');
    expect(nextTde.ok && nextTde.value.kind).toBe('torn-star');

    const tde = nextTde.ok ? nextTde.value : undefined;
    expect(tde).toBeDefined();
    const peakLight = transientLightAt(tde!, tde!.peak);
    const lateLight = transientLightAt(tde!, tde!.peak + 90n * DAY);
    expect(peakLight.shareOfPeak).toBeCloseTo(1, 6);
    expect(lateLight.shareOfPeak).toBeLessThan(0.2);
    expect(lateLight.shareOfPeak).toBeGreaterThan(0.01);
  });

  it('gives supernovae in system lives a watchable rise and fade', () => {
    const laws = lives('massive', { seed: 3, mass: 12, age: 0.01, metals: 0 });
    const snLaw = laws.find(l => l.kind === 'supernova');
    expect(snLaw).toBeDefined();
    const sn = new HappeningCalendar(laws).next(0n, { kind: 'supernova' });
    expect(sn.ok).toBe(true);
    if (sn.ok) {
      expect(sn.value.peak > sn.value.start).toBe(true);
      expect(sn.value.end > sn.value.peak).toBe(true);
      expect(transientLightAt(sn.value, sn.value.peak).shareOfPeak).toBeCloseTo(1, 6);
    }
  });

  it('tells dwarf nova outbursts and X-ray bursts for feeding pairs', () => {
    const dnSystem = pairSystem({ seed: 1, mass: 1, age: 4, metals: 0, compact: 'dwarf-nova' satisfies keyof typeof PAIRS });
    const dnLaws = systemTransients('dn', dnSystem);
    expect(dnLaws.some(l => l.kind === 'dwarf-nova')).toBe(true);
    const nextDn = new HappeningCalendar(dnLaws).next(0n, { kind: 'dwarf-nova' });
    expect(nextDn.ok && nextDn.value.unit).toBe('kg/s');

    const xrbSystem = pairSystem({ seed: 2, mass: 1, age: 4, metals: 0, compact: 'x-ray-burst' satisfies keyof typeof PAIRS });
    const xrbLaws = systemTransients('xrb', xrbSystem);
    expect(xrbLaws.some(l => l.kind === 'x-ray-burst')).toBe(true);
    const nextXrb = new HappeningCalendar(xrbLaws).next(0n, { kind: 'x-ray-burst' });
    expect(nextXrb.ok && nextXrb.value.unit).toBe('W');
  });
});

describe('flares from magnetism and compact stars', () => {
  it('matches compact.ts magnetar giant flare moments identically', () => {
    const system = compactSystem({ seed: 19, mass: 1.4, age: 0.001, metals: 0, compact: 'magnetar-flare' });
    const law = compactFlares('mag', system);
    expect(law).toBeDefined();
    const cal = new HappeningCalendar([law!]);
    const next = cal.next(0n, { kind: 'flare' });
    expect(next.ok).toBe(true);
    if (next.ok) {
      const star = system.bodies[0]!;
      const plasma = flareAt(star.compact!, ownSeed(system, star), next.value.start + 10n * SECOND);
      expect(plasma).not.toBeNull();
      expect(flareAt(star.compact!, ownSeed(system, star), next.value.start - 10n * SECOND)).toBeNull();
    }
  });

  it('draws deterministic, order-independent stellar flares from time-invariant stellar properties', () => {
    const activity = stellarFlareActivity(
      { spinPeriodS: 12 * 86400, shape: { meanRadiusM: SUN_M } as never },
      { regime: 'stellar-cycle', surfaceEquatorialDipoleT: 1e-4 },
    );
    expect(activity).toBeGreaterThan(1);
    const law = stellarFlares('sun', 'Sol', 42, activity)!;
    const whole = law.between({ from: 0n, to: YEAR }).happenings.map(h => h.id).sort();
    expect(whole.length).toBeGreaterThan(20);
    const halves = [
      ...law.between({ from: 0n, to: YEAR / 2n }).happenings,
      ...law.between({ from: YEAR / 2n, to: YEAR }).happenings,
    ];
    expect([...new Set(halves.map(h => h.id))].sort()).toEqual(whole);
  });

  it('reports an active geomagnetic storm when wind.cmeActive is true', () => {
    const wind: StellarWindSample = {
      distanceM: 1.5e11, distanceAu: 1, speedKmS: 850, radialVelocityMs: [8.5e5, 0, 0],
      protonDensityCm3: 24, fieldVectorNt: [0, 0, -18], fieldMagnitudeNt: 18,
      dynamicPressurePa: 2.9e-8, temperatureK: 3e5, gustFactor: 2.1, cmeActive: true, stormDrive: 9,
    };
    const oval = { present: true, totalPowerW: 4.5e11 } as AuroralOval;
    const law = geomagneticStorms('sun/earth', 'Earth', 0n, wind, oval);
    expect(law).not.toBeNull();
    const told = law!.between({ from: 0n, to: SECOND });
    expect(told.happenings).toHaveLength(1);
    expect(told.happenings[0]!.strength).toBe(4.5e11);
    expect(geomagneticStorms('sun/earth', 'Earth', 0n, { ...wind, cmeActive: false }, oval)).toBeNull();
  });
});
