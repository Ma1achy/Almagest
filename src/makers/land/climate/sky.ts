import { anomaly, equator, orbitAxes } from '../../../universe/systems/orbits/orbit';
import {
  bodyOf,
  luminosity,
  periodOf,
  stars,
  starsUnder,
  type Body,
  type StarSystem,
  type Vector3,
} from '../../../universe/systems/record';
import { HALF_PI, PI, TAU, asin, atan2, cos, dot3, sin } from './math';

export interface ClimateStar {
  fluxWm2: number;
  teffK: number;
  companion: boolean;
}

export interface ClimateSky {
  yearS: number;
  spinS: number;
  spinWay: 1 | -1;
  locked: boolean;
  tiltRad: number;
  eccentricity: number;
  perihelionTurn: number;
  yearTurn0: number;
  noonTurn0: number;
  suns: readonly ClimateStar[];
}

export interface SunHeight {
  longitudeRad: number;
  sinDeclination: number;
  nearness: number;
}

export const share = (turn: number): number => turn - Math.floor(turn);

// source: Kepler's equation from the true anomaly, Murray & Dermott 1999, eq. 2.46 and 2.52
function meanTurnAt(trueAnomalyRad: number, e: number): number {
  const half = trueAnomalyRad / 2;
  const eccentric = 2 * atan2(Math.sqrt(1 - e) * sin(half), Math.sqrt(1 + e) * cos(half));
  return (eccentric - e * sin(eccentric)) / TAU;
}

export function sunHeightAt(sky: ClimateSky, yearTurn: number): SunHeight {
  const e = sky.eccentricity, perihelionRad = TAU * sky.perihelionTurn;
  const E = anomaly(yearTurn + meanTurnAt(-perihelionRad, e), e), cosE = cos(E);
  const trueAnomaly = atan2(Math.sqrt(1 - e * e) * sin(E), cosE - e);
  const longitudeRad = trueAnomaly + perihelionRad;
  const distance = 1 - e * cosE;
  return { longitudeRad, sinDeclination: sin(sky.tiltRad) * sin(longitudeRad), nearness: 1 / (distance * distance) };
}

export function noonTurnAt(sky: ClimateSky, spinTurn: number, longitudeRad: number): number {
  const rightAscension = atan2(cos(sky.tiltRad) * sin(longitudeRad), cos(longitudeRad));
  return spinTurn + sky.noonTurn0 - rightAscension / TAU;
}

function roundsAStar(system: StarSystem, body: Body): Body {
  let host = body;
  for (;;) {
    const about = host.about ? bodyOf(system, host.about) : undefined;
    if (!about || about.kind === 'star') return host;
    host = about;
  }
}

function separationM(system: StarSystem, about: string, star: string): number {
  const holding = system.pairs.filter(p => {
    const [a, b] = p.members.map(m => starsUnder(system, m).map(s => s.id));
    const has = (ids: string[] | undefined, id: string) => !!ids?.includes(id);
    const own = starsUnder(system, about)[0]!.id;
    return has(a, own) && has(b, star) || has(b, own) && has(a, star);
  });
  return holding[0]?.orbit.a ?? Infinity;
}

export function skyOf(system: StarSystem, body: Body): ClimateSky | undefined {
  const host = roundsAStar(system, body);
  if (!host.orbit || !host.about) return undefined;
  const { orbit } = host, e = orbit.e;
  const own = new Set(starsUnder(system, host.about).map(s => s.id));
  const suns = stars(system).filter(s => s.temperature > 0).map(s => {
    const companion = !own.has(s.id), distanceM = companion ? separationM(system, host.about!, s.id) : orbit.a;
    return { fluxWm2: luminosity(s) / (4 * PI * distanceM * distanceM), teffK: s.temperature, companion };
  });
  const [p, q, normal] = orbitAxes(system, host.about, orbit);
  const [x, y, pole] = equator(system, body);
  const lean = atan2(dot3(pole, q), dot3(pole, p));
  const tiltRad = HALF_PI - asin(dot3(pole, normal));
  const equinox = lean + HALF_PI;
  const sunAtEquinox = p.map((v, i) => -(cos(equinox) * v + sin(equinox) * q[i]!)) as Vector3;
  const turnToSun = atan2(dot3(sunAtEquinox, y), dot3(sunAtEquinox, x)) / TAU;
  const locked = body === host && body.locked;
  const heldTurn = body.locked && body.orbit ? body.orbit.phase + 0.5 : body.turn;
  return {
    yearS: periodOf(system, host.id),
    spinS: body.locked && body.orbit ? periodOf(system, body.id) : body.day,
    // source: rows of session/star-systems/scene.ts `placed`: the ground's middle axis is turned about, so a world that turns forward turns towards the ground's west
    spinWay: body.day < 0 ? 1 : -1,
    locked,
    tiltRad,
    eccentricity: e,
    perihelionTurn: share(-equinox / TAU),
    yearTurn0: share(orbit.phase - meanTurnAt(equinox, e)),
    noonTurn0: share(heldTurn - turnToSun),
    suns,
  };
}
