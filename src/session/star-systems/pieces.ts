import { len, sub, type Vector3 } from '../../core/math/vec';
import { gravityM3KgS2 } from '../../core/physics/constants';
import { bond } from '../../engine/simulate/worlds/light/reflect';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import type { SmallBodies } from '../../makers/cosmos/small-bodies/gives';
import type { BeltMember, RingPiece } from '../../makers/cosmos/small-bodies/population';
import { STUFF } from '../../makers/cosmos/small-bodies/substance';
import { broken } from '../../core/result';
import type { Belt } from '../../universe/systems/record';
import type { SceneOrbits } from './placement';

// source: OURS, a piece narrower than this is a part of the light of its belt or ring, and so many are the most that stand apart at once
const LEAST_RADIUS_PX = .3, MOST = 16;

type Piece = (BeltMember | RingPiece) & { readonly posM: Vector3; readonly angularRad: number };

function sphereOf({ address, small, stuff, reflects, posM }: Piece, { flip }: SceneOrbits): Sphere {
  const { radiusM, massKg } = small, [, , ...within] = address.split('>');
  return { id: within.join('>'), position: flip(posM), radiusM, temperatureK: 0, albedo: Number(bond(reflects).toFixed(3)), reflects,
    gravity: gravityM3KgS2 * massKg / radiusM ** 2, inertia: STUFF[stuff].inertia };
}

// source: triangle inequality, from the plane circle that a belt or ring fills to the eye
const leastDistanceM = (fromHostM: number, inner: number, outer: number) => Math.max(0, inner - fromHostM, fromHostM - outer);

export function piecesShown(debris: SmallBodies, belts: readonly Belt[], rings: readonly { readonly body: string; readonly inner: number; readonly outer: number }[], orbit: SceneOrbits, eyeM: Vector3, focalPx: number): Sphere[] {
  // source: placement.ts outward, a turn; its columns are what the axes of the orbits become, and the way back is its transpose
  const axes = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const).map(axis => orbit.flip(axis)), eye = axes.map(([x, y, z]) => x * eyeM[0] + y * eyeM[1] + z * eyeM[2]) as Vector3;
  const shown: Piece[] = [], leastRad = LEAST_RADIUS_PX / focalPx, near = (about: string, inner: number, outer: number, largestM: number) =>
    largestM / leastRad >= leastDistanceM(len(sub(eye, orbit.where.get(about)!)), inner, outer);
  for (const belt of belts) {
    const summary = debris.belts.find(({ beltId }) => beltId === belt.id);
    if (!summary || !near(belt.about, belt.inner * (1 - .28), belt.outer * (1 + .28), summary.largestM)) continue;
    const found = debris.nearBelt(belt.id, eye, MOST);
    if (!found.ok) return broken('What the small bodies count they can also place: ' + found.error.kind);
    shown.push(...found.value.members);
  }
  for (const ring of rings) {
    const summary = debris.rings.find(({ body }) => body === ring.body);
    if (!summary || !near(ring.body, ring.inner, ring.outer, summary.largestM)) continue;
    const found = debris.nearRing(ring.body, eye, MOST);
    if (!found.ok) return broken('What the small bodies count they can also place: ' + found.error.kind);
    shown.push(...found.value.members);
  }
  return shown.filter(({ angularRad }) => angularRad >= leastRad).sort((a, b) => b.angularRad - a.angularRad).slice(0, MOST).map(piece => sphereOf(piece, orbit));
}
