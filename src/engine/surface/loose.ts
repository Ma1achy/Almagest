/**
 * Loose things on the wind over a place whose state calls for them (src/ground/effects): made and lit once a picture from their seeds and the time (loose.wgsl), then drawn as strokes among the points of
 * light (points.ts), with the same two targets and the same join. Without such a place nothing here is made.
 */
import { retire } from '../../photometric/gpu/retired';
import type { LoosePipes, Pipes } from './pipes';
import type { Shared } from './points';

/** Most pieces in one picture, and seconds that the old picture's shutter was open. */
export const LOOSE_MOST = 131072, LOOSE_OPEN = 0.008;
/** Bytes of what an indirect draw reads, and of a piece (loose.wgsl, Drawn). */
const HEAD_BYTES = 16, PIECE_BYTES = 64;

export class LooseThings {
  /** How many may fly about in this picture; 0: none. */
  count = 0;
  private rows: GPUBuffer | null = null;
  private groups: { made: GPUBindGroup; draw: GPUBindGroup[] } | null = null;
  constructor(private readonly device: GPUDevice) {}

  upload(): void {
    if (!this.count) return;
    this.rows ??= this.device.createBuffer({ label: 'loose things', size: HEAD_BYTES + LOOSE_MOST * PIECE_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(this.rows, 0, new Uint32Array([4, 0, 0, 0]));
  }
  bind(pipes: Pipes, s: Shared): void {
    if (!this.count) { this.groups = null; return; }
    const d = this.device, L = pipes.layout, P = s.planes, buffer = (binding: number, b: GPUBuffer): GPUBindGroupEntry => ({ binding, resource: { buffer: b } }), texture = (binding: number, t: GPUTexture, v?: GPUTextureViewDescriptor): GPUBindGroupEntry => ({ binding, resource: t.createView(v) });
    this.groups = {
      made: d.createBindGroup({ layout: L.points, entries: [buffer(0, s.view), ...s.bodies.map((b, i) => buffer(1 + i, b)), buffer(5, this.rows!), buffer(6, s.matter), buffer(13, s.sun.uniform), texture(14, s.sun.depth, { dimension: '2d-array' }), buffer(15, s.air), { binding: 16, resource: s.sun.sampler }, ...s.sun.landEntries()] }),
      draw: P.strips.map((_, i) => d.createBindGroup({ layout: L.spots, entries: [buffer(0, s.eyes[i]!), buffer(1, this.rows!), texture(2, s.through), texture(3, s.dist), texture(4, P.what), texture(5, P.depth)] })),
    };
  }
  make(enc: GPUCommandEncoder, p: LoosePipes): void {
    const pass = enc.beginComputePass({ label: 'loose things made' });
    pass.setPipeline(p.made); pass.setBindGroup(0, this.groups!.made); pass.dispatchWorkgroups(Math.ceil(this.count / 64));
    pass.end();
  }
  strokes(pass: GPURenderPassEncoder, p: LoosePipes, strip: number): void { pass.setPipeline(p.draw); pass.setBindGroup(0, this.groups!.draw[strip]!); pass.drawIndirect(this.rows!, 0); }
  destroy(): void { retire(this.device, this.rows); this.rows = null; }
}
