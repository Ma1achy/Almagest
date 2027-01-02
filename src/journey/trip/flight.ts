import { add, ease, facing, len, scale, sub, unit } from '../../core/math/vec';
import { parsecM } from '../../core/physics/constants';
import { convert, convertVector, positionAt, separationPc, type Frame, type FramePosition, type Vec3 } from '../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../core/result';
import { cameraPlace, cameraRotationMatrix } from '../../engine/render/camera/flight/state';
import { systemAnchor } from '../../session/star-systems/placement';
import type { Visit } from '../../session/plug/contract';
import type { Answer } from '../../universe/address/faces';
import { read, steps, written, type Moment } from '../../universe/time/clock';
import type { AddressedJourney, JourneyFix, Journeys } from '../ship/gives';
import { canRide, rideJourney, type JourneyVisit } from '../ship/playback';
import { arc, between, type Point } from '../telling/flight-path';
import type { LegKind } from './leg';
import type { Trip } from './plan';
import { tripAt } from './sample';

// source: how long each part is watched, a choice of presentation in seconds
export const WATCHED_S: Readonly<Record<LegKind, number>> = { walk: 30, launch: 30, transfer: 45, escape: 20, cruise: 45, capture: 30, orbit: 15 };
// source: the same choice, the flight from where the visitor stands to the start, and the time a turn of the head takes on each side of a joint
export const APPROACH_S = 6, TURN_S = 2;

export const watchedS = (trip: Trip) => trip.legs.reduce((sum, leg) => sum + WATCHED_S[leg.kind], 0);

export interface Pose {
  readonly leg: number;
  readonly tS: number;
  readonly moment: Moment;
  readonly star: 0 | 1;
  readonly positionM: Vec3;
  readonly look: Vec3;
  readonly up: Vec3;
}

export function poseAt(trip: Trip, watchS: number): Pose {
  let index = 0, beganS = 0;
  while (index < trip.legs.length - 1 && watchS >= beganS + WATCHED_S[trip.legs[index]!.kind]) beganS += WATCHED_S[trip.legs[index++]!.kind];
  const leg = trip.legs[index]!, wideS = WATCHED_S[leg.kind];
  const inS = Math.min(wideS, Math.max(0, watchS - beganS)), tS = leg.durationS * ease(inS / wideS), here = leg.at(tS);
  let { ahead: look, up } = here, positionM = here.positionM;
  const next = trip.legs[index + 1], before = trip.legs[index - 1];
  if (next && inS > wideS - TURN_S) {
    const share = ease((inS - wideS + TURN_S) / TURN_S), end = leg.at(leg.durationS), then = next.at(0);
    const gapM = sub(then.star === end.star ? then.positionM : add(then.positionM, scale(trip.apartM, then.star - end.star)), end.positionM);
    positionM = add(positionM, gapM, share);
    look = arc(look, then.ahead, share / 2);
    up = arc(up, then.up, share / 2);
  }
  if (before && inS < TURN_S) {
    const share = (1 + ease(inS / TURN_S)) / 2, then = before.at(before.durationS);
    look = arc(then.ahead, look, share);
    up = arc(then.up, up, share);
  }
  const moment = trip.order.departMoment + steps(leg.startS + tS);
  return { leg: index, tS, moment, star: here.star, positionM, look: unit(look), up: unit(up) };
}

function framesOfVisit(visit: Visit, trip: Trip): Answer<{ readonly visit: JourneyVisit; readonly at?: FramePosition }> {
  const camera = visit.camera(), at = camera.mode === 'fly' ? camera.place?.at : undefined;
  if (canRide(visit)) return succeeded({ visit, ...at && { at } });
  let scene: Frame | null = at?.frame ?? null;
  while (scene && scene.kind !== 'galaxy') scene = scene.parent;
  if (!scene) return failed({ kind: 'part-not-in-yet', what: 'the frames of the visit: go to a star before flying a route' });
  const galaxy = scene;
  return succeeded({
    ...at && { at },
    visit: { ...visit, flightFramesAt: async (asked): Promise<Answer<{ readonly reference: Frame; readonly scene: Frame }>> => {
      const star = trip.stars.find(star => star.address === asked.address);
      if (!star) return failed({ kind: 'nothing-there', address: asked.address, what: 'a star of this route' });
      const offset = star.atPc.map(x => x / galaxy.unitPc) as Vec3;
      return succeeded({ reference: systemAnchor(galaxy, offset, star.address), scene: galaxy });
    } },
  });
}

async function placeOf(visit: JourneyVisit, trip: Trip, pose: Pose): Promise<Answer<{ readonly fix: JourneyFix; readonly point: Point; readonly up: Vec3; readonly scene: Frame }>> {
  const address = trip.stars[pose.star].address, frames = await visit.flightFramesAt({ address, moment: pose.moment });
  if (!frames.ok) return frames;
  const fix = tripAt(trip, pose.moment);
  if (!fix.ok) return fix;
  const { reference, scene } = frames.value;
  const eye = positionAt(reference, scale(pose.positionM, 1 / (reference.unitPc * parsecM)));
  const towards = (v: Vec3) => unit(convertVector(v, reference, scene));
  const moment = written(pose.moment);
  return succeeded({
    scene, up: towards(pose.up),
    // source: things stand an eye's height, two metres, from the eye at either end of the approach
    point: { eye, back: towards(scale(pose.look, -1)), nearPc: 2 / parsecM },
    fix: { address, moment, positionM: pose.positionM, velocityMps: fix.value.velocityMps, heading: pose.look, look: pose.look, up: pose.up,
      outsideS: fix.value.outsideS, aboardS: fix.value.aboardS, piece: fix.value.kind },
  });
}

function ridden(fix: JourneyFix, moment: Moment): [Journeys, AddressedJourney] {
  const later = async (): Promise<Answer<never>> => failed({ kind: 'part-not-in-yet', what: 'planning from a shown pose' });
  const place = { world: '', address: fix.address, how: 'point' } as const, q = facing(fix.look, fix.up);
  return [
    { now: [], plan: later, transfer: later, at: () => succeeded(fix), arc: (): Answer<never> => failed({ kind: 'part-not-in-yet', what: 'the arc of a shown pose' }), arcM: () => [fix.positionM] },
    { version: 1, system: fix.address, reference: fix.address, start: written(moment), worlds: 'true', kind: fix.piece, from: place, to: place, dv: 0, budget: null,
      pieces: [], events: [], pace: { step: 1, rates: [1, 1, 1, 1] }, gaze: { step: 1, at: [q, q, q, q], lens: [1, 1, 1, 1] } },
  ];
}

export interface Shown { readonly fix: JourneyFix; readonly watchS: number; readonly ofS: number }

export function flight(visit: Visit, trip: Trip) {
  let from: { readonly point: Point; readonly up: Vec3 } | undefined;
  return async function show(watchS: number): Promise<Answer<Shown>> {
    const found = framesOfVisit(visit, trip);
    if (!found.ok) return found;
    const riding = found.value.visit;
    const pose = poseAt(trip, watchS), target = await placeOf(riding, trip, pose);
    if (!target.ok) return target;
    const ofS = watchedS(trip);
    let shown = target.value.fix;
    if (watchS < 0) {
      if (!from) {
        const camera = riding.camera(), rows = cameraRotationMatrix(camera);
        const eye = cameraPlace(camera, { scene: target.value.scene, known: [], solid: [] });
        from = { point: { eye, back: [rows[6]!, rows[7]!, rows[8]!], nearPc: target.value.point.nearPc }, up: [-rows[3]!, -rows[4]!, -rows[5]!] };
      }
      const share = ease(Math.max(0, 1 + watchS / APPROACH_S));
      const distancePc = len(separationPc(from.point.eye, target.value.point.eye));
      const now = distancePc > 0 ? between(from.point, target.value.point, share) : target.value.point;
      const address = trip.stars[pose.star].address, frames = await riding.flightFramesAt({ address, moment: pose.moment });
      if (!frames.ok) return frames;
      const { reference, scene } = frames.value;
      const offset = convert(now.eye, reference).offset;
      const direction = (v: Vec3) => unit(convertVector(v, scene, reference));
      shown = { ...shown, positionM: scale(offset, reference.unitPc * parsecM), look: direction(scale(now.back, -1)), up: direction(arc(from.up, target.value.up, share)) };
    }
    const when = read(shown.moment);
    if (!when.ok) return failed({ kind: 'outside-law', law: 'journey clock', says: when.error.message });
    const flown = await rideJourney(...ridden(shown, when.value), when.value, riding);
    return flown.ok ? succeeded({ fix: flown.value, watchS, ofS }) : flown;
  };
}
