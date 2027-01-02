import { childFrame, type Frame } from '../../../core/physics/frames/coordinates';
import { systemFrames, type BodyScene } from '../../../engine/simulate/worlds/scene';
import type { StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import type { DesignHome, DesignPlace } from './home';

export interface Design {
  readonly seed: number;
  readonly name: string;
  readonly address: string;
  readonly scene: BodyScene;
  readonly body: string;
  readonly place: DesignPlace;
  readonly home: DesignHome;
  readonly at?: (time: Moment, frame: Frame) => Pick<BodyScene, 'rides' | 'fires' | 'look'> & Partial<Pick<BodyScene, 'spheres'>>;
  readonly system?: StarSystem;
}

export const framed = (scene: BodyScene): BodyScene => ({ ...scene, designed: systemFrames(scene).known });

export function sceneOfDesign(design: Design, time: Moment, frame: Frame = design.scene.frame): BodyScene {
  const { spheres, rides, fires, look } = design.at?.(time, frame) ?? {};
  return framed({ ...design.scene, ...spheres && { spheres }, ...rides && { rides }, ...fires && { fires }, ...look && { look }, frame, time });
}

export function seatOf({ home, scene }: Design, galaxy: Frame): Frame {
  const own = scene.frame.parent!;
  return childFrame(galaxy, { id: own.id, kind: 'galaxy', unitPc: own.unitPc, offset: [...home.spot] });
}
