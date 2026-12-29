import { add, scale, sub, type Vector3 } from '../../../core/math/vec';
import { convert, positionAt, type Frame, type FramePosition } from '../../../core/physics/frames/coordinates';
import type { SmallBodies } from '../../../makers/cosmos/small-bodies/gives';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import type { BodyScene } from '../../simulate/worlds/scene';
import { Shape, type FlatScene } from '../debug-picture/scene';

interface Piece {
  readonly address: string;
  readonly posM: Vector3;
  readonly angularRad: number;
  readonly small: { readonly radiusM: number };
}

const INK = 0xffcedae5;

export function drawDebris(out: FlatScene, scene: BodyScene, frame: Frame, eye: FramePosition, focalPx: number,
  debris: SmallBodies, refuse: (fault: AnswerFault) => void) {
  const eyeM = convert(eye, frame).offset;
  const orbitFrame = out.space(frame), previous = out.by;
  const pieces = (found: Answer<{ members: readonly Piece[] }>) => {
    if (!found.ok) { refuse(found.error); return; }
    for (const piece of found.value.members) {
      if (piece.angularRad * focalPx < 1) continue;
      out.by = piece.address;
      out.mark(orbitFrame, ...piece.posM, INK, 0, 1, Shape.disc, 2 * piece.small.radiusM);
    }
  };
  for (const belt of debris.belts) pieces(debris.nearBelt(belt.beltId, eyeM));
  for (const ring of debris.rings) {
    const host = scene.spheres.find(sphere => sphere.id === ring.body);
    if (!host?.ring) continue;
    const centreM = convert(positionAt(scene.frame, host.position), frame).offset;
    const distanceM = Math.hypot(...sub(centreM, eyeM));
    const leastM = Math.max(host.ring.inner - distanceM, distanceM - host.ring.outer, 0);
    if (ring.largestM * focalPx >= leastM) pieces(debris.nearRing(ring.body, eyeM));
  }
  for (const comet of debris.comets) {
    const body = scene.spheres.find(sphere => sphere.id === comet);
    if (!body) continue;
    const activity = debris.activity(comet);
    if (!activity.ok) { refuse(activity.error); continue; }
    const { address, gasKgS, gasLivesM, tails } = activity.value;
    const nucleusM = convert(positionAt(scene.frame, body.position), frame).offset;
    if (!(gasKgS > 0 && gasLivesM > 0 && gasLivesM * focalPx >= Math.hypot(...sub(nucleusM, eyeM)))) continue;
    out.by = address;
    out.line(orbitFrame, nucleusM, add(nucleusM, scale(tails.ionAxis, gasLivesM)), INK);
  }
  out.by = previous;
}
