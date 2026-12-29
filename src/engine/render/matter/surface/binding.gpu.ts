import { attempt, failed, succeeded, type Result } from '../../../../core/result';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { MaterialRow } from '../../../../core/physics/matter/types';
import { packMaterial } from '../row';
import { MatterTable } from '../table';

export type MatterFault =
  | { kind: 'matter-limit'; bytes: number; limitBytes: number }
  | { kind: 'matter-bands'; bound: string; requested: string }
  | { kind: 'matter-device'; cause: unknown };

export const deviceFault = (cause: unknown) => ({ kind: 'matter-device', cause } as const);

export type SurfaceReading = (pass: GPURenderPassEncoder, params: GPUBuffer, bind: ReturnType<PictureMatter['forPass']>) => Result<void, MatterFault>;

export class PictureMatter {
  readSurface?: SurfaceReading;
  private table?: MatterTable;
  private buffer?: GPUBuffer;
  private uploaded?: string;
  private bound?: string;
  private groups = new WeakMap<GPURenderPipeline, Map<number, GPUBindGroup>>();

  constructor(private readonly device: GPUDevice) {}

  get bytes() { return this.buffer?.size ?? 0; }
  writtenBytes = 0;

  begin() {
    this.writtenBytes = 0;
    this.table = undefined;
    this.bound = undefined;
    this.readSurface = undefined;
    const add = (row: MaterialRow) => (this.table ??= new MatterTable()).add(row);
    return Object.assign(add, { inspect: (read: SurfaceReading) => { this.readSurface = read; } });
  }

  forPass(pass: GPURenderPassEncoder) {
    return (pipeline: GPURenderPipeline, group: number, bands: Bands): Result<void, MatterFault> => {
      const requested = JSON.stringify([bands.channels, bands.z, bands.widths]);
      if (this.bound === undefined) {
        const ready = this.upload(bands, requested);
        if (!ready.ok) return ready;
        this.bound = requested;
      } else if (requested !== this.bound) return failed({ kind: 'matter-bands', bound: this.bound, requested });
      return attempt(() => {
        let groups = this.groups.get(pipeline);
        if (!groups) this.groups.set(pipeline, groups = new Map());
        let binding = groups.get(group);
        if (!binding) {
          binding = this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(group),
            entries: [{ binding: 0, resource: { buffer: this.buffer! } }] });
          groups.set(group, binding);
        }
        pass.setBindGroup(group, binding);
      }, deviceFault);
    };
  }

  private upload(bands: Bands, requested: string): Result<void, MatterFault> {
    const table = this.table ??= new MatterTable();
    const key = requested + table.materials.map(row => packMaterial(row).join()).join('/');
    if (this.uploaded === key) return succeeded(undefined);
    const words = table.words(bands), bytes = words.byteLength;
    const { limits, queue } = this.device;
    const limitBytes = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize);
    if (bytes > limitBytes) return failed({ kind: 'matter-limit', bytes, limitBytes });
    if (!this.buffer || this.buffer.size !== bytes) {
      const made = attempt(() => this.device.createBuffer({ label: 'Picture matter', size: bytes,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }), deviceFault);
      if (!made.ok) return made;
      this.buffer?.destroy();
      this.buffer = made.value;
      this.groups = new WeakMap();
    }
    this.uploaded = undefined;
    const sent = attempt(() => queue.writeBuffer(this.buffer!, 0, words), deviceFault);
    if (sent.ok) {
      this.uploaded = key;
      this.writtenBytes = bytes;
    }
    return sent;
  }

  destroy() {
    this.buffer?.destroy();
    this.buffer = undefined;
    this.readSurface = undefined;
    this.table = undefined;
    this.uploaded = this.bound = undefined;
    this.groups = new WeakMap();
  }
}
