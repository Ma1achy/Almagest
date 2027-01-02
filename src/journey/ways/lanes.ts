import { orbitalPeriodS } from '../../core/physics/orbits/period';
import { atan2 } from '../../core/math/det';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../core/result';
import { moment, seconds, steps, type Moment } from '../../universe/time/clock';
import type { StarSystem } from '../../universe/systems/record';
import type { WayGroundSource } from '../../makers/built/ways/ground-sample';
import type { WayBodyRecord } from '../../makers/built/ways/record';
import { obstacles } from '../route/clear';
import { atTime, axes, circle, period, type Elements } from '../../core/physics/orbits/conic';
import { above, burnTime, land, pieces as routePieces, rise, type Ship } from '../ship/fly';
import { alongAtMoment, pieceAt, seenFrom, span, type AnyPiece, type Coast, type Piece } from '../ship/record';
import type { System } from '../worlds/system';
import { arrivalOrbit, choose, MANNERS, orbitNear, type Chosen } from '../route/choice';
import { raise, type Kick, type Route } from '../route/transfer';
import { add, cross, dot, len, sub, TAU, unit, type Vector3 } from '../../core/math/vec';
import { rootOf, systemOf } from '../worlds/bodies';
import { planApproachAndDock, type DockingPlan, type DockingTarget } from './docking';
import { chooseLandingSites, type LandingSite } from './landing-sites';
import { outward } from '../../universe/systems/orbits/outward';

export interface ShipEndpoint {
  worldId: string;
  kind: 'orbit' | 'ground' | 'station';
  altitudeM?: number;
  path?: Elements;
  latRad?: number;
  lonRad?: number;
  heightM?: number;
  nearDir?: Vec3;
  station?: DockingTarget;
}

export interface PlannedShipWay {
  readonly whoId: string;
  readonly departMoment: Moment;
  readonly arriveMoment: Moment;
  readonly totalDvMps: number;
  readonly durationS: number;
  readonly pieces: readonly Piece[];
  readonly system: System;
  readonly sceneVector?: (vector: Vector3) => Vector3;
  readonly route: Route | null;
  readonly launchSite?: LandingSite;
  readonly landingSite?: LandingSite;
  readonly docking?: DockingPlan;
  readonly why: string;
}
export type NoShipWay = { readonly kind: 'no-ship-way'; readonly why: string };
const none = (why: string): Result<never, NoShipWay> => failed({ kind: 'no-ship-way', why });

export interface ShipStateAtMoment {
  frameWorldId: string;
  positionInFrameM: Vector3;
  velocityInFrameMps: Vector3;
  systemPositionM: Vector3;
  speedMps: number;
  pieceKind: string;
  pieceName: string;
  progress01: number;
}

export interface WorldShippingLane {
  id: string;
  fromWorldId: string;
  toWorldId: string;
  shipWay: PlannedShipWay;
  laneSeparationM: number;
  why: string;
}

const orbitOf = (sys: System, worldId: string, altitudeM?: number): number => altitudeM === undefined ? arrivalOrbit(sys, worldId) : orbitNear(sys, worldId, sys.get(worldId).radius + altitudeM);
interface OrbitChange { readonly route: Route; readonly waitS: number }
const choices = (sys: System, fromId: string, qFrom: number, toId: string, qTo: number, startS: number, leavesPole?: Vector3): Chosen[] =>
  MANNERS.flatMap(manner => choose(sys, fromId, qFrom, toId, qTo, manner, startS, leavesPole) ?? []).sort((a, b) => a.r.dv - b.r.dv);
function changeOrbit(sys: System, fromId: string, qFrom: number, toId: string, qTo: number, startS: number): OrbitChange | null {
  if (fromId === toId) {
    const pole = sys.get(fromId).pole, waitS = 0.12 * orbitalPeriodS(qFrom, sys.get(fromId).mu);
    const route = raise(sys, { from: { world: fromId, q: qFrom, pole }, to: { world: toId, q: qTo, pole }, leave: startS + waitS, arrive: startS + waitS + 3600, pole });
    return route && { route, waitS };
  }
  const [cheapest] = choices(sys, fromId, qFrom, toId, qTo, startS);
  return cheapest ? { route: cheapest.r, waitS: cheapest.lead + cheapest.wait } : null;
}

// source: two circles of one size round one world cross twice a turn; the leaving burn is moved within a turn until the ship of the one stands where the other begins
const ALIGN_ROUNDS = 40, ALIGNED_M = 1;
interface Turned { readonly route: Route; readonly turn: Kick }
function leaveOrbit(path: Elements, { leave, leaving, r }: Chosen, ship: Ship): Turned | null {
  const turnS = period(path), [, , pole] = axes(path);
  let at = leave, route: Route | null = r;
  for (let round = 0; round < ALIGN_ROUNDS && route; round++) {
    const go = route.kicks[0]!, next = go.before, nextPole = axes(next)[2], line = cross(pole, nextPole);
    const node = len(line) > 1e-9 ? unit(line) : unit(atTime(path, go.at).r), behind = atTime(path, go.at).r;
    const beforeS = (r: Vector3, about: Vector3) => atan2(dot(cross(node, r), about), dot(node, r)) / TAU * turnS, toNodeS = beforeS(behind, pole);
    let slipS = toNodeS - beforeS(go.r, nextPole);
    slipS -= Math.round(slipS / turnS) * turnS;
    if (Math.abs(slipS) / turnS * TAU * path.q < ALIGNED_M) {
      let crossS = go.at - toNodeS;
      const a = atTime(path, crossS), b = atTime(next, crossS), dv = len(sub(b.v, a.v)), turn: Kick = { frame: go.frame, at: crossS, r: a.r, dv, before: path, after: next, why: 'plane' };
      const roomS = burnTime(turn, ship) / 2 + burnTime(go, ship);
      while (crossS + roomS > go.at) crossS -= turnS;
      while (crossS + turnS + roomS < go.at) crossS += turnS;
      if (crossS - burnTime(turn, ship) / 2 > 0) return { route, turn: { ...turn, at: crossS } };
      at += turnS;
    } else at -= slipS;
    route = leaving(at);
  }
  return null;
}
function turnedPieces(path: Elements, turn: Kick, flown: readonly AnyPiece[], ship: Ship, name: string): AnyPiece[] {
  const half = burnTime(turn, ship) / 2, [wait, ...rest] = flown;
  return [{ kind: 'coast', frame: turn.frame, path, t0: 0, t1: turn.at - half, name: `Round ${name}` },
    { kind: 'burn', frame: turn.frame, t0: turn.at - half, t1: turn.at + half, before: path, after: turn.after, at: turn.at, dv: turn.dv, by: 'engine', gap: sub(atTime(turn.after, turn.at).r, turn.r), name: 'Turning the plane' },
    { ...wait!, t0: turn.at + half }, ...rest];
}

const STATION_ROOM = 1.04, RISE_S = 600, RISE_SHARE = 0.6, LAND_SHARE = 0.5, STAY_TURNS = 0.15, LOW_M = 12000, LOW_SHARE = 0.01, SAME_ORBIT_M = 50;
const gentle = (ship: WayBodyRecord, share: number, most: number) => Math.min(ship.parts.space.pushMps2 * share, most);

interface Lift { readonly pieces: AnyPiece[]; readonly dv: number; readonly site?: LandingSite }
function liftOff(ship: WayBodyRecord, from: ShipEndpoint, orbitM: number, when: Moment, sys: System, ground?: WayGroundSource): Result<Lift, NoShipWay> {
  let { latRad, lonRad, heightM = 0 } = from, site: LandingSite | undefined;
  if ((latRad === undefined || lonRad === undefined) && ground) {
    site = chooseLandingSites(ship, from.worldId, sys, ground, when, { nearDir: from.nearDir })[0];
    if (!site) return none(`no safe launch site on ${from.worldId}`);
    ({ latRad, lonRad, heightM } = site);
  }
  const push = gentle(ship, RISE_SHARE, 8), into = above(sys, from.worldId, latRad ?? 0, lonRad ?? 0, 0, orbitM - sys.get(from.worldId).radius, RISE_S, push);
  const { pieces, dv } = rise(sys, from.worldId, into, RISE_S, heightM + ship.parts.body.heightM / 2, push), begins = pieces[0]!.t0;
  return succeeded({ pieces: pieces.map(p => ({ ...p, t0: p.t0 - begins, t1: p.t1 - begins })), dv, site });
}

function setDown(ship: WayBodyRecord, to: ShipEndpoint, orbitM: number, before: readonly Piece[], atS: number, when: Moment, sys: System, ground?: WayGroundSource): Result<{ readonly pieces: Piece[]; readonly dv: number; readonly site?: LandingSite }, NoShipWay> {
  const world = sys.get(to.worldId), site = ground && chooseLandingSites(ship, to.worldId, sys, ground, when, { nearDir: to.nearDir, journeyTimeS: atS })[0];
  if (ground && !site) return none(`no safe landing site on ${world.name}`);
  const last = before.at(-1), coasting = isCoast(last) && last.frame === to.worldId ? last : undefined, orbit = coasting?.path ?? circle(world.mu, orbitM, world.pole, atS);
  const burnS = atS + Math.max(60, 0.1 * period(orbit)), endM = (site?.heightM ?? 0) + ship.parts.body.heightM / 2;
  const descent = land(sys, to.worldId, orbit, burnS, Math.min(LOW_M, world.radius * LOW_SHARE), endM, engineOf(ship), gentle(ship, LAND_SHARE, 6));
  const phasing: Coast = { kind: 'coast', frame: to.worldId, path: orbit, t0: atS, t1: descent.pieces[0]!.t0, name: `Phasing at ${world.name}` };
  return succeeded({ pieces: [phasing, ...descent.pieces], dv: descent.dv, site });
}
const isCoast = (p: Piece | undefined): p is Coast => p?.kind === 'coast';
const engineOf = ({ parts: { space } }: WayBodyRecord): Ship => ({ push: space.pushMps2, least: space.minBurnS });

export function planShipWay(ship: WayBodyRecord, from: ShipEndpoint, to: ShipEndpoint, departMoment: Moment, starSystem: StarSystem, grounds: Readonly<Record<string, WayGroundSource>> = {}): Result<PlannedShipWay, NoShipWay> {
  const { space } = ship.parts, sys = systemOf(starSystem, departMoment);
  if (!space.enabled) return none(`${ship.id} cannot fly in space`);
  const unknown = [from, to].find(end => !sys.worlds.has(end.worldId));
  if (unknown) return none(`no world ${unknown.worldId} in this system`);
  if (from.kind === 'station') return none('leaving a station is not in yet');

  const pieces: Piece[] = [], whys: string[] = [];
  let dv = 0, atS = 0, route: Route | null = null, docking: DockingPlan | undefined, launchSite: LandingSite | undefined, landingSite: LandingSite | undefined;
  const take = (more: readonly Piece[], cost: number, why: string) => { pieces.push(...more); dv += cost; atS = pieces.at(-1)!.t1; whys.push(why); };
  const leavesM = from.path?.q ?? orbitOf(sys, from.worldId, from.altitudeM), goalM = to.station ? Math.max(sys.clear(to.worldId) * STATION_ROOM, len(to.station.stateAtTime(0).r)) : orbitOf(sys, to.worldId, to.altitudeM);

  if (from.kind === 'ground') {
    const lift = liftOff(ship, from, leavesM, departMoment, sys, grounds[from.worldId]);
    if (!lift.ok) return lift;
    launchSite = lift.value.site;
    take(lift.value.pieces, lift.value.dv, `launch from ${sys.get(from.worldId).name}`);
  }
  if (from.path && from.worldId !== to.worldId) {
    const { path } = from, engine = engineOf(ship), name = sys.get(from.worldId).name, stayS = STAY_TURNS * orbitalPeriodS(goalM, sys.get(to.worldId).mu);
    const ways = choices(sys, from.worldId, leavesM, to.worldId, goalM, 0, axes(path)[2]).flatMap(chosen => {
      const left = leaveOrbit(path, chosen, engine);
      if (!left) return [];
      const flown = turnedPieces(path, left.turn, routePieces(sys, left.route, left.route.kicks[0]!.at - left.turn.at, stayS, engine), engine, name);
      return [{ ...left, flown, struck: obstacles(sys, flown, { rings: true }).find(hit => hit.room < 0) }];
    }).sort((a, b) => a.route.dv + a.turn.dv - b.route.dv - b.turn.dv);
    const way = ways.find(({ struck }) => !struck), struck = ways[0]?.struck;
    if (!way) return none(struck ? `the transfer meets ${struck.what} of ${struck.world}` : `no transfer found from this orbit of ${name} to ${to.worldId}`);
    ({ route } = way);
    take(way.flown, way.route.dv + way.turn.dv, `turn of the plane (${way.turn.dv.toFixed(0)} m/s) -> patched-conic transfer (${way.route.dv.toFixed(0)} m/s)`);
  } else if (from.worldId !== to.worldId || Math.abs(leavesM - goalM) > SAME_ORBIT_M) {
    const change = changeOrbit(sys, from.worldId, leavesM, to.worldId, goalM, atS);
    if (!change) return none(`no transfer found from ${from.worldId} to ${to.worldId}`);
    ({ route } = change);
    const stayS = STAY_TURNS * orbitalPeriodS(goalM, sys.get(to.worldId).mu), flown = routePieces(sys, route, change.waitS, stayS, engineOf(ship)), own = from.kind === 'ground' ? [from.worldId] : [];
    const struck = obstacles(sys, flown, { air: own, ground: own, rings: true }).find(hit => hit.room < 0);
    if (struck) return none(`the transfer meets ${struck.what} of ${struck.world}`);
    take(flown, route.dv, `patched-conic transfer (${route.dv.toFixed(0)} m/s)`);
  } else if (!pieces.length) {
    const world = sys.get(from.worldId), path = circle(world.mu, leavesM, world.pole, 0), parked: Coast = { kind: 'coast', frame: world.id, path, t0: 0, t1: Math.min(1800, period(path) / 4), name: `Orbit ${world.name}` };
    take([parked], 0, 'in this orbit already');
  }
  if (to.station) {
    const docked = planApproachAndDock(ship, seenFrom({ pieces }, to.station.frameWorldId, atS, sys), atS, to.station, sys);
    if (!docked.ok) return none(docked.error.why);
    docking = docked.value;
    take(docking.pieces, docking.totalDvMps, docking.why);
  } else if (to.kind === 'ground') {
    const down = setDown(ship, to, goalM, pieces, atS, departMoment, sys, grounds[to.worldId]);
    if (!down.ok) return down;
    landingSite = down.value.site;
    take(down.value.pieces, down.value.dv, landingSite?.why ?? `powered descent to ${sys.get(to.worldId).name}`);
  }
  if (dv > space.maxDeltaVMps) return none(`needs ${dv.toFixed(0)} m/s, and carries ${space.maxDeltaVMps.toFixed(0)}`);
  const [t0, t1] = span({ pieces });
  return succeeded({ whoId: ship.id, departMoment, arriveMoment: moment(departMoment + steps(t1 - t0)), totalDvMps: dv, durationS: t1 - t0, pieces, system: sys, sceneVector: outward(starSystem), route, launchSite, landingSite, docking, why: whys.join(' -> ') });
}

export function orbitAfter(way: PlannedShipWay): Elements | undefined {
  const last = way.pieces.at(-1);
  return isCoast(last) ? { ...last.path, tp: last.path.tp - last.t1 } : undefined;
}

export function shipWayAtMoment(way: PlannedShipWay, atMoment: Moment): ShipStateAtMoment {
  const [t0, t1] = span(way), first = steps(t0), last = steps(t1), asked = first + atMoment - way.departMoment;
  const elapsed = asked < first ? first : asked > last ? last : asked;
  const piece = pieceAt(way, elapsed), { frame } = piece, { r, v } = alongAtMoment(piece, elapsed, way.system);
  const inSystem = add(way.system.from(rootOf(way.system), frame, elapsed).r, r);
  return { frameWorldId: frame, positionInFrameM: r, velocityInFrameMps: v, systemPositionM: way.sceneVector?.(inSystem) ?? inSystem, speedMps: len(v), pieceKind: piece.kind, pieceName: piece.name ?? piece.kind, progress01: last > first ? seconds(elapsed - first) / seconds(last - first) : 1 };
}

const LANE_ROOM = 40, LEAST_LANE_M = 500;
export function worldLanes(starSystem: StarSystem, atMoment: Moment, ship: WayBodyRecord, worldIds: readonly string[] = starSystem.bodies.filter(b => b.kind === 'planet' || b.kind === 'moon').map(b => b.id)): WorldShippingLane[] {
  const laneSeparationM = Math.max(LEAST_LANE_M, ship.parts.body.widthM * LANE_ROOM);
  return worldIds.flatMap(fromWorldId => worldIds.flatMap(toWorldId => {
    if (fromWorldId === toWorldId) return [];
    const way = planShipWay(ship, { worldId: fromWorldId, kind: 'orbit' }, { worldId: toWorldId, kind: 'orbit' }, atMoment, starSystem);
    return way.ok ? [{ id: `lane-${fromWorldId}-${toWorldId}`, fromWorldId, toWorldId, shipWay: way.value, laneSeparationM, why: `orbital lane ${fromWorldId} -> ${toWorldId}: ${way.value.why}` }] : [];
  }));
}

export function laneConvoyPositionAtMoment(lane: WorldShippingLane, slotIndex: number, slotHeadwayS: number, sideLaneIndex: number, atMoment: Moment): Vector3 {
  const { shipWay, laneSeparationM } = lane, { systemPositionM } = shipWayAtMoment(shipWay, moment(atMoment - steps(slotIndex * slotHeadwayS)));
  const pole = shipWay.system.get(rootOf(shipWay.system)).pole;
  return add(systemPositionM, unit(shipWay.sceneVector?.(pole) ?? pole), (sideLaneIndex + 0.5) * laneSeparationM);
}
