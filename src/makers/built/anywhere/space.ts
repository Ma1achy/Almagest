import { cos, sin } from '../../../core/math/det';
import { TAU } from '../../../core/math/vec';
import { hillFraction } from '../../../core/physics/orbits/roche';
import { draw } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { gravity, massOf, type Body } from '../../../universe/systems/record';
import { steps, YEAR_S, type Moment } from '../../../universe/time/clock';
import type { Works } from '../space-works/gives';
import { deckSpanM } from './design';
import type { Colony, HabitatBase, Surroundings } from './design';
import { missing, refuse } from './support';

type Station = Works['stations'][number]['record'];

function opens(record: Station, body: string, base: HabitatBase): Moment | undefined {
  const { placement, foundedMoment, abandonedAfterYears, buildDurationYears } = record;
  if (placement.hostBodyId !== body) return;
  if (base.site === 'salvage') {
    if (abandonedAfterYears === undefined || base.requiresDrive && !record.propulsion) return;
    return foundedMoment + steps(abandonedAfterYears * YEAR_S);
  }
  const lane = base.carrier.kind === 'orbit' ? base.carrier.lane : 'free';
  const use = placement.orbitUse;
  const matches = lane === 'star' ? use === 'close-to-star' : lane === 'synchronous' ? use === 'still' :
    use === 'low' || use === 'polar' || use === 'still';
  if (matches) return foundedMoment + steps(buildDurationYears * YEAR_S);
}

export function expeditionAt(works: Works, body: string, base: HabitatBase, ready: Moment): Moment {
  if (base.site !== 'salvage' && base.site !== 'space') return ready;
  const { carrier } = base;
  if (carrier.kind === 'orbit' && carrier.lifts) {
    const dates = works.greatWorks.flatMap(({ record }) =>
      record.hostBodyId === body && record.anchorLongitudeRad !== undefined
        ? [record.foundedMoment + steps(record.buildDurationYears * YEAR_S)] : []);
    dates.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    const connected = dates[carrier.lifts - 1];
    if (connected !== undefined && connected > ready) ready = connected;
  }
  if (carrier.kind !== 'orbit' || carrier.lane === 'debris') return ready;
  let first: Moment | undefined;
  for (const { record } of works.stations) {
    const available = opens(record, body, base);
    if (available !== undefined && (first === undefined || available < first)) first = available;
  }
  return first !== undefined && first > ready ? first : ready;
}

export async function offWorld(take: Take, asked: PlaceAsked, body: Body, works: Works, base: HabitatBase, colony: Colony): Promise<Answer<Surroundings>> {
  const { site, carrier, deck } = base;
  const longitude = TAU * draw(colony.seed, 'enclosure.longitude');
  const direction: [number, number, number] = [cos(longitude), sin(longitude), 0];
  const vacuum = { direction, pressurePa: 0, heatWm2: 0, velocityMS: [0, 0, 0] as [number, number, number] };
  const absent = (what: string): Answer<never> => failed({ kind: 'nothing-there', address: asked.address, what });
  if (site === 'rock' || carrier.kind === 'orbit' && carrier.lane === 'debris') {
    const small = await take('small-bodies');
    if (!small.ok) return small;
    const found = await small.value.of(asked);
    if (!found.ok) return found;
    const belt = found.value.belts.find(row => row.count > 0);
    if (site === 'rock' && !belt) return absent('an asteroid belt');
    const member = site === 'rock' ? found.value.member(belt!.beltId, 0) : found.value.piece(body.id, 0);
    if (!member.ok) return member;
    const { small: { massKg, radiusM, strengthPa }, address } = member.value;
    if (!strengthPa) return missing('strength of the mined body');
    const depthM = deck.heightM + (base.roof?.thicknessM ?? 0);
    if (Math.max(deck.lengthM, deckSpanM(deck, base.skin.wallM), 2 * (deck.radiusM ?? 0)) / 2 + depthM >= radiusM)
      return refuse('excavation', 'Leave room for the roof and mine inside the body.');
    if (!('warmthK' in member.value)) return missing('thermal conditions and collision lifetime of the ring particle');
    return succeeded({ ...vacuum, anchor: address, radiusM, gravityMS2: gravity({ radius: radiusM, mass: massKg }),
      temperatureK: member.value.warmthK, heightM: -depthM, lightWm2: 0,
      ground: { gradeTan: 0, bearingPa: strengthPa, traction: 0, rail: false } });
  }
  const lane = carrier.kind === 'orbit' ? carrier.lane : 'free';
  if (carrier.kind === 'tether') return missing('the rated attachment points of the lift cable');
  const lanes = works.stations.filter(({ record, lifecycle }) => {
    const available = opens(record, body.id, base);
    if (available === undefined || available > asked.moment) return false;
    if (site !== 'salvage') return lifecycle.stage === 'kept';
    if (lifecycle.stage === 'fallen' || lifecycle.stage === 'breaking-up') return false;
    const needed = [deck.lengthM, deckSpanM(deck, base.skin.wallM), deck.heightM].sort((a, b) => a - b);
    const envelope = [...record.boundingBoxM].sort((a, b) => a - b);
    return needed.every((lengthM, i) => lengthM <= envelope[i]!);
  });
  lanes.sort((first, second) => second.lifecycle.decayLifetimeYears - first.lifecycle.decayLifetimeYears);
  const station = lanes[0];
  if (!station) return absent('a surveyed ' + lane + ' lane for this enclosure');
  const { record, lifecycle } = station;
  const axisM = lifecycle.currentOrbitalRadiusM;
  const terminalsRad = works.greatWorks.flatMap(({ record, state }) =>
    record.hostBodyId === body.id && state.status === 'standing' && record.topRadiusM >= axisM &&
    record.anchorLongitudeRad !== undefined ? [record.anchorLongitudeRad] : []);
  const terminal = terminalsRad[0];
  if (carrier.kind === 'orbit' && carrier.lifts && terminal !== undefined) {
    direction[0] = cos(terminal);
    direction[1] = sin(terminal);
  }
  const illumination = body.fed && body.fed.eddington > 0 ? 'accretion' :
    body.compact?.kind === 'white dwarf' ? 'cooling' : undefined;
  // source: Domingos, Winter & Yokoyama 2006, circular prograde test satellite stability inside 0.4895 Hill radii.
  const outerM = body.orbit && body.about ? 0.4895 * body.orbit.a * hillFraction(body.mass / massOf(works.system, body.about), body.orbit.e) : Infinity;
  return succeeded({ ...vacuum, anchor: record.address, radiusM: body.radius, heightM: axisM - body.radius,
    gravityMS2: 0, illumination, temperatureK: record.thermal.sinkTempK,
    lightWm2: record.thermal.starFluxWm2 * (1 - record.thermal.eclipseShare),
    orbit: { terminalsRad, hostMassKg: body.mass, axisM, clearM: body.radius, outerM, dayS: Math.abs(body.day),
      lifetimeS: lifecycle.decayLifetimeYears * YEAR_S } });
}
