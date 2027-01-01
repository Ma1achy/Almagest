import { attempt, failed, succeeded } from '../../../../core/result';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { computePipeline, type Compiled } from '../../gpu/pipelines.gpu';
import { planRowDispatches, UNIFORM_ALIGN_BYTES, WORKGROUP_2D } from '../../picture/work-bounds';
import { groundStrips, packed, type Piece, type Strip } from './strips';
import { channelsOf } from '../../picture/bands';
import type { SurfaceHitEncodeStep } from '../../picture/screen.gpu';
import { hitCode, type HitKind } from '../../picture/within-pixel/hit-code';
import hits from './merge.wgsl?raw';

export const thingHitsCode = hitCode(hits, 'whole'), thingLooksCode = hitCode(hits, 'look');
type Pipeline = Compiled<GPUComputePipeline>;
const fault = (cause: unknown): AnswerFault => ({ kind: 'outside-law', law: 'solid hits', says: String(cause) });


// source: OURS, three ground programs in one pass held an M3 for 104 ms; each has a pass of its own, which can be sent and timed alone
type HitPass = 'geometry' | 'hits';
export interface HitParts { readonly geometry: number; readonly hits: number; readonly strips?: (kind: HitPass, part: number, whole: readonly Strip[]) => readonly Piece[] }
const ONE_PART: HitParts = { geometry: 1, hits: 1 };

// source: the ground, the waters and the things lay their hits by the same two programs
const compiled = new WeakMap<GPUDevice, Promise<[Pipeline, Pipeline]>>();

export class ThingHits {
  passes = 0;
  private textures?: { geometry: GPUTexture; radiance: GPUTexture; depth: GPUTexture };
  private contacts?: GPUTexture[];
  private weights?: GPUBuffer;

  constructor(private readonly device: GPUDevice, private readonly whole: Pipeline, private readonly look: Pipeline = whole) {}

  static async open(device: GPUDevice) {
    let programs = compiled.get(device);
    if (!programs) compiled.set(device, programs = this.compile(device));
    return new ThingHits(device, ...await programs);
  }

  private static compile(device: GPUDevice) {
    const label = 'Things in light';
    const open = async (code: string) => {
      const module = attempt(() => device.createShaderModule({ label, code }),
        cause => ({ kind: 'pipeline', label, cause, message: 'Could not load the solid hit shader' } as const));
      return module.ok ? await computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint: 'joinThingHits' } }) : module;
    };
    return Promise.all([open(thingHitsCode), open(thingLooksCode)]);
  }

  get drawn() { return this.textures?.geometry; }

  get bytes() {
    const texture = this.textures?.depth;
    return (texture ? texture.width * texture.height * (36 + 16 * (this.contacts?.length ?? 0)) : 0) + (this.weights?.size ?? 0);
  }

  private resize(width: number, height: number) {
    if (this.textures?.depth.width === width && this.textures.depth.height === height) return this.textures;
    this.destroy();
    const make = (format: GPUTextureFormat) => this.device.createTexture({
      label: 'Solid hits', format, size: [width, height], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | (format === 'depth32float' ? 0 : GPUTextureUsage.COPY_SRC),
    });
    return this.textures = { geometry: make('rgba32uint'), radiance: make('rgba32uint'), depth: make('depth32float') };
  }

  encode({ target, encoder }: SurfaceHitEncodeStep, preserve: boolean, bands: Bands, paint: (pass: GPURenderPassEncoder, contacts: GPUTextureView[], part: number, strip: Strip) => number,
    source: 'ground' | 'things' = 'things', trace?: (pass: GPURenderPassEncoder, part: number, strip: Strip) => number,
    light?: (encoder: GPUCommandEncoder, contacts: GPUTextureView[]) => GPUTextureView, front?: (pass: GPURenderPassEncoder, part: number) => number, parts: HitParts = ONE_PART): Answer<void> {
    const kind: HitKind = target.kind ?? 'whole', made = this[kind];
    if (!made.ok) return failed(fault(made.error.message));
    const { width, height, buffer } = target, { device } = this, pipeline = made.value;
    const channels = channelsOf(bands);
    if (!channels.ok) return channels;
    this.passes = 0;
    const sent = attempt(() => {
      const { geometry, radiance, depth } = this.resize(width, height);
      const views = [geometry.createView(), radiance.createView()];
      const slices = planRowDispatches(width, height);
      const whole = source === 'ground' ? groundStrips(width, height) : [{ rowStart: 0, rowCount: height, left: 0, wide: width }];
      const jobsOf = (kind: HitPass) => {
        const jobs = Array.from({ length: parts[kind] }, (_, part) => (parts.strips?.(kind, part, whole) ?? whole.map(strip => ({ ...strip, share: 1 }))).map(piece => ({ ...piece, part }))).flat()
          .sort((a, b) => a.rowStart - b.rowStart || a.part - b.part || a.left - b.left);
        // source: OURS, a view with no ground in it still has the last one wiped
        const passes = packed(jobs.length || !parts[kind] ? jobs : [{ ...whole[0]!, part: 0, share: 0 }]);
        this.passes += passes.length;
        return passes;
      };
      const raster = (label: string, targets: GPUTextureView[], draw: (pass: GPURenderPassEncoder, part: number, strip: Strip) => number, passes: readonly (readonly (Strip & { readonly part: number })[])[], holds: { before?: boolean; after?: boolean } = {}) => {
        let drawn = 0;
        for (const [i, pieces] of passes.entries()) {
          const going = i > 0, last = i === passes.length - 1;
          const pass = encoder.beginRenderPass({
            label, colorAttachments: targets.map(view => ({ view, loadOp: going ? 'load' : 'clear', storeOp: 'store' } as const)),
            depthStencilAttachment: holds.before ? { view: depth.createView(), depthReadOnly: true } : { view: depth.createView(), depthLoadOp: going ? 'load' : 'clear', depthClearValue: 0, depthStoreOp: last && !holds.after ? 'discard' : 'store' },
          });
          for (const { part, ...strip } of pieces) {
            if (pieces.length > 1 || strip.rowCount < height || strip.wide < width) pass.setScissorRect(strip.left, strip.rowStart, strip.wide, strip.rowCount);
            drawn += draw(pass, part, strip);
          }
          pass.end();
        }
        return drawn;
      };
      let contacts: GPUTextureView[] = [];
      if (trace) {
        this.contacts ??= ['Ground shape', 'Ground identity'].map(label => device.createTexture({
          label, format: 'rgba32uint', size: [width, height], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        }));
        contacts = this.contacts.map(texture => texture.createView());
        if (!raster('Ground geometry', contacts, trace, jobsOf('geometry'))) return false;
        if (light) contacts.push(light(encoder, contacts));
      }
      // source: OURS, a sea bed laid 70 triangles over each pixel and shaded every one; only the foremost is shaded now
      if (front && !raster('Solid front', [], front, jobsOf('geometry'), { after: true })) return false;
      if (front) contacts = [depth.createView()];
      if (!raster('Solid hits', views, (pass, part, strip) => paint(pass, contacts, part, strip), jobsOf('hits'), { before: !!front })) return false;
      const stride = Math.max(UNIFORM_ALIGN_BYTES, device.limits.minUniformBufferOffsetAlignment);
      const words = new Uint32Array(slices.length * stride / 4);
      const floats = new Float32Array(words.buffer);
      const weights = this.weights ??= device.createBuffer({ label: 'Solid bands', size: words.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      for (const [i, slice] of slices.entries()) {
        const at = i * stride / 4;
        floats.set(channels.value.wm2PerNmgy, at);
        words[at + 3] = slice.rowStart;
        words[at + 4] = Number(source === 'ground');
      }
      device.queue.writeBuffer(weights, 0, words);
      if (!preserve) encoder.clearBuffer(buffer);
      const join = encoder.beginComputePass({ label: 'Nearest solid' });
      join.setPipeline(pipeline);
      for (const [i, slice] of slices.entries()) {
        const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
          ...views.map((resource, binding) => ({ binding, resource })),
          { binding: 2, resource: { buffer } }, { binding: 3, resource: { buffer: weights, offset: i * stride, size: 32 } },
        ] });
        join.setBindGroup(0, group);
        join.dispatchWorkgroups(Math.ceil(width / WORKGROUP_2D), Math.ceil(slice.rowCount / WORKGROUP_2D));
      }
      join.end();
      return true;
    }, fault);
    if (!sent.ok) return sent;
    if (sent.value) target.markWritten();
    return succeeded(undefined);
  }

  destroy() {
    for (const texture of Object.values(this.textures ?? {})) texture.destroy();
    this.textures = undefined;
    for (const texture of this.contacts ?? []) texture.destroy();
    this.contacts = undefined;
    this.weights?.destroy();
    this.weights = undefined;
  }
}
