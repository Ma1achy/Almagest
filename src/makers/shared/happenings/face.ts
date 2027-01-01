import { failed, succeeded, unhandled } from '../../../core/result';
import type { Answer, AnswerFault, Face, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts, WHOLE_UNIVERSE, type PlaceKey } from '../../../universe/address/place-key';
import type { Dated } from '../../../universe/ages/face';
import { kinOf } from '../../../universe/ages/galaxy';
import { openCatalogue, type Sky } from '../../../universe/catalogue';
import { catalogueAddress } from '../../../universe/catalogue/address';
import { galaxiesOf } from '../../../universe/census/causes';
import { bodyOf, stars, worldSeed, type Body, type StarSystem } from '../../../universe/systems/record';
import { YEAR_S, type Moment } from '../../../universe/time/clock';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { formations } from './births';
import { HappeningCalendar, NOBODY, type CalendarFault, type PeoplesHappenings, type Wanted } from './calendar';
import type { Happenings, MissingLaw } from './gives';
import { falls } from './ground';
import { changesAsHappenings, type ChangeEntry } from './laws/changes';
import { crustLaws } from './laws/crust';
import { compactFlares, geomagneticStorms, stellarFlareActivity, stellarFlares } from './laws/flares';
import { mindMigrations } from './laws/migrations';
import { peopleHappenings, workHappenings } from './laws/peoples';
import { galaxyTransients, systemTransients } from './laws/transients';
import { waterHappenings } from './laws/waters';
import { weatherLightning, weatherStorms } from './laws/weather';
import { auroraLaws } from './laws/aurora';
import { fireLaws, fuelFrom } from './laws/burning';
import { landLaws } from './laws/land';
import { placeHours } from './laws/place-hours';
import { skySightLaws } from './laws/sky-sights';
import type { Weather } from '../../land/weather/gives';
import { fireRiskOf } from '../../../core/physics/matter/weather/fire-weather';
import type { BodyEnvironment } from '../../cosmos/magnetism/face';
import { joinings, lives } from './lives';
import { novae } from './novae';
import { overlaps, type Happening, type HappeningLaw, type Span, type Told } from './record';
import { eclipses, tides } from './sky';

const RARE_S = 1e9 * YEAR_S;
// source: CODATA and IAU 2015, sunlight at the Earth's distance, W/m2.
const EARTH_SUNLIGHT_WM2 = 1361;

function hasSolidGround(body: Body): boolean {
  return body.make === 'rock' || body.make === 'sea' || body.make === 'ice';
}

function datedLaw(address: string, kind: string, items: readonly Dated[]): HappeningLaw | null {
  if (!items.length) return null;
  const all: Happening[] = items.map((item, index) => ({
    id: `${address}/${kind}/${index}/${item.what.replaceAll(' ', '-')}`,
    kind,
    label: item.what,
    start: item.moment,
    peak: item.moment,
    end: item.moment,
    strength: 1,
    unit: 'event',
    why: item.why,
  }));
  return {
    kind,
    everyS: RARE_S,
    between: span => ({ happenings: all.filter(h => overlaps(h, span)), tooMany: [] }),
  };
}

function noteMissing(missing: MissingLaw[], kind: string, fault: AnswerFault): AnswerFault | null {
  switch (fault.kind) {
    case 'not-in-yet':
      missing.push({ kind, what: `${fault.face} face not in yet` });
      return null;
    case 'part-not-in-yet':
      missing.push({ kind, what: fault.what });
      return null;
    case 'off':
    case 'nothing-there':
      return null;
    case 'outside-law':
      missing.push({ kind, what: fault.says });
      return null;
    case 'circle':
    case 'not-loaded':
      return fault;
    default:
      return unhandled(fault);
  }
}

function calendarFaultToAnswer(address: PlaceKey, error: CalendarFault, missing: readonly MissingLaw[]): AnswerFault {
  switch (error.kind) {
    case 'ends before it begins':
      return { kind: 'outside-law', law: 'happenings', says: 'The span ends before it begins' };
    case 'nobody makes these': {
      const match = missing.find(m => m.kind === error.named);
      return { kind: 'part-not-in-yet', what: match ? match.what : `happenings of kind ${error.named}` };
    }
    case 'none found':
      return { kind: 'nothing-there', address, what: `${error.named} happening` };
    default:
      return unhandled(error);
  }
}

function wrapCalendar(
  address: PlaceKey,
  moment: Moment,
  laws: readonly HappeningLaw[],
  people: PeoplesHappenings,
  missing: readonly MissingLaw[],
): Happenings {
  const allLaws: HappeningLaw[] = [
    ...laws,
    { kind: 'change', everyS: YEAR_S, between: span => ({ happenings: [...people.made(span)], tooMany: [] }) },
  ];
  const calendar = new HappeningCalendar(allLaws, { prevented: id => people.prevented(id), made: () => [] });
  const kinds = [...new Set(calendar.kinds)];
  return {
    address,
    moment,
    kinds,
    missing,
    between(span: Span, kind?: string): Answer<Told> {
      const told = calendar.between(span, { kind });
      return told.ok ? told : failed(calendarFaultToAnswer(address, told.error, missing));
    },
    next(after: Moment, wanted?: Wanted): Answer<Happening> {
      const found = calendar.next(after, wanted);
      return found.ok ? found : failed(calendarFaultToAnswer(address, found.error, missing));
    },
    last(before: Moment, wanted?: Wanted): Answer<Happening> {
      const found = calendar.last(before, wanted);
      return found.ok ? found : failed(calendarFaultToAnswer(address, found.error, missing));
    },
  };
}

async function changesAt(take: Take, asked: PlaceAsked, missing: MissingLaw[]): Promise<Answer<PeoplesHappenings>> {
  const face = await take('changes');
  if (!face.ok) {
    const hard = noteMissing(missing, 'change', face.error);
    return hard ? failed(hard) : succeeded(NOBODY);
  }
  const opened = await face.value.of(asked);
  if (!opened.ok) {
    const hard = noteMissing(missing, 'change', opened.error);
    return hard ? failed(hard) : succeeded(NOBODY);
  }
  return succeeded(changesAsHappenings(asked.address, opened.value.records as readonly ChangeEntry[]));
}

async function addStellarFlares(
  take: Take,
  starAddress: PlaceKey,
  bodyAddress: PlaceKey,
  star: Body,
  moment: Moment,
  laws: HappeningLaw[],
  missing: MissingLaw[],
): Promise<AnswerFault | null> {
  const mag = await take('magnetism');
  if (!mag.ok) return noteMissing(missing, 'flare', mag.error);
  const env = await mag.value.of({ address: bodyAddress, moment });
  if (!env.ok) return noteMissing(missing, 'flare', env.error);
  if (env.value.kind === 'star') {
    const activity = stellarFlareActivity(env.value.inside, env.value.field);
    const flareLaw = stellarFlares(starAddress, star.name, env.value.field.seed, activity);
    if (flareLaw) laws.push(flareLaw);
  }
  return null;
}

async function addHourlyLaws(
  take: Take,
  worldAddress: PlaceKey,
  system: StarSystem,
  world: Body,
  moment: Moment,
  weather: Required<Pick<Weather, 'dated'>>,
  environment: Extract<BodyEnvironment, { kind: 'world' }> | undefined,
  laws: HappeningLaw[],
  missing: MissingLaw[],
): Promise<AnswerFault | null> {
  const placeFor = placeHours(weather), seed = worldSeed(system, world);
  laws.push(...skySightLaws(worldAddress, placeFor), ...landLaws(worldAddress, placeFor));
  if (environment) {
    laws.push(...auroraLaws(worldAddress, {
      seed,
      radiusM: world.radius,
      oval: environment.oval,
      fieldTurnRad: environment.field.rotationAngleRad,
      starShare: environment.insolationWm2 / EARTH_SUNLIGHT_WM2,
    }, placeFor));
  }
  if (world.make !== 'sea') return null;
  const lifeFace = await take('life');
  if (!lifeFace.ok) return noteMissing(missing, 'fire', lifeFace.error);
  const life = await lifeFace.value.of({ address: worldAddress, moment });
  if (!life.ok) return noteMissing(missing, 'fire', life.error);
  const grown = new Map<string, ReturnType<typeof fuelFrom> | undefined>();
  const vegetation = (direction: Vector3) => {
    const key = direction.map(x => x.toFixed(4)).join();
    if (!grown.has(key)) {
      const web = life.value.web({ direction, cellM: 100 });
      const dry = web.ok ? web.value.place.dry : undefined;
      const burns = web.ok && dry && fireRiskOf(dry.oxygenShare, dry.wetness, dry.warmestMonthC) > 0;
      grown.set(key, burns ? fuelFrom(web.value.cover.share, web.value.cover.heightM) : undefined);
    }
    return grown.get(key);
  };
  laws.push(...fireLaws(worldAddress, seed, vegetation, placeFor));
  return null;
}

async function addWorldLaws(
  take: Take,
  universe: UniverseAsked,
  worldAddress: PlaceKey,
  system: StarSystem,
  world: Body,
  moment: Moment,
  laws: HappeningLaw[],
  missing: MissingLaw[],
): Promise<AnswerFault | null> {
  const sky = { address: worldAddress, system, world };
  laws.push(eclipses(sky));
  if (world.make === 'sea') laws.push(tides(sky));

  if (hasSolidGround(world)) {
    const plain = { address: worldAddress, seed: worldSeed(system, world), radiusM: world.radius };
    laws.push(falls({ ...plain, massKg: world.mass }));

    const crustFace = await take('crust');
    if (!crustFace.ok) {
      const hard = noteMissing(missing, 'quake', crustFace.error);
      if (hard) return hard;
    } else {
      const crust = await crustFace.value.of({ address: worldAddress, moment });
      if (!crust.ok) {
        const hard = noteMissing(missing, 'quake', crust.error);
        if (hard) return hard;
      } else {
        const built = crustLaws(plain, crust.value);
        if (built) laws.push(built.quakes, built.eruptions);
      }
    }
  }

  let environment: Extract<BodyEnvironment, { kind: 'world' }> | undefined;
  const magFace = await take('magnetism');
  if (magFace.ok) {
    const env = await magFace.value.of({ address: worldAddress, moment });
    if (!env.ok) {
      const hard = noteMissing(missing, 'geomagnetic-storm', env.error);
      if (hard) return hard;
    } else if (env.value.kind === 'world') {
      environment = env.value;
      const geo = geomagneticStorms(worldAddress, world.name, moment, env.value.wind, env.value.oval);
      if (geo) laws.push(geo);
    }
  }

  const weatherFace = await take('weather');
  if (!weatherFace.ok) {
    const hard = noteMissing(missing, 'storm', weatherFace.error);
    if (hard) return hard;
  } else {
    const air = await weatherFace.value.of({ address: worldAddress, moment });
    if (!air.ok) {
      const hard = noteMissing(missing, 'storm', air.error);
      if (hard) return hard;
    } else {
      const stormLaw = weatherStorms(worldAddress, world.radius, air.value);
      if (stormLaw) laws.push(stormLaw);
      const { dated } = air.value;
      if (!dated) laws.push(weatherLightning(worldAddress, moment, air.value));
      else {
        const hard = await addHourlyLaws(take, worldAddress, system, world, moment, { dated }, environment, laws, missing);
        if (hard) return hard;
      }
    }
  }

  const watersFace = await take('waters');
  if (!watersFace.ok) {
    const hard = noteMissing(missing, 'water', watersFace.error);
    if (hard) return hard;
  } else {
    const water = await watersFace.value.of({ address: worldAddress, moment });
    if (!water.ok) {
      const hard = noteMissing(missing, 'water', water.error);
      if (hard) return hard;
    } else {
      laws.push(...waterHappenings(worldAddress, moment, water.value));
    }
  }

  if (universe.how.imagined > 0) {
    const mindsFace = await take('minds');
    if (!mindsFace.ok) {
      const hard = noteMissing(missing, 'migration', mindsFace.error);
      if (hard) return hard;
    } else {
      const minds = await mindsFace.value.of({ address: worldAddress, moment });
      if (!minds.ok) {
        const hard = noteMissing(missing, 'migration', minds.error);
        if (hard) return hard;
      } else {
        laws.push(mindMigrations(worldAddress, moment, minds.value));
      }
    }
  }

  if (universe.how.peoples > 0) {
    const peoplesFace = await take('peoples');
    if (!peoplesFace.ok) {
      const hard = noteMissing(missing, 'milestone', peoplesFace.error);
      if (hard) return hard;
    } else {
      const peoples = await peoplesFace.value.of({ address: worldAddress, moment });
      if (!peoples.ok) {
        const hard = noteMissing(missing, 'milestone', peoples.error);
        if (hard) return hard;
      } else {
        laws.push(...peopleHappenings(worldAddress, peoples.value));
      }
    }
  }

  return null;
}

export function openHappenings(take: Take, universe: UniverseAsked): Face<Happenings> {
  let sky: Sky | undefined;
  return {
    async of(asked: PlaceAsked): Promise<Answer<Happenings>> {
      const { address, moment } = asked;
      const missing: MissingLaw[] = [];
      const laws: HappeningLaw[] = [];

      const agesFace = await take('ages');
      if (!agesFace.ok) return agesFace;
      const peopleResult = await changesAt(take, asked, missing);
      if (!peopleResult.ok) return peopleResult;

      if (address === WHOLE_UNIVERSE) {
        const aged = await agesFace.value.of(asked);
        if (!aged.ok) return aged;
        const epochLaw = datedLaw('universe', 'epoch', aged.value.changes);
        if (epochLaw) laws.push(epochLaw);
        return succeeded(wrapCalendar(address, moment, laws, peopleResult.value, missing));
      }

      const parsed = placeParts(address);
      if (!parsed.ok) return failed({ kind: 'nothing-there', address, what: 'place address' });
      const { galaxy, star, body } = parsed.value;
      const galaxyAddress = placeKey({ galaxy });

      if (!star) {
        const aged = await agesFace.value.of({ address: galaxyAddress, moment });
        if (!aged.ok) return aged;
        const dated = datedLaw(galaxyAddress, 'galaxy-age', aged.value.changes);
        if (dated) laws.push(dated);
        const at = catalogueAddress(galaxy), kin = at.ok ? kinOf(sky ??= openCatalogue({ seed: universe.seed, causes: galaxiesOf(universe.how) }), at.value) : undefined;
        if (kin?.ok) laws.push(joinings(kin.value, universe.how));
        else missing.push({ kind: 'joining', what: kin && kin.error.kind === 'address-not-found' ? kin.error.why : 'a catalogue address of the galaxy' });
        const galaxyRecord = aged.value.galaxy?.record;
        if (galaxyRecord) {
          laws.push(...galaxyTransients(galaxyAddress, universe.seed, galaxyRecord.galaxy));
        }
        return succeeded(wrapCalendar(address, moment, laws, peopleResult.value, missing));
      }

      const starAddress = placeKey({ galaxy, star });
      const targetAddress = body ? placeKey({ galaxy, star, body }) : starAddress;
      const aged = await agesFace.value.of({ address: targetAddress, moment });
      if (!aged.ok) return aged;

      const system = aged.value.system?.system;
      if (!system) {
        const dated = datedLaw(targetAddress, 'age', aged.value.changes);
        if (dated) laws.push(dated);
        return succeeded(wrapCalendar(address, moment, laws, peopleResult.value, missing));
      }

      laws.push(novae(starAddress, system), ...lives(starAddress, system.spec), ...systemTransients(starAddress, system));
      const compactFlareLaw = compactFlares(starAddress, system);
      if (compactFlareLaw) laws.push(compactFlareLaw);

      const birthsFace = await take('births');
      if (!birthsFace.ok) {
        const hard = noteMissing(missing, 'formation', birthsFace.error);
        if (hard) return failed(hard);
      } else {
        const birth = await birthsFace.value.of({ address: starAddress, moment });
        if (!birth.ok) {
          const hard = noteMissing(missing, 'formation', birth.error);
          if (hard) return failed(hard);
        } else {
          laws.push(formations(starAddress, () => birth.value.events));
        }
      }

      if (universe.how.peoples > 0) {
        const worksFace = await take('works');
        if (!worksFace.ok) {
          const hard = noteMissing(missing, 'work', worksFace.error);
          if (hard) return failed(hard);
        } else {
          const works = await worksFace.value.of({ address: starAddress, moment });
          if (!works.ok) {
            const hard = noteMissing(missing, 'work', works.error);
            if (hard) return failed(hard);
          } else {
            const workLaw = workHappenings(starAddress, works.value);
            if (workLaw) laws.push(workLaw);
          }
        }
      }

      const systemStars = stars(system);
      const leadStar = body ? bodyOf(system, body) : systemStars[0];
      if (body && !leadStar) return failed({ kind: 'nothing-there', address, what: `body ${body}` });

      if (leadStar && leadStar.kind === 'star') {
        const starBodyAddress = placeKey({ galaxy, star, body: leadStar.id });
        const hard = await addStellarFlares(take, starAddress, starBodyAddress, leadStar, moment, laws, missing);
        if (hard) return failed(hard);
        if (!body) {
          for (const world of system.bodies) {
            if (world.kind === 'star') continue;
            const worldAddress = placeKey({ galaxy, star, body: world.id });
            laws.push(eclipses({ address: worldAddress, system, world }));
            if (hasSolidGround(world)) {
              laws.push(falls({ address: worldAddress, seed: worldSeed(system, world), radiusM: world.radius, massKg: world.mass }));
            }
          }
        }
      } else if (leadStar) {
        const hostStar = systemStars[0];
        if (hostStar) {
          const hard = await addStellarFlares(take, starAddress, placeKey({ galaxy, star, body: hostStar.id }), hostStar, moment, laws, missing);
          if (hard) return failed(hard);
        }
        const hard = await addWorldLaws(take, universe, targetAddress, system, leadStar, moment, laws, missing);
        if (hard) return failed(hard);
      }

      return succeeded(wrapCalendar(address, moment, laws, peopleResult.value, missing));
    },
  };
}
