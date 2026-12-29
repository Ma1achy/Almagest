import { add, dot, len, sub, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { atTime, type State } from '../../../core/physics/orbits/conic';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { aboardAt } from '../../ship/clock';
import { along, type AnyPiece, type Coast } from '../../ship/record';
import { meetDv } from '../../ways/docking';
import { meet, meetSoonest, type Meet } from '../../ways/moves';
import type { Leg } from '../leg';
import { braked, clears, inSystem, toScene, turnS, type Around } from './system';

const PHASES = 24;

// source: stopping a speed v at a push a takes at least v/a; the smooth burn of ways/moves needs a little longer
function brake(frame: string, leaveS: number, from: State, pushMps2: number): Meet {
  let lengthS = len(from.v) / pushMps2;
  for (;;) {
    const burn = meet(frame, leaveS, from, braked(from, lengthS), lengthS);
    if (Math.max(len(burn.go), len(burn.stop)) <= pushMps2) return burn;
    lengthS *= 1.05;
  }
}

function legOf(here: Around, pieces: readonly (Coast | Meet)[], says: string, kind: 'escape' | 'capture'): Leg {
  const { record, sys, root, body } = here, flip = toScene(record), durationS = pieces.at(-1)!.t1;
  const aboard = aboardAt(pieces as readonly AnyPiece[], durationS, { system: sys, root });
  const stateAt = (tS: number): State => {
    const t = Math.min(durationS, Math.max(0, tS)), piece = pieces.find(p => t <= p.t1) ?? pieces.at(-1)!;
    const own = along(piece as AnyPiece, t, sys), base = sys.from(root, piece.frame, t);
    return { r: add(base.r, own.r), v: add(base.v, own.v) };
  };
  return {
    kind, says, startS: 0, durationS, aboardS: aboard.ok ? aboard.value : durationS,
    burns: pieces.flatMap(p => p.kind === 'meet' ? [{ atS: p.t0, durationS: p.t1 - p.t0, dvMps: meetDv(p), what: p.name! }] : []),
    passes: [],
    at(tS) {
      const now = stateAt(tS), away = sub(now.r, sys.from(root, body, Math.min(durationS, Math.max(0, tS))).r);
      const moving = stateAt(Math.min(durationS - 1, Math.max(1, tS))).v;
      return { star: kind === 'escape' ? 0 : 1, positionM: flip(now.r), ahead: flip(unit(moving)), up: flip(unit(away)) };
    },
  };
}

export function escapeLeg(here: Around, towards: Vec3, pushMps2: number): Answer<{ readonly leg: Leg; readonly restM: Vec3 }> {
  const { record, sys, root, body, orbit } = here, flip = toScene(record), round = turnS(here);
  const ways = [];
  for (let k = 0; k < PHASES; k++) {
    const leaveS = round * k / PHASES, from = inSystem(here, leaveS);
    const burn = brake(root, leaveS, from, pushMps2);
    const facing = dot(unit(flip(atTime(orbit, leaveS).r)), unit(towards));
    ways.push({ leaveS, burn, facing });
  }
  const best = ways.sort((a, b) => b.facing - a.facing).find(way => clears(here, t => along(way.burn, t, sys), way.leaveS, way.burn.t1));
  if (!best) return failed({ kind: 'outside-law', law: 'leaving orbit', says: `No burn from this orbit of ${sys.get(body).name} stays clear of it` });
  const wait: Coast = { kind: 'coast', frame: body, path: orbit, t0: 0, t1: best.leaveS, name: `Orbit ${sys.get(body).name} until the way is open` };
  const burn: Meet = { ...best.burn, name: 'Brake to rest among the stars' };
  const pieces = best.leaveS > 0 ? [wait, burn] : [burn];
  const leg = legOf(here, pieces, `Leave ${sys.get(body).name}`, 'escape');
  const end = along(burn, burn.t1, sys);
  return succeeded({ leg, restM: flip(end.r) });
}

export function captureLeg(here: Around, pushMps2: number): Answer<{ readonly leg: Leg; readonly restM: Vec3; readonly shiftS: number }> {
  const { record, sys, root, body } = here, flip = toScene(record), round = turnS(here);
  // source: from rest, a speed v is reached at half a push a in a time 2v/a
  const guessS = 2 * len(inSystem(here, 0).v) / pushMps2;
  for (let k = 0; k < PHASES; k++) {
    const shiftS = round * k / PHASES, goal = (t: number) => inSystem(here, t, shiftS);
    const target = goal(guessS), restM = add(target.r, target.v, -guessS / 2);
    const burn = meetSoonest(root, 0, { r: restM, v: [0, 0, 0] }, goal, pushMps2);
    if (!clears(here, t => along(burn, t, sys), 0, burn.t1)) continue;
    const taken: Meet = { ...burn, name: `Fall in to ${sys.get(body).name}` };
    return succeeded({ leg: legOf(here, [taken], `Take up an orbit of ${sys.get(body).name}`, 'capture'), restM: flip(restM), shiftS });
  }
  return failed({ kind: 'outside-law', law: 'capture', says: `No burn into an orbit of ${sys.get(body).name} stays clear of it` });
}

export function orbitLeg(here: Around, shiftS: number, sinceS: number): Leg {
  const { record, sys, body } = here, flip = toScene(record), round = turnS(here);
  return {
    kind: 'orbit', says: `In orbit of ${sys.get(body).name}`, startS: 0, durationS: round, aboardS: round, burns: [], passes: [],
    at(tS) {
      const t = sinceS + Math.min(round, Math.max(0, tS)), now = inSystem(here, t, shiftS);
      const away = sub(now.r, sys.from(here.root, body, t).r);
      return { star: 1, positionM: flip(now.r), ahead: flip(unit(now.v)), up: flip(unit(away)) };
    },
  };
}
