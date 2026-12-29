import { add, type Vector3 } from '../../../../core/math/vec';
import { BoundedMap } from '../../../../core/memory/cache';
import { fall, innerPoint, tideRadius } from '../../../../core/physics/orbits/roche';
import type { FlatScene } from '../../../../engine/render/debug-picture/scene';
import type { FeedingLook } from '../../../../universe/systems/stars/feeding/look';
import { apart, feedingState, fieldReach } from '../../../../universe/systems/stars/feeding/record';
import { skinPotential, skinRadius } from './star';

const streams = new BoundedMap<string, ReturnType<typeof fall>>(16);

export function drawFeedingGeometry(out: FlatScene, frame: number, centre: Vector3, look: FeedingLook, steps: number) {
  const { feeds, axes } = look;
  const separationM = apart(feeds);
  const ratio = feeds.giver.mass / feeds.eater.mass;
  const state = feedingState(feeds);
  const discEdge = state.kind === 'no disc' ? 0 : state.wide * tideRadius(ratio);
  const impact = Math.max(discEdge, feeds.eater.radius / separationM, fieldReach(feeds));
  const place = (x: number, y: number, z: number): Vector3 => add(centre, [
    x * axes[0]! + y * axes[3]! + z * axes[6]!,
    x * axes[1]! + y * axes[4]! + z * axes[7]!,
    x * axes[2]! + y * axes[5]! + z * axes[8]!,
  ], separationM);

  const way = streams.getOrMake(`${ratio}/${impact}`, () => fall(ratio, impact));
  const skip = Math.max(1, Math.ceil((way.length - 1) / steps));
  let last = way[0]!;
  for (let i = skip; i < way.length + skip - 1; i += skip) {
    const next = way[Math.min(i, way.length - 1)]!;
    out.line(frame, place(last[0], last[1], 0), place(next[0], next[1], 0), 0xffffffff);
    last = next;
  }

  const inner = innerPoint(ratio);
  const potential = skinPotential(ratio, inner);
  const lobe = (x: number, y: number): Vector3 => {
    const radial = skinRadius(ratio, inner, potential, [x, y, 0]);
    return place(1 + radial * x, radial * y, 0);
  };
  drawLoop(out, frame, steps, lobe);
  if (discEdge > 0) drawLoop(out, frame, steps, (x, y) => place(discEdge * x, discEdge * y, 0));
}

export function drawLoop(out: FlatScene, frame: number, steps: number, at: (x: number, y: number) => Vector3) {
  const first = at(1, 0);
  let last = first;
  for (let i = 1; i < steps; i++) {
    const angle = i * 2 * Math.PI / steps;
    const next = at(Math.cos(angle), Math.sin(angle));
    out.line(frame, last, next, 0xffffffff);
    last = next;
  }
  out.line(frame, last, first, 0xffffffff);
}
