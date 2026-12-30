import type { FlatTime } from './time.gpu';
import type { PictureMatter } from '../matter/surface/binding.gpu';

export interface PicturePass {
  readonly pass: GPURenderPassEncoder;
  readonly views: GPUBuffer;
  readonly material: ReturnType<PictureMatter['begin']>;
  readonly bindMatter: ReturnType<PictureMatter['forPass']>;
}

export interface Over {
  behind(width: number, height: number): GPUTextureView;
  finish(encoder: GPUCommandEncoder, depth: GPUTextureView, into: GPUTextureView): void;
}

export class FlatPasses {
  private readonly colour: GPURenderPassColorAttachment;
  private readonly depth: GPURenderPassDepthStencilAttachment;
  private readonly pass: GPURenderPassDescriptor;

  constructor(overlay: boolean, public keepDepth = false) {
    this.colour = { view: null!, storeOp: 'store', loadOp: 'clear', clearValue: [0, 0, 0, overlay ? 0 : 1] };
    this.depth = { view: null!, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' };
    this.pass = { label: 'Flat', colorAttachments: [this.colour], depthStencilAttachment: this.depth };
  }

  set colourView(view: GPUTextureView) { this.colour.view = view; }
  set depthView(view: GPUTextureView) { this.depth.view = view; }

  begin(encoder: GPUCommandEncoder, index: number, count: number, time?: FlatTime) {
    this.colour.loadOp = this.depth.depthLoadOp = index ? 'load' : 'clear';
    this.depth.depthStoreOp = this.keepDepth || index + 1 < count ? 'store' : 'discard';
    this.pass.timestampWrites = time?.forPass(index);
    return encoder.beginRenderPass(this.pass);
  }
}
