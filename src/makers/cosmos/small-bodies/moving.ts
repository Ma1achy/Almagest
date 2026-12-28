import type { Moment } from '../../../universe/time/clock';
import { phase, rate } from '../../../universe/time/clock';
import { stateAtTurn } from '../../../core/physics/orbits/ellipse';
import { orbitAxes, places } from '../../../universe/systems/orbits/orbit';
import { bodyOf, massOf, type Orbit, type StarSystem, type Vector3 } from '../../../universe/systems/record';
import { kepler3 } from '../../../core/physics/orbits/period';
import { broken } from '../../../core/result';

export interface Moving { readonly posM: Vector3; readonly velMs: Vector3 }

function onOrbit(s: StarSystem, about: string, orbit: Orbit, massKg: number, time: Moment): Moving {
  const totalMassKg = massOf(s, about) + massKg;
  const periodS = kepler3(orbit.a, totalMassKg);
  const turn = phase(time, rate(periodS)) + orbit.phase;
  const state = stateAtTurn(orbit, turn, periodS, orbitAxes(s, about, orbit));
  return { posM: state.r, velMs: state.v };
}

export function roundHost(s: StarSystem, about: string, time: Moment): (orbit: Orbit, massKg: number) => Moving {
  const host = places(s, time).get(about) ?? broken(`what a belt or ring goes round has a place, ${about}`);
  return (orbit, massKg) => {
    const { posM, velMs } = onOrbit(s, about, orbit, massKg, time);
    return { posM: posM.map((v, i) => v + host[i]!) as Vector3, velMs };
  };
}

export function movingBody(s: StarSystem, id: string, time: Moment): Moving {
  const body = bodyOf(s, id);
  if (!body?.orbit || !body.about) return broken(`a small body goes round something, ${id}`);
  return roundHost(s, body.about, time)(body.orbit, body.mass);
}
