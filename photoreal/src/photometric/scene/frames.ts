/** The scene's place in the nested frames (docs/nested-frames.md). */
import { childFrame, PC_PER_KPC, universeFrame, type Frame } from '../../rosse-core/frames';
import type { FlightFrames } from '../../rosse-core/camera';

/** Entry radius of the scene's frame, scene units: beyond every component drawn (the stellar grid ends near 9). */
export const SCENE_RADIUS = 40;

/** The frame of scene coordinates. Until a scene holds distant galaxies it sits at the universe's origin. */
export function sceneFrame(kpcPerUnit: number): Frame {
  return childFrame(universeFrame(), { id: 'scene', kind: 'galaxy', unitPc: PC_PER_KPC * kpcPerUnit, radius: SCENE_RADIUS });
}

let held: { k: number; systems: readonly Frame[]; frames: FlightFrames } | undefined;
const NONE: readonly Frame[] = [];
/** What the fly camera moves through: the scene, the space around it and the star systems in it. */
export function flightFrames(kpcPerUnit: number, systems: readonly Frame[] = NONE): FlightFrames {
  if (held?.k !== kpcPerUnit || held.systems !== systems) {
    const scene = sceneFrame(kpcPerUnit);
    held = { k: kpcPerUnit, systems, frames: { scene, known: [scene, ...systems] } };
  }
  return held.frames;
}
