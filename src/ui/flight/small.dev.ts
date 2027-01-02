import { childFrame, PC_PER_KM, type Frame } from '../../core/physics/frames/coordinates';
import { systemReachM } from '../../engine/simulate/worlds/system/reach';
import { seedOf } from '../../core/random/universe';
import type { BareSession } from '../../session/index';
import type { BareTravel } from '../../session/flight/travel';
import { thingNamed } from '../../session/deep-field/small/ask';
import type { SmallThing } from '../../session/deep-field/small/things';
import { addressOfVisit } from '../../session/inquiry/visit-address';
import type { Plug } from '../../session/plug/contract';
import { outward } from '../../universe/systems/orbits/outward';
import { commonIn } from '../../universe/common';
import { places } from '../../universe/systems/orbits/orbit';
import { movingBody, roundHost } from '../../makers/cosmos/small-bodies/moving';
import type { Moment } from '../../universe/time/clock';
import { add, facing, flight, len, unit, type Flight, type Rows, type Vector3 } from './travel';

const asker: Plug = { id: 'small-flight', name: 'Flight to small things', ticket: 'small-bodies', reads: ['ages', 'small-bodies'] };

export interface Leg { readonly frame: Frame; readonly radiusM: number; atM(moment: Moment): Vector3; readonly from?: (moment: Moment) => Vector3 }

// source: OURS, a frame round a free world wide enough that the eye is in it long before the world shows
const WANDERER_FRAME_M = 1.5e14;

export function legsTo(travel: BareTravel, thing: SmallThing): Leg[] {
  if (thing.kind === 'free world') {
    const frame = childFrame(travel.flightFrames().scene, { id: thing.address, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: thing.atGalaxyUnits, radius: WANDERER_FRAME_M });
    return [{ frame, radiusM: thing.radiusM, atM: () => [0, 0, 0] }];
  }
  const frame = travel.stars.frame!, { system } = thing, flip = outward(system);
  if (thing.kind === 'comet') return [{ frame, radiusM: thing.radiusM, atM: moment => flip(movingBody(system, thing.id, moment).posM) }];
  const about = thing.kind === 'ring piece' ? thing.host : system.belts.find(belt => belt.id === thing.piece.beltId)!.about;
  const hostAt = (moment: Moment) => flip(places(system, moment).get(about)!);
  const { orbit } = thing.piece, round = (moment: Moment) => roundHost(system, about, moment)(orbit, 0).posM;
  const piece: Leg = { frame, radiusM: thing.radiusM, atM: moment => flip(round(moment)) };
  if (thing.kind === 'belt block') return [piece];
  const host = system.bodies.find(body => body.id === thing.host)!;
  return [{ frame, radiusM: Math.max(host.radius, orbit.a), atM: hostAt, from: piece.atM }, piece];
}

export class Approach {
  private u = 0;
  private way?: Flight;
  private leg = 0;

  constructor(private readonly session: BareSession, private readonly travel: BareTravel, private readonly legs: readonly Leg[]) {}

  private begin(): Flight {
    const { session, travel } = this, leg = this.legs[this.leg]!, moment = session.clock.now;
    const target = leg.atM(moment), now = travel.place(leg.frame);
    const eye = add(now.at, target, -1), rows = [0, 3, 6].map(k => [now.rows[k]!, now.rows[k + 1]!, now.rows[k + 2]!]) as Rows;
    const side = unit(leg.from ? add(leg.from(moment), target, -1) : eye);
    const system = travel.stars.system!, whole = travel.berth('');
    const perMetre = whole.ok ? len(whole.value.at) / systemReachM(system) : 1;
    const distance = leg.radiusM * perMetre;
    const down = rows[1], up: Vector3 = [-down[0], -down[1], -down[2]];
    return flight({ at: eye, rows }, { at: [side[0] * distance, side[1] * distance, side[2] * distance], rows: facing([-side[0], -side[1], -side[2]], up) },
      { centre: [0, 0, 0], radius: leg.radiusM });
  }

  advance(dt: number): boolean {
    const leg = this.legs[this.leg]!;
    const way = this.way ??= this.begin();
    this.u = Math.min(1, this.u + dt / way.seconds);
    const { at, rows } = way.at(this.u);
    this.travel.put({ at: add(leg.atM(this.session.clock.now), at), rows: rows.flat() }, leg.frame);
    if (this.u < 1) return false;
    if (this.leg === this.legs.length - 1) return true;
    this.leg++;
    this.way = undefined;
    this.u = 0;
    return false;
  }
}

export async function smallNamed(session: BareSession, words: string) {
  const travel = session.travel, address = addressOfVisit(session);
  if (!travel?.stars.system || !address) return undefined;
  const { take } = await session.faces(), how = commonIn(travel.obs);
  return thingNamed({ address, moment: session.clock.now, seed: seedOf(travel.obs), how, take: take(asker) }, words);
}
