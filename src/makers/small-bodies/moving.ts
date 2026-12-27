import type { Moment } from '../../universe/time/clock';
import { phase, rate } from '../../universe/time/clock';
import { sin, cos } from '../../universe/det';
import { along, anomaly, orbitAxes, places } from '../../universe/systems/orbits/orbit';
import { bodyOf, G, kepler3, massOf, type Orbit, type StarSystem, type Vector3 } from '../../universe/systems/record';
import { broken } from '../../core/result';

export interface Moving { readonly posM: Vector3; readonly velMs: Vector3 }

// source: time derivative of the ellipse in its eccentric anomaly E, dE/dt = n / (1 - e cos E) (Murray & Dermott 1999, 2.4)
function onOrbit(s: StarSystem, about: string, orbit: Orbit, massKg: number, time: Moment): Moving {
  const mass = massOf(s, about) + massKg, E = anomaly(phase(time, rate(kepler3(orbit.a, mass))) + orbit.phase, orbit.e);
  const axes = orbitAxes(s, about, orbit), [p, q] = axes, quick = Math.sqrt(G * mass / orbit.a) / (1 - orbit.e * cos(E));
  const back = -quick * sin(E), on = quick * Math.sqrt(1 - orbit.e * orbit.e) * cos(E);
  return { posM: along(orbit, E, axes), velMs: p.map((v, i) => back * v + on * q[i]!) as Vector3 };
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
