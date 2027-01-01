import type { FlightFrames } from '../../core/physics/frames/flight';
import type { CameraState } from '../../engine/render/camera/flight/state';
import { FramesNow } from '../../engine/render/camera/flight/frames-now';
import type { Jobs } from '../../engine/run/jobs/queue';
import type { Chosen, Things } from '../../engine/run/things';
import type { AnyKind } from '../../engine/run/things/kind';
import type { NearGround } from '../../engine/run/things/place';
import { nearGrounds } from '../../engine/simulate/surface/level/near-grounds';
import type { BodyScene } from '../../engine/simulate/worlds/scene';
import { WORLD_KINDS } from '../../kinds/shared/registry/world';

export interface PlacementView { readonly bodies: BodyScene; readonly camera: CameraState; readonly frames: FlightFrames }
export interface SeenGrounds {
  readonly grounds: readonly NearGround[];
  readonly choices: ReadonlyMap<NearGround, Chosen>;
  readonly kinds: ReadonlySet<AnyKind>;
}

export function groundsInView(things: Things, views: Iterable<PlacementView>, jobs: Jobs): SeenGrounds {
  const grounds: NearGround[] = [], choices = new Map<NearGround, Chosen>(), kinds = new Set<AnyKind>();
  for (const { bodies, camera, frames } of views) {
    things.follow(WORLD_KINDS, bodies);
    const { chosen } = things;
    if (!Object.keys(chosen).length) continue;
    const now = new FramesNow(camera, frames, bodies.time);
    const local = nearGrounds(bodies, now, WORLD_KINDS, chosen, () => jobs);
    for (const near of local.grounds) {
      const ground = { ...near, view: { axes: now.in(near.frame)!.axes, width: camera.width, height: camera.height } };
      choices.set(ground, chosen);
      grounds.push(ground);
    }
    for (const kind of local.on) kinds.add(kind);
  }
  return { grounds, choices, kinds };
}
