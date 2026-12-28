import { cameraViewKey, type CameraState } from '../../../engine/render/camera/flight/state';
import { profileMs } from '../../../core/tape/profile';
import { succeeded } from '../../../core/result';
import { unusable } from '../../../session/agent-tools/answer';
import type { BareSession } from '../../../session/index';
import type { Live } from '../../../session/plug/contract';
import type { UniversePlace } from './places.dev';
import { poses } from './pose.dev';

export async function arrive(session: BareSession, live: Live, place: UniversePlace, withinMs: number, advance: () => void,
    surface?: (first: CameraState) => number | undefined, fixedHeightM?: number) {
  const { camera, address } = session;
  const { width, height } = camera;
  const startMs = profileMs();
  let origin: CameraState | undefined, heightM = fixedHeightM;
  let waiting = 'the camera';
  while (profileMs() - startMs < withinMs) {
    const path = poses(place, session.flightFrames(), width, height, heightM);
    if (!path.ok) return path;
    const first = path.value('rest', 0), key = cameraViewKey(first);
    origin ??= first;
    for (const key of Object.keys(camera) as (keyof CameraState)[]) if (!(key in first)) delete camera[key];
    Object.assign(camera, first);
    advance();
    do {
      await live.turn();
      if (live.failure() || !session.ready) return unusable(place.id + ' could not open. ' + (live.failure() || 'The picture stopped'));
      const answer = session.flat?.answer, eye = answer?.reading.eye;
      if (!answer || answer.coarse || !eye || eye.address !== address || eye.time !== place.moment || cameraViewKey(eye.camera) !== key) continue;
      const measuredM = surface?.(origin);
      if (surface) {
        waiting = 'the ground at the camera (' + answer.patches + ' of ' + answer.reading.chosen.ground + ' patches, height ' + (measuredM === undefined ? 'unknown' : measuredM + ' m') + ')';
        if (measuredM === undefined || !answer.patches) continue;
        if (fixedHeightM === undefined && heightM !== measuredM) { heightM = measuredM; break; }
      }
      return succeeded({ path: path.value, start: { heightM, measuredM, groundRequested: answer.reading.chosen.ground, late: answer.late, coming: answer.coming, things: answer.things, patches: answer.patches } });
    } while (profileMs() - startMs < withinMs);
  }
  return unusable(place.id + ' still needs ' + waiting + '. Give a longer --within');
}
