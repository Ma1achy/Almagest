import { len } from '../../../core/math/vec';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import { cameraIn } from '../camera/flight/view-axes';
import { cameraEye, type CameraState } from '../camera/flight/state';

// source: e0d9805e3, the disc of a galaxy ends at 4.6 lengths of its scene, 8.4 scale lengths
const DISC_END = 4.6;
const BACK_WITHIN = 4;

export function galaxyOfSystem({ place }: CameraState): string | undefined {
  let inSystem = false;
  for (let own = place?.at.frame ?? null; own; own = own.parent) {
    inSystem ||= own.kind === 'system';
    if (own.kind === 'galaxy') return inSystem ? own.id : undefined;
  }
  return undefined;
}

export class WholeGalaxy {
  private outside = false;

  seenFrom(camera: CameraState, frames: FlightFrames, galaxy: string): boolean {
    if (galaxyOfSystem(camera)) return this.outside = false;
    const frame = frames.known.find(({ id }) => id === galaxy);
    if (!frame) return this.outside;
    const distance = len(cameraEye(cameraIn(camera, frames, frame)));
    this.outside = distance > (this.outside ? BACK_WITHIN : DISC_END);
    return this.outside;
  }
}
