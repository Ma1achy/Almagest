import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { Frame } from '../../../core/physics/frames/frames';
import type { BodyScene } from '../../../engine/simulate/worlds/scene';
import { smallFrameId, type SmallThing } from '../../../makers/made/small/thing';

export const frameOf = (scene: BodyScene, frames: FlightFrames, thing: SmallThing): Frame => frames.known.find(f => f.id === smallFrameId(`${scene.frame.id}/${thing.on}/ground`, thing))!;
