import { succeeded, type Result } from '../../core/result';
import { wayBase } from '../../makers/built/ways/record';
import type { Moment } from '../../universe/time/clock';
import type { StarSystem } from '../../universe/systems/record';
import { planShipWay, shipWayAtMoment, worldLanes, type NoShipWay, type PlannedShipWay } from './lanes';

const DAY_S = 86400;
const told = ({ system: _, pieces, route: __, docking: ___, sceneVector: ____, departMoment, arriveMoment, ...way }: PlannedShipWay) => ({ ...way, departMoment: String(departMoment), arriveMoment: String(arriveMoment), pieces: pieces.map(({ kind, frame, name, t0, t1 }) => ({ kind, frame, name, fromS: t0, toS: t1 })) });
export function shipAsked(system: StarSystem, [from = '', to = '']: readonly string[], now: Moment, at?: Moment): Result<object, NoShipWay> {
  const way = planShipWay(wayBase('ship'), { worldId: from, kind: 'orbit' }, { worldId: to, kind: 'orbit' }, now, system);
  return way.ok ? succeeded({ ...told(way.value), ...at !== undefined && { then: shipWayAtMoment(way.value, at) } }) : way;
}
export const lanesAsked = (system: StarSystem, worlds: readonly string[], now: Moment) =>
  ({ lanes: worldLanes(system, now, wayBase('ship'), worlds.length ? worlds : undefined).map(({ shipWay, ...lane }) => ({ ...lane, days: shipWay.durationS / DAY_S, changeOfSpeedMps: shipWay.totalDvMps })) });
