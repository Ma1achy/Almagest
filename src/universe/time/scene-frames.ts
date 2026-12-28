import { childFrame, PC_PER_KPC, universeFrame, type Frame } from '../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../core/physics/frames/flight';

export const SCENE_RADIUS = 40;

export function sceneFrame(kpcPerUnit: number): Frame {
  const parent = universeFrame(), unitPc = PC_PER_KPC * kpcPerUnit;
  return childFrame(parent, { id: `scene@${parent.id}:0,0,0:${unitPc}pc`, kind: 'galaxy', unitPc, radius: SCENE_RADIUS });
}

type System = Pick<FlightFrames, 'known' | 'solid' | 'near'>;
let held: { k: number; system: System; frames: FlightFrames } | undefined;
const NONE: System = { known: [] };
export function flightFrames(kpcPerUnit: number, system: System = NONE): FlightFrames {
  if (held?.k !== kpcPerUnit || held.system !== system) {
    const scene = sceneFrame(kpcPerUnit);
    held = { k: kpcPerUnit, system, frames: { scene, known: [scene, ...system.known], solid: system.solid, ...system.near && { near: system.near } } };
  }
  return held.frames;
}
