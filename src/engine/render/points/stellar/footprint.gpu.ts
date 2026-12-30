import { StellarUpload } from './upload.gpu';
import { cameraViewKey, type CameraState } from '../../camera/flight/state';
import { type GeneratedSplatBuffers } from '../../../../makers/cosmos/galaxy/presets/procedural/index';
import { StellarField as ProjectedStellarField } from './footprint';

export class StellarField extends ProjectedStellarField {
  private readonly uploaded = new StellarUpload();
  get version() { return this.uploaded.version; }
  invalidateUpload(): void { this.uploaded.invalidate(); }
  upload(
    device: { queue: Parameters<StellarUpload['write']>[0] },
    buffer: GPUBuffer,
    start: number,
    weights: Float32Array,
    data: GeneratedSplatBuffers,
    camera: CameraState,
    reserved: number,
  ) {
    const key = cameraViewKey(camera) + '/' + reserved;
    const projected = this.data !== data || this.key !== key;
    if (projected) {
      this.length = this.project(data, camera, reserved);
      this.key = key;
    }
    weights.fill(1, start, start + this.length);
    this.uploaded.write(device.queue, buffer, start, this.list, this.length, projected);
    return this.length;
  }
}
