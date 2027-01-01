import { len, sub, type Vector3 } from '../../core/math/vec';
import { BoundedMap } from '../../core/memory/cache';
import { bond } from '../../engine/simulate/worlds/light/reflect';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import type { SmallBodies } from '../../makers/cosmos/small-bodies/gives';
import type { BeltMember, RingPiece } from '../../makers/cosmos/small-bodies/population';
import { broken } from '../../core/result';
import { turnOf } from '../../universe/systems/orbits/orbit';
import type { Body, StarSystem } from '../../universe/systems/record';
import { pieceId, pieceIn } from '../deep-field/small/body';
import type { BodyLand } from './lands';
import type { SceneOrbits } from './placement';
import { worldPart } from './world';

// source: OURS, a piece narrower than this is a part of the light of its belt or ring, and so many are the most that stand apart at once
const LEAST_RADIUS_PX = .3, MOST = 16;
// source: OURS, some milliseconds of a frame; the largest pieces come first, the rest in the frames after
const NEW_RAILS = 1500;
// source: OURS, a piece of some four pixels across shows no hill, so it asks for no ground
const GROUND_RADIUS_PX = 2;

type Piece = (BeltMember | RingPiece) & { readonly posM: Vector3; readonly angularRad: number };
const bodies = new BoundedMap<number, Body>(256);

function bodyOf(system: StarSystem, piece: Piece): Body {
  const kept = bodies.get(piece.seed);
  if (kept?.id === pieceId(piece) && kept.radius === piece.small.radiusM) return kept;
  const body = pieceIn(system, piece);
  bodies.set(piece.seed, body);
  return body;
}

function sphereOf(system: StarSystem, piece: Piece, { flip, basisInScene, moment }: SceneOrbits, radiusPx: number, lands?: BodyLand): Sphere {
  const body = bodyOf(system, piece), asksGround = radiusPx >= GROUND_RADIUS_PX;
  const world = worldPart(system, body, flip(piece.posM), basisInScene(turnOf(system, body, moment)), moment, lands || !asksGround ? { recipe: asksGround ? lands!(body.id) : undefined } : undefined);
  return { ...world, reflects: piece.reflects, albedo: Number(bond(piece.reflects).toFixed(3)) };
}

// source: triangle inequality, from the plane circle that a belt or ring fills to the eye
const leastDistanceM = (fromHostM: number, inner: number, outer: number) => Math.max(0, inner - fromHostM, fromHostM - outer);

export function piecesShown(debris: SmallBodies, system: StarSystem, rings: readonly { readonly body: string; readonly inner: number; readonly outer: number }[], orbit: SceneOrbits, eyeM: Vector3, focalPx: number, lands?: BodyLand): { readonly spheres: Sphere[]; readonly owed: boolean } {
  // source: placement.ts outward, a turn; its columns are what the axes of the orbits become, and the way back is its transpose
  const axes = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const).map(axis => orbit.flip(axis)), eye = axes.map(([x, y, z]) => x * eyeM[0] + y * eyeM[1] + z * eyeM[2]) as Vector3;
  let owed = false;
  const shown: Piece[] = [], leastRad = LEAST_RADIUS_PX / focalPx, search = { most: MOST, leastRad, newRails: NEW_RAILS }, near = (about: string, inner: number, outer: number, largestM: number) =>
    largestM / leastRad >= leastDistanceM(len(sub(eye, orbit.where.get(about)!)), inner, outer);
  for (const belt of system.belts) {
    const summary = debris.belts.find(({ beltId }) => beltId === belt.id);
    if (!summary || !near(belt.about, belt.inner * (1 - .28), belt.outer * (1 + .28), summary.largestM)) continue;
    const found = debris.nearBelt(belt.id, eye, search);
    if (!found.ok) return broken('What the small bodies count they can also place: ' + found.error.kind);
    owed ||= !!found.value.partial;
    shown.push(...found.value.members);
  }
  for (const ring of rings) {
    const summary = debris.rings.find(({ body }) => body === ring.body);
    if (!summary || !near(ring.body, ring.inner, ring.outer, summary.largestM)) continue;
    const found = debris.nearRing(ring.body, eye, search);
    if (!found.ok) return broken('What the small bodies count they can also place: ' + found.error.kind);
    owed ||= !!found.value.partial;
    shown.push(...found.value.members);
  }
  const spheres = shown.filter(({ angularRad }) => angularRad >= leastRad).sort((a, b) => b.angularRad - a.angularRad).slice(0, MOST).map(piece => sphereOf(system, piece, orbit, piece.angularRad * focalPx, lands));
  return { spheres, owed };
}
