import { failed, succeeded, type Result } from '../../core/result';
import type { WayBodyRecord } from '../../makers/built/ways/record';
import type { State } from '../../core/physics/orbits/conic';
import { along } from '../ship/record';
import type { System } from '../worlds/system';
import { add, cross, dot, len, scale, sub, unit, type Vector3 } from '../../core/math/vec';
import { meetSoonest, meetPush, type Meet } from './moves';

export interface DockingTarget {
  id: string;
  frameWorldId: string;
  keepOutRadiusM: number;
  portOffsetFromCenterM: (t: number) => Vector3;
  stateAtTime: (t: number) => State;
}

export interface DockingPlan {
  pieces: readonly Meet[];
  totalDvMps: number;
  durationS: number;
  minHullClearanceM: number;
  standoffDistanceM: number;
  why: string;
}

export interface NoDocking { readonly kind: 'no-docking'; readonly why: string }
const none = (why: string): Result<never, NoDocking> => failed({ kind: 'no-docking', why });

function integrateMeetDv(piece: Meet, samples = 32): number {
  let dv = 0;
  const dt = (piece.t1 - piece.t0) / samples;
  for (let i = 0; i < samples; i++) {
    const tMid = piece.t0 + (i + 0.5) * dt;
    dv += len(meetPush(piece, tMid)) * dt;
  }
  return dv;
}

function segmentMinDistanceToOrigin(a: Vector3, b: Vector3): number {
  const ab = sub(b, a);
  const ab2 = dot(ab, ab);
  const s = ab2 > 1e-12 ? Math.max(0, Math.min(1, -dot(a, ab) / ab2)) : 0;
  return len(add(a, ab, s));
}

function minClearanceOverPieces(
  pieces: readonly Meet[],
  target: DockingTarget,
  shipRadiusM: number,
  sys: System
): { minClearanceM: number; entersKeepOutBeforeCorridor: boolean } {
  let minClearanceM = Infinity;
  let entersKeepOutBeforeCorridor = false;
  for (let pIdx = 0; pIdx < pieces.length; pIdx++) {
    const p = pieces[pIdx]!;
    const isFinalCorridor = pIdx === pieces.length - 1;
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const t = p.t0 + ((p.t1 - p.t0) * i) / steps;
      const shipState = along(p, t, sys);
      const stationState = target.stateAtTime(t);
      const rel = sub(shipState.r, stationState.r);
      const portVec = target.portOffsetFromCenterM(t);
      const portDist = Math.max(1, len(portVec));
      const hullRadiusM = Math.min(target.keepOutRadiusM * 0.7, Math.max(1, portDist - shipRadiusM * 1.1));
      const clearance = len(rel) - hullRadiusM - shipRadiusM * 0.5;
      if (clearance < minClearanceM) minClearanceM = clearance;
      if (!isFinalCorridor && len(rel) < target.keepOutRadiusM * 0.98) {
        entersKeepOutBeforeCorridor = true;
      }
    }
  }
  return { minClearanceM, entersKeepOutBeforeCorridor };
}

export function planApproachAndDock(
  ship: WayBodyRecord,
  fromState: State,
  t0: number,
  target: DockingTarget,
  sys: System
): Result<DockingPlan, NoDocking> {
  const space = ship.parts.space;
  if (!space.enabled) return none('it has no thrusters to dock with');

  const shipRadiusM = Math.max(ship.parts.body.widthM, ship.parts.body.heightM, ship.parts.body.lengthM) * 0.5;
  const standoffDistanceM = Math.max(target.keepOutRadiusM * 2.5, ship.parts.body.lengthM * 4, 180);
  const approachPush = Math.max(0.05, Math.min(space.pushMps2, space.dockPushMps2 * 3));
  const dockPush = Math.max(0.02, space.dockPushMps2);

  const standoffGoal = (t: number): State => {
    const st = target.stateAtTime(t);
    const portAxis = unit(target.portOffsetFromCenterM(t));
    return {
      r: add(st.r, portAxis, standoffDistanceM),
      v: st.v,
    };
  };

  const portGoal = (t: number): State => {
    const st = target.stateAtTime(t);
    const port = target.portOffsetFromCenterM(t);
    const axis = unit(port);
    return {
      r: add(st.r, axis, len(port) + ship.parts.body.lengthM * 0.5),
      v: st.v,
    };
  };

  const st0 = target.stateAtTime(t0);
  const relStart = sub(fromState.r, st0.r);
  const relStandoff0 = scale(unit(target.portOffsetFromCenterM(t0)), standoffDistanceM);
  const chordNearM = segmentMinDistanceToOrigin(relStart, relStandoff0);

  const pieces: Meet[] = [];
  let cursorState = fromState;
  let cursorT = t0;

  if (chordNearM < target.keepOutRadiusM * 1.25) {
    let perp = cross(relStart, relStandoff0);
    if (len(perp) < 1e-6) {
      perp = cross(relStandoff0, Math.abs(relStandoff0[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
    }
    const sideDir = unit(cross(perp, relStandoff0));
    const flyAroundGoal = (t: number): State => {
      const st = target.stateAtTime(t);
      return { r: add(st.r, sideDir, standoffDistanceM * 1.25), v: st.v };
    };
    const flyAround = meetSoonest(target.frameWorldId, cursorT, cursorState, flyAroundGoal, approachPush);
    pieces.push(flyAround);
    cursorT = flyAround.t1;
    cursorState = along(flyAround, cursorT, sys);
  }

  const toStandoff = meetSoonest(target.frameWorldId, cursorT, cursorState, standoffGoal, approachPush);
  pieces.push(toStandoff);
  cursorT = toStandoff.t1;
  cursorState = along(toStandoff, cursorT, sys);

  const finalDock = meetSoonest(target.frameWorldId, cursorT, cursorState, portGoal, dockPush);
  pieces.push(finalDock);

  const totalDvMps = pieces.reduce((sum, p) => sum + integrateMeetDv(p), 0);
  if (totalDvMps > space.maxDeltaVMps) return none(`docking needs ${totalDvMps.toFixed(1)} m/s, and it carries ${space.maxDeltaVMps}`);

  const clearance = minClearanceOverPieces(pieces, target, shipRadiusM, sys);
  if (clearance.minClearanceM < 0 || clearance.entersKeepOutBeforeCorridor) return none('the approach comes too near the station');

  return succeeded({
    pieces,
    totalDvMps,
    durationS: finalDock.t1 - t0,
    minHullClearanceM: clearance.minClearanceM,
    standoffDistanceM,
    why: pieces.length === 3
      ? `fly-around outside ${target.keepOutRadiusM} m keep-out, hold at ${standoffDistanceM.toFixed(0)} m, soft dock (${totalDvMps.toFixed(1)} m/s)`
      : `direct approach to ${standoffDistanceM.toFixed(0)} m hold, soft dock (${totalDvMps.toFixed(1)} m/s)`,
  });
}
