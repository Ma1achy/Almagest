import { failed, succeeded, unhandled, type Result } from '../../../../core/result';
import type { Answer, AnswerFault, Take } from '../../../../universe/address/faces';
import { placeParts, WHOLE_UNIVERSE, type PlaceKey } from '../../../../universe/address/place-key';
import type { Common } from '../../../../universe/common';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { bodyOf, worldSeed, type Body, type StarSystem } from '../../../../universe/systems/record';
import { systemAt } from '../../../../universe/births/face';
import { calendarOf } from '../../../../universe/time/calendar';
import { seconds, steps, written, YEAR_S, type Moment } from '../../../../universe/time/clock';
import { formations } from '../births';
import { HappeningCalendar, type CalendarFault } from '../calendar';
import type { Happenings, MissingLaw } from '../gives';
import { falls } from '../ground';
import { compactFlares } from '../laws/flares';
import { systemTransients, transientLightAt } from '../laws/transients';
import { lives } from '../lives';
import { novae } from '../novae';
import type { Area, Happening, HappeningLaw, Span } from '../record';
import { eclipses, tides } from '../sky';

export type HappeningsVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface HappeningsVisit {
  setMoment(moment: Moment): void;
  go(address: string): Promise<Answer<void>>;
}

export interface HappeningsVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string | boolean | undefined>>;
  readonly seed: number;
  readonly how: Common;
  readonly moment: Moment;
  readonly address: string | null;
  readonly system?: StarSystem;
  readonly bodies?: readonly Body[];
  readonly take: Take;
  readonly visit?: HappeningsVisit;
}

const SPANS_S: Readonly<Record<string, number>> = {
  hour: 3600,
  day: 86400,
  year: YEAR_S,
  century: 100 * YEAR_S,
};
const MOST_LISTED = 50;
const DEFAULT_RADIUS_M = 1e6;
const WATCHABLE_KINDS = new Set(['nova', 'supernova', 'kilonova', 'torn-star', 'flare', 'x-ray-burst', 'dwarf-nova']);

const LAW_SOURCES: Readonly<Record<string, string>> = {
  epoch: 'ages face (cosmic epochs)',
  'galaxy-age': 'ages face (galaxy lifecycle)',
  joining: 'the galaxies of its halo, each at the time it has sunk to the middle',
  nova: 'universe/systems/stars/nova (fed white dwarfs)',
  supernova: 'ages & transients (massive star collapse and Type Ia)',
  kilonova: 'transients (Peters gravitational-wave compact mergers)',
  'torn-star': 'transients (tidal disruption events below the Hills mass)',
  'x-ray-burst': 'universe/systems/stars/compact (fed neutron stars)',
  'dwarf-nova': 'universe/systems/stars/feeding (unstable accretion discs)',
  flare: 'magnetism face & compact stars (stellar active regions and magnetars)',
  'geomagnetic-storm': 'magnetism face (coronal mass ejection impacts)',
  formation: 'births face (protoplanetary disc and planet formation)',
  eclipse: 'sky orbits (body conjunctions and occultations)',
  'high tide': 'sky tides (equilibrium tidal pull of moons and suns)',
  fall: 'ground impacts (Brown/Safronov impactor flux)',
  quake: 'crust face (plate-boundary slip seismicity)',
  eruption: 'crust face (volcanic vents and heat flux)',
  storm: 'weather face (active synoptic, tropical, dust, and giant vortices)',
  lightning: 'weather face (convective flash rate)',
  ...Object.fromEntries(['rain', 'drizzle', 'freezing-rain', 'snowfall', 'sleet', 'hail', 'virga', 'shelf-cloud', 'dust-wall', 'whirlwind'].map(k => [k, 'weather face, hour by hour at the place (--lat, --lon)'])),
  ...Object.fromEntries(['rainbow', 'second-bow', 'fog-bow', 'glory', 'corona', 'halo', 'far-halo', 'sun-dogs', 'sun-pillar', 'zenith-arc', 'green-flash', 'mirage', 'night-shining-cloud'].map(k => [k, 'light in drops, ice and air of the weather at the place and the height of the sun'])),
  ...Object.fromEntries(['snow-lying', 'wet-ground', 'flood', 'landslide', 'frost', 'dew', 'settled-dust'].map(k => [k, 'the ground, from the rain, snow, warmth and dust of the thirty days before'])),
  fire: 'lightning on dry plants, spread by the wind of each hour',
  'burn-scar': 'ash and regrowth after a fire',
  aurora: 'magnetism face (the oval about the true magnetic axis), dark and clear hours',
  airglow: 'light the upper air gives back at night',
  'storm-surge': 'waters face (wind-driven coastal surge)',
  'river-flood': 'waters face (runoff flood stage)',
  drought: 'waters face (low-water deficit)',
  migration: 'minds face (moving animal groups)',
  milestone: 'peoples face (civilisation milestones and decline)',
  shock: 'peoples face (plague, famine, war-decline, recovery)',
  work: 'works face (orbital station and megastructure construction)',
  change: 'changes face (saved user edits and prevented events)',
};

function calendarFaultToVerb(address: string, error: CalendarFault): HappeningsVerbFault {
  switch (error.kind) {
    case 'ends before it begins': return { kind: 'outside-law', law: 'happenings', says: 'The span ends before it begins' };
    case 'nobody makes these': return { kind: 'usage', say: `Nobody makes ${error.named} here yet` };
    case 'none found': return { kind: 'nothing-there', address, what: `${error.named} happening` };
    default: return unhandled(error);
  }
}

function fallbackSystemHappenings(system: StarSystem, moment: Moment): Happenings {
  const address = `system:${system.spec.seed}`;
  const laws: HappeningLaw[] = [
    novae(address, system),
    ...lives(address, system.spec),
    ...systemTransients(address, system),
  ];
  const past = systemAt(system.spec, 0n);
  if (past.ok) laws.push(formations(address, () => past.value.events));
  const magFlare = compactFlares(address, system);
  if (magFlare) laws.push(magFlare);
  for (const body of system.bodies) {
    if (body.kind === 'star') continue;
    const bodyAddr = `${address}/${body.id}`;
    laws.push(eclipses({ address: bodyAddr, system, world: body }));
    if (body.make === 'sea') laws.push(tides({ address: bodyAddr, system, world: body }));
    if (body.make === 'rock' || body.make === 'sea' || body.make === 'ice') {
      laws.push(falls({ address: bodyAddr, seed: worldSeed(system, body), radiusM: body.radius, massKg: body.mass }));
    }
  }
  const missing: MissingLaw[] = [
    { kind: 'storm', what: 'give a place address to open weather, waters, crust, and magnetism faces' },
  ];
  const calendar = new HappeningCalendar(laws);
  const kinds = [...new Set(calendar.kinds)];
  return {
    address,
    moment,
    kinds,
    missing,
    between(span: Span, kind?: string) {
      const told = calendar.between(span, { kind });
      return told.ok ? told : failed({ kind: 'outside-law', law: 'happenings', says: told.error.kind });
    },
    next(after, wanted): Answer<Happening> {
      const found = calendar.next(after, wanted);
      if (found.ok) return found;
      const err = calendarFaultToVerb(address, found.error);
      return failed(err.kind === 'usage' ? { kind: 'part-not-in-yet', what: err.say } : err);
    },
    last(before, wanted): Answer<Happening> {
      const found = calendar.last(before, wanted);
      if (found.ok) return found;
      const err = calendarFaultToVerb(address, found.error);
      return failed(err.kind === 'usage' ? { kind: 'part-not-in-yet', what: err.say } : err);
    },
  };
}

function formatHappening(happening: Happening, now: Moment) {
  return {
    ...happening,
    start: written(happening.start),
    peak: written(happening.peak),
    end: written(happening.end),
    inS: seconds(happening.start - now),
    durationS: seconds(happening.end - happening.start),
  };
}

function visitAddressFor(targetAddress: PlaceKey, happening: Happening): string {
  const beforeBar = happening.id.split('|')[0]!;
  const segments = beforeBar.split('>');
  if (segments.length >= 3) {
    const body = segments[2]!.split('/')[0]!;
    const candidate = `${segments[0]}>${segments[1]}>${body}`;
    if (placeParts(candidate).ok) return candidate;
  }
  if (segments.length >= 2) {
    const starTokens = segments[1]!.split('/');
    if (starTokens.length >= 5) {
      const candidate = `${segments[0]}>${starTokens.slice(0, 5).join('/')}`;
      if (placeParts(candidate).ok) return candidate;
    }
  }
  return targetAddress;
}

export async function happeningsVerb(ask: HappeningsVerbAsk): Promise<Result<object, HappeningsVerbFault>> {
  const [question = 'now', second] = ask.args;
  const rawAddress = typeof ask.flags.address === 'string' ? ask.flags.address : undefined;
  const kindFlag = typeof ask.flags.kind === 'string' ? ask.flags.kind : undefined;
  const atFlag = typeof ask.flags.at === 'string' ? Number(ask.flags.at) : undefined;
  if (atFlag !== undefined && !Number.isFinite(atFlag)) {
    return failed({ kind: 'usage', say: 'Give --at as a finite number of seconds on the engine clock' });
  }
  const date = atFlag !== undefined ? steps(atFlag) : ask.moment;
  const distanceFlag = typeof ask.flags.distance === 'string' ? Number(ask.flags.distance) : DEFAULT_RADIUS_M;
  if (!(distanceFlag > 0 && Number.isFinite(distanceFlag))) {
    return failed({ kind: 'usage', say: 'Give --distance as a positive radius in metres' });
  }
  const lat = Number(ask.flags.lat ?? 0), lon = Number(ask.flags.lon ?? 0);
  if (!(Math.abs(lat) <= 90 && Number.isFinite(lon))) return failed({ kind: 'usage', say: 'Give --lat from -90 to 90 and --lon as degrees' });
  const here = Boolean(ask.flags.here) || ask.flags.lat !== undefined || ask.flags.lon !== undefined;
  const up = Math.PI / 180, middle: Vector3 = [Math.cos(lat * up) * Math.cos(lon * up), Math.cos(lat * up) * Math.sin(lon * up), Math.sin(lat * up)];
  const area: Area | undefined = here ? { middle, radiusM: distanceFlag } : undefined;

  const chosenAddress = rawAddress === 'universe' ? WHOLE_UNIVERSE : (rawAddress ?? ask.address);
  let calendar: Happenings;
  if (chosenAddress !== null) {
    const face = await ask.take('happenings');
    if (!face.ok) return face;
    const opened = await face.value.of({ address: chosenAddress, moment: date });
    if (!opened.ok) return opened;
    calendar = opened.value;
  } else if (ask.system) {
    calendar = fallbackSystemHappenings(ask.system, date);
  } else {
    return failed({ kind: 'usage', say: 'Visit a star first with go star, or give --address' });
  }

  let dayS: number | null = null;
  if (ask.system && chosenAddress) {
    const parsed = placeParts(chosenAddress);
    if (parsed.ok && parsed.value.body && bodyOf(ask.system, parsed.value.body)) {
      dayS = calendarOf(ask.system, parsed.value.body)?.from.day ?? null;
    }
  } else if (ask.system) {
    const firstWorld = ask.system.bodies.find(b => b.kind !== 'star');
    if (firstWorld) dayS = calendarOf(ask.system, firstWorld.id)?.from.day ?? null;
  }

  const envelope = (payload: object) => succeeded({
    address: calendar.address,
    now: written(date),
    dateS: seconds(date),
    dayS,
    ...payload,
    missing: calendar.missing,
    notIn: calendar.missing.map(m => `${m.kind}: ${m.what}`),
  });

  switch (question) {
    case 'kinds':
      return envelope({ kinds: calendar.kinds });

    case 'why': {
      const wantedKind = second ?? kindFlag;
      const listed = wantedKind ? calendar.kinds.filter(k => k === wantedKind) : calendar.kinds;
      return envelope({
        laws: listed.map(kind => ({ kind, source: LAW_SOURCES[kind] ?? 'happenings calendar law' })),
        unavailable: calendar.missing,
      });
    }

    case 'now': {
      const told = calendar.between({ from: date, to: date + 1n, ...(area && { area }) }, kindFlag);
      if (!told.ok) return told;
      return envelope({
        many: told.value.happenings.length,
        happenings: told.value.happenings.slice(0, MOST_LISTED).map(h => formatHappening(h, date)),
        tooMany: told.value.tooMany,
      });
    }

    case 'span': {
      const word = second ?? 'day';
      const lengthS = SPANS_S[word] ?? Number(word);
      if (!(lengthS > 0 && Number.isFinite(lengthS))) {
        return failed({ kind: 'usage', say: 'Give hour, day, year, century or a positive number of seconds' });
      }
      const from = date;
      const to = date + steps(lengthS);
      const told = calendar.between({ from, to, ...(area && { area }) }, kindFlag);
      if (!told.ok) return told;
      return envelope({
        spanS: lengthS,
        fromTicks: written(from),
        toTicks: written(to),
        many: told.value.happenings.length,
        happenings: told.value.happenings.slice(0, MOST_LISTED).map(h => formatHappening(h, date)),
        tooMany: told.value.tooMany,
      });
    }

    case 'next':
    case 'last': {
      const kind = second ?? kindFlag;
      const found = calendar[question](date, { ...(kind && { kind }), ...(area && { area }) });
      if (!found.ok) return found;
      return envelope(formatHappening(found.value, date));
    }

    case 'watch': {
      const kind = second ?? kindFlag;
      const active = calendar.between({ from: date, to: date + 1n, ...(area && { area }) }, kind);
      let target: Happening | undefined;
      if (active.ok) {
        target = active.value.happenings.find(h => kind ? h.kind === kind : WATCHABLE_KINDS.has(h.kind)) ?? active.value.happenings[0];
      }
      if (!target) {
        const nextKind = kind ?? calendar.kinds.find(k => WATCHABLE_KINDS.has(k));
        const upcoming = calendar.next(date, { ...(nextKind && { kind: nextKind }), ...(area && { area }) });
        if (!upcoming.ok) return upcoming;
        target = upcoming.value;
      }
      const light = transientLightAt(target, date);
      return envelope({
        happening: formatHappening(target, date),
        watch: light,
      });
    }

    case 'visit': {
      const kind = second ?? kindFlag;
      const active = calendar.between({ from: date, to: date + 1n, ...(area && { area }) }, kind);
      let target: Happening | undefined = active.ok ? active.value.happenings[0] : undefined;
      if (!target) {
        const next = calendar.next(date, { ...(kind && { kind }), ...(area && { area }) });
        if (!next.ok) return next;
        target = next.value;
      }
      const goAddress = visitAddressFor(calendar.address, target);
      let visited = false;
      if (ask.visit) {
        ask.visit.setMoment(target.peak);
        if (goAddress && placeParts(goAddress).ok) {
          const moved = await ask.visit.go(goAddress);
          if (!moved.ok) return moved;
        }
        visited = true;
      }
      return envelope({
        visited,
        targetAddress: goAddress,
        happening: formatHappening(target, target.peak),
        watch: transientLightAt(target, target.peak),
        ...(visited ? {} : { note: 'No live visit handle in this call; open a visit to move the camera and clock.' }),
      });
    }

    default:
      return failed({ kind: 'usage', say: 'Use happenings now, span, next, last, kinds, why, watch or visit' });
  }
}
