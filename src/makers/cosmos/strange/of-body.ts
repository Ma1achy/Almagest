import { broken } from '../../../core/result';
import { TAU } from '../../../core/math/vec';
import { gravityM3KgS2 } from '../../../core/physics/constants';
import type { Body, StarSystem } from '../../../universe/systems/record';
import { insideInputFromBody, solveInside, type InsideProfile } from '../interiors/face';
import { datumBoundsM, datumOf, type Datum } from '../../land/planet-sites/land/ground/datum';
import { deriveRecordFromFaces } from './face';
import type { StrangeWorldRecord } from './record';

export function strangeRecordOf(system: StarSystem, body: Body, seed: number, inside?: InsideProfile): StrangeWorldRecord {
  if (!inside) {
    const solved = solveInside(insideInputFromBody(system, body));
    if (!solved.ok) return broken('Supply a valid generated body for ground ' + body.id + ' ' + JSON.stringify(solved.error));
    inside = solved.value;
  }
  return deriveRecordFromFaces(seed, { system, body, interior: inside });
}

// source: Maclaurin, a fluid ball flattens by 1.25 times the pull of its spin over its gravity, so below this share none comes near the least flattening that cosmos/strange/face.ts classifyFigure takes for an oblate world
const SLOW = 0.05;
const figures = new WeakMap<Body, Datum | null>();

export function figureOfBody(system: StarSystem, body: Body): Datum | undefined {
  if (body.kind === 'star' || !body.radius || !body.mass) return;
  const spun = body.day ? (TAU / body.day) ** 2 * body.radius ** 3 / (gravityM3KgS2 * body.mass) : 0;
  if (spun < SLOW && !body.twin && !body.locked) return;
  let held = figures.get(body);
  if (held === undefined) figures.set(body, held = datumOf(strangeRecordOf(system, body, system.spec.seed).shape) ?? null);
  return held ?? undefined;
}

export function farthestRadiusM(system: StarSystem, body: Body): number {
  const figure = figureOfBody(system, body);
  return figure ? datumBoundsM(figure).high : body.radius;
}
