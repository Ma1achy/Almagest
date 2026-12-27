/** The map of a world laid on it, over the finished picture (engine/shaders/world-map.wgsl). One draw of the picture's pixels with two reads each, and only while a map is shown. */
import wgsl from '../shaders/world-map.wgsl?raw';
import type { CameraState, FlightFrames } from '../../core/camera';
import { viewAxes } from '../body/frame';
import type { BodyFrame } from '../body/body-frame';
import type { V3 } from '../../core/sunlight';
import { retire } from './retired';

/** A flat map in its colours, and the ball it is of. Another object where anything in it has changed. */
export interface WorldPicture { ball: string; width: number; height: number; /** Red in the lowest byte. */ dots: Uint32Array<ArrayBuffer>; /** 0 to 1. */ share: number; /** The ball is flattened by so much. */ flat?: number }
/** The map laid on a world, by the graphics card's owner (RendererOwner.gpu): it outlives a lost device. Drawn while `obs.worldMap` is set. */
export const worldPictures = new WeakMap<object, WorldPicture>();
export const LAID_BYTES = 80;
/** Mountains, clouds and the sea's floor lie within this of the round, in radii. */
const SLACK = .02;

/** Struct Laid. Null where the ball is not in the picture. */
export function laidRow(f: BodyFrame, map: Pick<WorldPicture, 'ball' | 'share' | 'flat'>, camera: CameraState, frames: FlightFrames, size: readonly [number, number]): Float32Array<ArrayBuffer> | null {
  const i = f.order.findIndex(s => s.id === map.ball), ball = f.order[i]; if (!ball) return null;
  let axes: V3[];
  if (ball.star) axes = [0, 3, 6].map(k => f.view(ball.star!.axes.slice(k, k + 3)));
  else {
    const ground = frames.solid?.find(s => s.ground.id.endsWith(`/${ball.id}/ground`))?.ground; if (!ground) return null;
    // Right, down and back on the ground's axes: read the other way about they are the ground's axes in the picture.
    const rows = viewAxes(camera, frames, ground); axes = [0, 1, 2].map(k => rows.map(r => r[k]!) as V3);
  }
  const [w, h] = size, km = ball.radiusM / 1e3;
  return new Float32Array([w, h, f.focal * h / f.height, map.share, ...f.eyeKm[i]!, km, ...axes[0]!, SLACK + (map.flat ?? 0), ...axes[1]!, 0, ...axes[2]!, 0]);
}

export class WorldMapPass {
  private readonly module: GPUShaderModule; private readonly view: GPUBuffer; private texture: GPUTexture | null = null; private of: WorldPicture | null = null;
  private readonly pipes = new Map<GPUTextureFormat, GPURenderPipeline>();
  constructor(private readonly device: GPUDevice) {
    this.module = device.createShaderModule({ code: wgsl, label: 'map of a world' }); this.view = device.createBuffer({ label: 'map of a world', size: LAID_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }
  private pipe(format: GPUTextureFormat) {
    let p = this.pipes.get(format);
    if (!p) this.pipes.set(format, p = this.device.createRenderPipeline({ label: 'map of a world', layout: 'auto', vertex: { module: this.module, entryPoint: 'map_full' },
      fragment: { module: this.module, entryPoint: 'map_over', targets: [{ format, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] } }));
    return p;
  }
  /** `way`: distances along each ray, km. */
  encode(enc: GPUCommandEncoder, target: () => GPUTextureView, format: GPUTextureFormat, map: WorldPicture, row: Float32Array<ArrayBuffer>, way: GPUTexture): void {
    const dev = this.device, { width, height } = map;
    if (this.texture?.width !== width || this.texture.height !== height) { retire(dev, this.texture); this.of = null; this.texture = dev.createTexture({ label: 'flat map of a world', size: [width, height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); }
    if (this.of?.dots !== map.dots) dev.queue.writeTexture({ texture: this.texture }, map.dots, { bytesPerRow: 4 * width }, [width, height]);
    this.of = map; dev.queue.writeBuffer(this.view, 0, row);
    const p = this.pipe(format), q = enc.beginRenderPass({ label: 'map of a world', colorAttachments: [{ view: target(), loadOp: 'load', storeOp: 'store' }] });
    q.setPipeline(p); q.setBindGroup(0, dev.createBindGroup({ label: 'map of a world', layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.view } }, { binding: 1, resource: way.createView() }, { binding: 2, resource: this.texture.createView() }] })); q.draw(3); q.end();
  }
  destroy(): void { this.view.destroy(); this.texture?.destroy(); }
}
