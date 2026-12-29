import type { CameraState } from '../core/camera';

const HALF_WIDTH_AT = 3, HALF_HEIGHT_AT = 7, FOCAL_AT = 49;

export class MarchView {
  share = 1;
  scale = 1;
  readonly values = new Float32Array(80);
  buffer: GPUBuffer | null = null;

  half(width: number, height: number, share: number): { halfW: number; halfH: number } {
    const small = share < 1 ? Math.max(1, Math.round(height * share / 2)) : 0;
    this.scale = small && 2 * small < height ? 2 * small / height : 1;
    return { halfW: Math.max(1, Math.ceil(width * this.scale / 2 - 1e-9)), halfH: this.scale < 1 ? small : Math.max(1, Math.ceil(height / 2)) };
  }
  write(queue: GPUQueue, picture: GPUBuffer, observation: Float32Array<ArrayBuffer>, camera: CameraState): CameraState {
    this.values.set(observation);
    for (const at of [HALF_WIDTH_AT, HALF_HEIGHT_AT, FOCAL_AT]) this.values[at] = observation[at]! * this.scale;
    queue.writeBuffer(picture, 0, observation); queue.writeBuffer(this.buffer!, 0, this.values);
    return this.scale === 1 ? camera : { ...camera, width: camera.width * this.scale, height: camera.height * this.scale };
  }
}
