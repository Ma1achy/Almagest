import type { Vector3 } from '../../../core/physics/light/sunlight';
import { failed, succeeded, type Result } from '../../../core/result';
import { surfaceOf } from '../../../session/star-systems/scene';
import { held } from '../../../makers/land/planet-sites/living/ground/relief';
import { quakeMapOf, volcanoesOf } from '../../../kinds/land/planet/living/ground/unrest';
import { formations } from '../../../makers/shared/happenings/births';
import { HappeningCalendar, type CalendarFault } from '../../../makers/shared/happenings/calendar';
import { eruptions, falls, quakes } from '../../../makers/shared/happenings/ground';
import { joinings, lives } from '../../../makers/shared/happenings/lives';
import { novae } from '../../../makers/shared/happenings/novae';
import type { Area, Happening, HappeningLaw } from '../../../makers/shared/happenings/record';
import { eclipses, tides } from '../../../makers/shared/happenings/sky';
import { galaxyAt } from '../../../session/ages/verb';
import type { BareSession } from '../../../session/index';
import type { BareTravel } from '../../../session/flight/travel';
import { hasGround } from '../../../session/star-systems/surface';
import { USUAL_UNIVERSE } from '../../../core/random/universe';
import { systemAt } from '../../../universe/births/face';
import { calendarOf } from '../../../universe/time/calendar';
import { seconds, steps, written, YEAR_S, type Moment } from '../../../universe/time/clock';
import { commonIn } from '../../../universe/common';
import { stars, worldSeed } from '../../../universe/systems/record';

const SPANS: Readonly<Record<string, number>> = { hour: 3600, day: 86400, year: YEAR_S }, MOST_LISTED = 50, NEAR_M = 1e6;
const NOT_IN = ['fronts, storms and lightning (the weather makes them)', 'flares', 'what other stars of the galaxy do', 'what animals and peoples do', 'changes by people'];

function lawsAt(travel: BareTravel): { address: string; laws: HappeningLaw[]; missing: string[]; onGround?: Vector3 } {
  const system = travel.stars.system!, scene = travel.stars.scene!, own = system.bodies.find(b => b.id === travel.target) ?? stars(system)[0]!, address = scene.frame.id, missing: string[] = [];
  const laws: HappeningLaw[] = [novae(address, system), ...lives(address, system.spec)];
  const past = systemAt(system.spec, 0n);
  if (past.ok) laws.push(formations(address, () => past.value.events));
  else missing.push('how it came to be: ' + past.error.say);
  if (own.kind === 'star') return { address, laws, missing };
  const world = { address: `${address}/${own.id}`, system, world: own }, ground = travel.ground(own.id);
  laws.push(eclipses(world));
  if (own.make === 'sea') laws.push(tides(world));
  if (hasGround(system, own)) {
    const plain = { address: world.address, seed: worldSeed(system, own), radiusM: own.radius }, { planet } = surfaceOf(system, own, travel.clock.now), globe = planet && held(planet, own.radius);
    laws.push(falls({ ...plain, massKg: own.mass }));
    if (globe?.crust && planet?.tectonics) laws.push(quakes(plain, quakeMapOf(globe.crust)), eruptions({ ...plain, heatWm2: planet.tectonics.heat, volcanoes: volcanoesOf(globe.crust) }));
    else missing.push(planet?.tectonics ? 'quakes and eruptions: the map of its crust is not made yet' : 'quakes and eruptions: no crust is made for this kind of world yet');
  }
  const at = ground && travel.place(ground).at, l = at ? Math.hypot(...at) : 0;
  return { address: world.address, laws, missing, ...at && { onGround: at.map(x => x / l) as Vector3 } };
}

const saysOf = (error: CalendarFault): string => {
  switch (error.kind) {
    case 'ends before it begins': return 'The span ends before it begins';
    case 'nobody makes these': return `Nobody makes ${error.named} here yet`;
    case 'none found': return `No ${error.named} found as far as ${(seconds(error.until) / YEAR_S).toPrecision(4)} years from the clock's zero`;
  }
};
export interface HappeningsFault { readonly kind: 'nowhere' | CalendarFault['kind'] | 'unknown question'; readonly says: string }

export function happeningsAsked(session: BareSession, [question = 'now', what]: readonly string[], here = false): Result<object, HappeningsFault> {
  const { travel } = session, now = session.clock.now;
  if (!travel?.stars.system || !travel.stars.scene) return failed({ kind: 'nowhere', says: 'Visit a star first with go star' });
  const { address, laws, missing, onGround } = lawsAt(travel), how = commonIn(travel.obs);
  const galaxy = galaxyAt(travel.obs.universeSeed ?? USUAL_UNIVERSE, session.address, how);
  if (galaxy) laws.push(joinings(galaxy, how));
  const calendar = new HappeningCalendar(laws), days = travel.target ? calendarOf(travel.stars.system, travel.target) : null;
  const area: Area | undefined = here && onGround ? { middle: onGround, radiusM: NEAR_M } : undefined;
  const plain = (h: Happening) => ({ ...h, start: written(h.start), peak: written(h.peak), end: written(h.end), inS: seconds(h.start - now) });
  const told = (value: object) => succeeded({ address, now: written(now), dayS: days?.from.day ?? null, ...value, missing, notIn: NOT_IN });
  const refused = (error: CalendarFault): Result<never, HappeningsFault> => failed({ kind: error.kind, says: saysOf(error) });
  const list = (from: Moment, to: Moment) => {
    const found = calendar.between({ from, to }, { area });
    return found.ok ? told({ many: found.value.happenings.length, happenings: found.value.happenings.slice(0, MOST_LISTED).map(plain), tooMany: found.value.tooMany }) : refused(found.error);
  };
  if (question === 'kinds') return told({ kinds: calendar.kinds });
  if (question === 'now') return list(now, now + 1n);
  if (question === 'span') {
    const lengthS = SPANS[what ?? 'day'] ?? Number(what);
    return lengthS > 0 && Number.isFinite(lengthS) ? list(now, now + steps(lengthS)) : failed({ kind: 'unknown question', says: 'Give hour, day, year or a number of seconds' });
  }
  if (question === 'next' || question === 'last') {
    const found = calendar[question](now, { kind: what, area });
    return found.ok ? told(plain(found.value)) : refused(found.error);
  }
  return failed({ kind: 'unknown question', says: 'Use happenings now, span, next, last or kinds' });
}
