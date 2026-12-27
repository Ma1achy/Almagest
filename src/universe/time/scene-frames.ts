/** The scene's place in the nested frames (docs/nested-frames.md). */
import { childFrame, PC_PER_KPC, universeFrame, type Frame } from '../../core/camera/frames';
import type { FlightFrames } from '../../core/camera/state';

/** Entry radius of the scene's frame, scene units: beyond every component drawn (the stellar grid ends near 9). */
export const SCENE_RADIUS = 40;

/** The frame of scene coordinates. Until a scene holds distant galaxies it sits at the universe's origin. */
export function sceneFrame(kpcPerUnit: number): Frame {
  return childFrame(universeFrame(), { id: 'scene', kind: 'galaxy', unitPc: PC_PER_KPC * kpcPerUnit, radius: SCENE_RADIUS });
}

type System = Pick<FlightFrames, 'known' | 'solid' | 'near'>;
let held: { k: number; system: System; frames: FlightFrames } | undefined;
const NONE: System = { known: [] };
/** What the fly camera moves through: the scene, the space around it and a star system in it. */
export function flightFrames(kpcPerUnit: number, system: System = NONE): FlightFrames {
  if (held?.k !== kpcPerUnit || held.system !== system) {
    const scene = sceneFrame(kpcPerUnit);
    held = { k: kpcPerUnit, system, frames: { scene, known: [scene, ...system.known], solid: system.solid, ...system.near && { near: system.near } } };
  }
  return held.frames;
}
