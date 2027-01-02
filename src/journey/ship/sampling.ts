import { add, len, rotate, unit } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { State } from '../../core/physics/orbits/conic';
import { failed, succeeded, type Result } from '../../core/result';
import type { Seconds } from '../../core/units';
import type { Answer, AnswerFault } from '../../universe/address/faces';
import type { PlaceKey } from '../../universe/address/place-key';
import { read, seconds, steps, written, type Moment } from '../../universe/time/clock';
import type { System } from '../worlds/system';
import { aboardAt } from './clock';
import type { AddressedJourney, JourneyFix } from './gives';
import { thrustAt, warpAt } from './powered';
import { alongAtMoment, gazeAt, pieceAt, span, watchAt, type AnyPiece, type Journey } from './record';

export interface LocalFlight {
  readonly address: PlaceKey;
  readonly system: System;
  readonly root: string;
  readonly sceneVector: (vector: Readonly<Vec3>) => Vec3;
}

type NotReady = Extract<AnswerFault, { kind: 'part-not-in-yet' }>;
const unready = (what: string): Result<never, NotReady> => failed({ kind: 'part-not-in-yet', what });

interface Sample extends State { readonly piece: AnyPiece; readonly elapsed: Moment; readonly start: Moment; readonly tS: Seconds }

function sample(journey: Journey, when: Moment, local?: LocalFlight): Answer<Sample> {
  const start = read(journey.start);
  if (!start.ok) return failed({ kind: 'outside-law', law: 'journey clock', says: start.error.message });
  if (!journey.pieces.length) return failed({ kind: 'outside-law', law: 'journey record', says: 'The record has no flight pieces' });
  const [t0, t1] = span(journey);
  const first = steps(t0), last = steps(t1), asked = when - start.value;
  const elapsed = asked < first ? first : asked > last ? last : asked;
  const piece = pieceAt(journey, elapsed), tS = seconds(elapsed);
  const durationS = seconds(elapsed - steps(piece.t0));
  const powered = piece.kind === 'thrust' ? thrustAt(piece, durationS) : piece.kind === 'warp' ? warpAt(piece, durationS) : undefined;
  if (powered) return succeeded({ r: powered.r, v: powered.v, piece, elapsed, tS, start: start.value });
  if (!local) return unready('the journey’s system at departure');
  if ('reference' in journey && journey.reference !== local.address) return unready('the journey’s system ' + String(journey.reference));
  const { system, root, sceneVector } = local;
  if (system.start !== start.value) return unready('the journey face at its departure date');
  if (!system.worlds.has(piece.frame)) return unready('the journey’s body frame ' + piece.frame);
  const basis = system.from(root, piece.frame, elapsed), body = alongAtMoment(piece, elapsed, system);
  return succeeded({ r: sceneVector(add(basis.r, body.r)), v: sceneVector(add(basis.v, body.v)), piece, elapsed, tS, start: start.value });
}

export function journeyAt(journey: AddressedJourney, when: Moment, local?: LocalFlight): Answer<JourneyFix> {
  const fix = sample(journey, when, local);
  if (!fix.ok) return fix;
  const { r, v, piece, elapsed, tS, start } = fix.value;
  const aboard = aboardAt(journey.pieces, tS, local);
  if (!aboard.ok) return aboard;
  const { q } = gazeAt(journey.gaze, watchAt(journey, tS));
  const forward = rotate(q, [0, 0, -1]), vertical = rotate(q, [0, 1, 0]);
  const scene = piece.kind === 'warp' || piece.kind === 'thrust' ? undefined : local?.sceneVector;
  const look = scene ? scene(forward) : forward, up = scene ? scene(vertical) : vertical;
  const heading = len(v) ? unit(v) : look;
  return succeeded({ address: journey.reference, moment: written(start + elapsed), positionM: r, velocityMps: v, heading, look, up,
    outsideS: seconds(elapsed - steps(journey.pieces[0]!.t0)), aboardS: aboard.value, piece: piece.kind });
}

export function journeyArc(journey: Journey, from: Moment, to: Moment, most: number, local?: LocalFlight): Answer<readonly Vec3[]> {
  if (!Number.isSafeInteger(most) || most < 0) return failed({ kind: 'outside-law', law: 'journey chart', says: 'Choose a whole number of points' });
  const points: Vec3[] = [];
  const count = from === to ? Math.min(1, most) : most;
  const intervals = BigInt(Math.max(1, count - 1));
  for (let i = 0; i < count; i++) {
    const fix = sample(journey, from + (to - from) * BigInt(i) / intervals, local);
    if (!fix.ok) return fix;
    points.push(fix.value.r);
  }
  return succeeded(points);
}
