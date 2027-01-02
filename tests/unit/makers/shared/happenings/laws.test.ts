import { describe, expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { HappeningCalendar } from '../../../../../src/makers/shared/happenings/calendar';
import { changesAsHappenings, PREVENT_FIELD } from '../../../../../src/makers/shared/happenings/laws/changes';
import { crustLaws } from '../../../../../src/makers/shared/happenings/laws/crust';
import { mindMigrations } from '../../../../../src/makers/shared/happenings/laws/migrations';
import { peopleHappenings, workHappenings } from '../../../../../src/makers/shared/happenings/laws/peoples';
import { waterHappenings } from '../../../../../src/makers/shared/happenings/laws/waters';
import { weatherLightning, weatherStorms } from '../../../../../src/makers/shared/happenings/laws/weather';
import type { Peoples } from '../../../../../src/makers/built/settlements/gives';
import type { SystemSpaceWorks } from '../../../../../src/makers/built/space-works/levels';
import type { Crust } from '../../../../../src/makers/land/planet-sites/living/gives';
import type { Waters } from '../../../../../src/makers/land/waters/gives';
import type { Weather } from '../../../../../src/makers/land/weather/gives';
import type { Minds } from '../../../../../src/makers/life/minds/gives';
import { SECOND, steps, YEAR_S } from '../../../../../src/universe/time/clock';

const DAY = steps(86400);
const YEAR = steps(YEAR_S);

describe('face-backed happening laws', () => {
  it('reads weather storms and lightning from the Weather face and refuses oversized spans', () => {
    const birth = -2n * DAY;
    const death = 5n * DAY;
    const weather: Weather = {
      storms: [{
        id: 'tc:N:0:1',
        name: 'Korin',
        kind: 'tropical-cyclone',
        slot: 0,
        windowNumber: 1n,
        birthMoment: birth,
        deathMoment: death,
        ageShare: 0.3,
        centerDir: [1, 0, 0],
        radiusM: 3e5,
        peakWindMS: 48,
        centralPressureAnomalyPa: -6200,
        hemisphereSign: 1,
        steeringEastMS: -5,
        steeringNorthMS: 2,
        frontStrength: 0,
        strength: 0.9,
      }],
      at: () => succeeded({
        sky: { storm: { flashRatePerKm2H: 3.5 } },
      } as never),
      windMS: () => succeeded([10, 0, 0]),
    };

    const stormLaw = weatherStorms('w', 6.371e6, weather)!;
    const now = stormLaw.between({ from: 0n, to: SECOND });
    expect(now.happenings).toHaveLength(1);
    expect(now.happenings[0]).toMatchObject({ kind: 'storm', strength: 48, unit: 'm/s', label: 'Tropical cyclone Korin' });

    const far = stormLaw.between({ from: 0n, to: SECOND, area: { middle: [-1, 0, 0], radiusM: 1e5 } });
    expect(far.happenings).toHaveLength(0);

    const huge = stormLaw.between({ from: 0n, to: 500n * YEAR });
    expect(huge.tooMany).toHaveLength(1);

    const boltLaw = weatherLightning('w', 0n, weather);
    const bolts = boltLaw.between({ from: 0n, to: SECOND, area: { middle: [1, 0, 0], radiusM: 5e4 } });
    expect(bolts.happenings).toHaveLength(1);
    expect(bolts.happenings[0]).toMatchObject({ kind: 'lightning', strength: 3.5, unit: 'flashes/km²/h' });
  });

  it('reads surge and flood happenings from the Waters face', () => {
    const waters: Waters = {
      at: () => succeeded({
        happening: { kind: 'storm-surge', severityShare: 0.6, excessLevelM: 1.8, tideSchedule: { currentM: 0.4, rangeM: 1.2, rising: true, hoursToNextHigh: 2, hoursToNextLow: 8 } },
        why: 'onshore cyclone wind piles sea water against the coast',
      } as never),
    };
    const laws = waterHappenings('w', 0n, waters);
    const cal = new HappeningCalendar(laws);
    const found = cal.between({ from: 0n, to: SECOND, area: { middle: [1, 0, 0], radiusM: 1e4 } }, { kind: 'storm-surge' });
    expect(found.ok && found.value.happenings).toHaveLength(1);
    if (found.ok) expect(found.value.happenings[0]).toMatchObject({ kind: 'storm-surge', strength: 1.8, unit: 'm' });
  });

  it('derives quakes and eruptions purely from the Crust face', () => {
    const crust: Crust = {
      at: ({ direction: d }) => {
        const nearBelt = Math.abs(d[2]) < 0.25;
        return succeeded({
          edge: nearBelt ? 'meeting' : 'none',
          edgeM: nearBelt ? 2e4 : 2e6,
          heatWm2: nearBelt ? 0.14 : 0.06,
          crustMyr: 80,
          continental: false,
          driftMS: [2e-9, 0, 0],
          nearVent: nearBelt && d[0] > 0.7,
        });
      },
    };
    const built = crustLaws({ address: 'w', seed: 11, radiusM: 6.371e6 }, crust);
    expect(built).not.toBeNull();
    const cal = new HappeningCalendar([built!.quakes, built!.eruptions]);
    const nextQuake = cal.next(0n, { kind: 'quake' });
    const nextEruption = cal.next(0n, { kind: 'eruption' });
    expect(nextQuake.ok && nextQuake.value.unit).toBe('Mw');
    expect(nextEruption.ok && nextEruption.value.unit).toBe('VEI');
  });

  it('groups migrating individuals from the Minds face', () => {
    const minds: Minds = {
      near: () => succeeded([
        { individual: 1, species: 'caribou', atM: [6.371e6, 100, 0], doing: 'migrating north', why: 'seasonal forage' },
        { individual: 2, species: 'caribou', atM: [6.371e6, 120, 0], doing: 'migrating north', why: 'seasonal forage' },
        { individual: 3, species: 'fox', atM: [6.371e6, 50, 0], doing: 'resting', why: 'sheltered' },
      ]),
    };
    const law = mindMigrations('w', 0n, minds);
    const found = law.between({ from: 0n, to: SECOND, area: { middle: [1, 0, 0], radiusM: 5000 } });
    expect(found.happenings).toHaveLength(1);
    expect(found.happenings[0]).toMatchObject({ kind: 'migration', strength: 2, unit: 'individuals', label: 'caribou migration' });
  });

  it('turns Peoples milestones/shocks and SpaceWorks builds into calendar laws', () => {
    const peoples: Peoples = {
      people: {
        peopleSeed: 55,
        originMoment: 0n,
        milestones: [{ id: 'orbital-flight', elapsedYears: 120, reachedMoment: 120n * YEAR, cause: 'reached orbit' }],
        shocks: [{ kind: 'famine', startYears: 50, durationYears: 4, severity: 0.3, startMoment: 50n * YEAR, cause: 'crop failure' }],
        fall: { years: 5000, cause: 'resource exhaustion' },
      } as never,
      sites: () => succeeded([]),
    };
    const pLaws = peopleHappenings('w', peoples);
    const pCal = new HappeningCalendar(pLaws);
    const shock = pCal.next(0n, { kind: 'shock' });
    const milestone = pCal.next(0n, { kind: 'milestone' });
    expect(shock.ok && shock.value.strength).toBe(0.3);
    expect(milestone.ok && milestone.value.start).toBe(120n * YEAR);

    const works: SystemSpaceWorks = {
      stations: [{ record: { id: 'st-1', name: 'High Ring', family: 'orbital-habitat', foundedMoment: 10n * YEAR, buildDurationYears: 5, totalWetMassKg: 4e8 } }],
      greatWorks: [{ record: { id: 'gw-1', name: 'Sky Hook', kind: 'orbital-lift', foundedMoment: 20n * YEAR, buildDurationYears: 12, massNeededKg: 2e11 } }],
    } as never;
    const wLaw = workHappenings('sys', works)!;
    const all = wLaw.between({ from: 0n, to: 100n * YEAR }).happenings;
    expect(all).toHaveLength(2);
    expect(all.map(h => h.unit)).toEqual(['kg', 'kg']);
  });

  it('wires saved Changes records into PeoplesHappenings to prevent and record events', () => {
    const people = changesAsHappenings('w', [
      { op: 'set', field: PREVENT_FIELD, value: 'w/quake/1', since: '0', order: 0 },
      { op: 'set', field: 'name', value: 'Haven', since: String(10n * DAY), order: 1 },
    ]);
    expect(people.prevented('w/quake/1')).toBe(true);
    expect(people.prevented('w/quake/2')).toBe(false);
    const made = people.made({ from: 0n, to: 20n * DAY });
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ kind: 'change', label: 'Saved change: name', start: 10n * DAY });
  });
});
