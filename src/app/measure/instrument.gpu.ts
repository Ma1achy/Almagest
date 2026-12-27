import type { FlyInputState } from '../../core/camera';
import type { DebugPicture } from '../../engine/view-picture';
import type { marchWork } from '../../engine/volume/march-work';
import type { MarchRows } from '../../engine/volume/ray-record';
import type { PageSession } from '../../session/page-session';
import type { LoadedPlace } from '../bench/loaded-place';
import type { Scene } from './moves';
import type { Picture } from './picture-data';

export type MeasuredSession = PageSession & {
  renderer: {
    readonly device: GPUDevice | undefined;
    inspectMarch(request: { timing: boolean }): Promise<MarchRows>;
  };
};

export type Pixels = (canvas: HTMLCanvasElement) => Promise<Picture>;

export interface Instrument {
  readonly still: Readonly<FlyInputState>;
  load(scene: Scene): Promise<LoadedPlace>;
  pixels: Pixels;
  readTexture(device: GPUDevice, texture: GPUTexture): Promise<Picture>;
  marchView(): Promise<{
    marchPicture(data: MarchRows, id: string, work: ReturnType<typeof marchWork>): DebugPicture;
  }>;
}
