import { len, rotate, sub, unit } from '../../../core/math/vec';
import type { StarSystem } from '../../../universe/systems/record';
import { steps, type Moment } from '../../../universe/time/clock';
import { outward } from '../../../universe/systems/orbits/outward';
import { aboardAt } from '../../ship/clock';
import { gazeAt, paceAt, span, watch, watchAt, type AnyPiece } from '../../ship/record';
import { made } from '../../ship/ride';
import { events } from '../../telling/events';
import { rootOf } from '../../worlds/bodies';
import { shipWayAtMoment, type PlannedShipWay } from '../../ways/lanes';
import { WATCHED_S, type Leg, type LegKind, type TripBurn } from '../leg';

export function wayLeg(kind: LegKind, says: string, record: StarSystem, way: PlannedShipWay, departMoment: Moment, towards?: string): Leg {
  const sys = way.system, root = rootOf(sys), flip = outward(record);
  const pieces = way.pieces as readonly AnyPiece[], [t0] = span(way);
  const aboard = aboardAt(pieces, t0 + way.durationS, { system: sys, root });
  const burns: TripBurn[] = [];
  let burnt = 0;
  for (const piece of pieces) if (piece.kind === 'burn') {
    burnt += piece.dv;
    burns.push({ atS: piece.t0 - t0, durationS: piece.t1 - piece.t0, dvMps: piece.dv, what: piece.name ?? 'Burn' });
  }
  const rest = way.totalDvMps - burnt, powered = way.pieces.filter(piece => piece.kind === 'ground' || piece.kind === 'meet');
  if (rest > 1 && powered.length) burns.push({ atS: powered[0]!.t0 - t0, durationS: powered.at(-1)!.t1 - powered[0]!.t0, dvMps: rest, what: powered[0]!.name ?? 'Powered flight' });
  // source: OURS, a flight between worlds is watched by the journeys' own pace and gaze: slowly where a world goes by, looking back at the one left and then ahead to the next
  const seen = towards === undefined ? undefined : made(sys, record, departMoment, [...pieces], says, WATCHED_S[kind], { world: way.pieces[0]!.frame, how: 'orbit' }, { world: towards, how: 'orbit' }, way.totalDvMps);
  return {
    ...seen && { watchedAt: (share: number) => paceAt(seen, share * watch(seen)).t - t0 },
    kind, says, startS: 0, durationS: way.durationS, aboardS: aboard.ok ? aboard.value : way.durationS,
    burns: burns.sort((a, b) => a.atS - b.atS),
    passes: events(sys, [...pieces]).map(event => ({ atS: event.t - t0, what: event.says })),
    at(tS) {
      const now = shipWayAtMoment(way, departMoment + steps(Math.min(way.durationS, Math.max(0, tS))));
      const positionM = now.systemPositionM;
      const centre = flip(sys.from(root, now.frameWorldId, steps(t0) + steps(tS)).r), away = sub(positionM, centre);
      const up = len(away) ? unit(away) : flip([0, 0, 1]);
      if (seen) {
        const { q } = gazeAt(seen.gaze, watchAt(seen, t0 + tS));
        return { star: 0, positionM, ahead: flip(rotate(q, [0, 0, -1])), up: flip(rotate(q, [0, 1, 0])) };
      }
      return { star: 0, positionM, ahead: len(now.velocityInFrameMps) ? unit(flip(now.velocityInFrameMps)) : up, up };
    },
  };
}

