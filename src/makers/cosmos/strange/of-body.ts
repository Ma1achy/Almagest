import { broken } from '../../../core/result';
import { len, scale, TAU, type Vector3 } from '../../../core/math/vec';
import { gravityM3KgS2 } from '../../../core/physics/constants';
import { turnOf } from '../../../universe/systems/orbits/orbit';
import { isSmallBody, type Body, type StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { insideInputFromBody, solveInside, type InsideProfile } from '../interiors/face';
import { boundsOf } from '../small-bodies/form';
import { shapeMiddleM, smallBodyOf } from '../small-bodies/population';
import { datumBoundsM, datumOf, type Datum } from '../../land/planet-sites/land/ground/datum';
import { deriveRecordFromFaces, LEAST_FLATTENING } from './face';
import type { StrangeWorldRecord } from './record';

export function strangeRecordOf(system: StarSystem, body: Body, seed: number, inside?: InsideProfile): StrangeWorldRecord {
  return deriveRecordFromFaces(seed, { system, body, interior: inside ?? insideOf(system, body) });
}

function insideOf(system: StarSystem, body: Body): InsideProfile {
  const solved = solveInside(insideInputFromBody(system, body));
  return solved.ok ? solved.value : broken('Supply a valid generated body for ground ' + body.id + ' ' + JSON.stringify(solved.error));
}

const flattenings = new WeakMap<Body, number>();
export function flatteningOf(system: StarSystem, body: Body, inside?: InsideProfile): number {
  let held = flattenings.get(body);
  if (held === undefined) flattenings.set(body, held = (inside ?? insideOf(system, body)).shape.flattening);
  return held;
}

// source: Maclaurin, a fluid ball flattens by 1.25 times the pull of its spin over its gravity, and a denser middle makes it less
const SLOW = LEAST_FLATTENING / 1.25;
const figures = new WeakMap<Body, Datum | null>();

// source: OURS, a small body holds the shape it broke or piled into, which its ground tells as relief over a ball
export function figureOfBody(system: StarSystem, body: Body): Datum | undefined {
  if (body.kind === 'star' || isSmallBody(body) || !body.radius || !body.mass) return;
  const spun = body.day ? (TAU / body.day) ** 2 * body.radius ** 3 / (gravityM3KgS2 * body.mass) : 0;
  if (spun < SLOW && !body.twin && !body.locked) return;
  let held = figures.get(body);
  if (held === undefined) figures.set(body, held = datumOf(strangeRecordOf(system, body, system.spec.seed).shape) ?? null);
  return held ?? undefined;
}

export function coverOf(system: StarSystem, body: Body, moment: Moment): { readonly radiusM: number; readonly stretch: Vector3 } | undefined {
  const figure = figureOfBody(system, body)?.figure;
  return figure && !figure.lobeSeparationM ? { radiusM: figure.axisXM, stretch: scale(turnOf(system, body, moment)[2], Math.sqrt(Math.max(0, figure.axisXM / figure.axisZM - 1))) } : undefined;
}

export function farthestRadiusM(system: StarSystem, body: Body): number {
  if (isSmallBody(body)) return body.radius + boundsOf(smallBodyOf(system, body).form, body.radius).highM + len(shapeMiddleM(system, body));
  const figure = figureOfBody(system, body);
  return figure ? datumBoundsM(figure).high : body.radius;
}
