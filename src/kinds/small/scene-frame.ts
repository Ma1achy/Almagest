import type { FlightFrames } from '../../core/camera';
import type { Frame } from '../../core/frames';
import type { BodyScene } from '../../engine/body/scene';
import { smallFrameId, type SmallThing } from './thing';

export const frameOf = (scene: BodyScene, frames: FlightFrames, thing: SmallThing): Frame => frames.known.find(f => f.id === smallFrameId(`${scene.frame.id}/${thing.on}/ground`, thing))!;
